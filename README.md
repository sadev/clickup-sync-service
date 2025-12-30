# ClickUp Sync Service

A webhook-based task synchronization system that keeps your local database in sync with ClickUp, handling real-world challenges like duplicate events, missed webhooks, and out-of-order updates.

## Quick Start

**Prerequisites:** Docker and Docker Compose

```bash
# Start all services
.\run.ps1 up        # Windows PowerShell
# or
make up             # Linux/Mac with make

# Access the dashboard
# http://localhost:4000
```

That's it! The system includes:
- **Sync Service** at http://localhost:4000 (dashboard + API)
- **Simulator** at http://localhost:3000 (test webhook scenarios)
- **PostgreSQL** database with automated schema setup

## What Does It Do?

This service synchronizes ClickUp tasks to your local database by:

1. **Receiving Webhooks** - When tasks are created/updated in ClickUp, webhooks are received and stored
2. **Processing Events** - A background worker fetches the latest task data from the API
3. **Catching Missed Updates** - A reconciliation job runs hourly to catch any missed webhooks
4. **Providing Visibility** - A dashboard shows real-time stats and lets you query tasks

## Project Structure

```
clickup-simulator/         # Mock ClickUp API for testing
├── src/                   # Webhook delivery + task API
└── public/                # Test controls UI

clickup-sync-service/      # Main sync service
├── src/
│   ├── routes/           # API endpoints (webhooks, tasks)
│   ├── services/         # Worker, reconciliation logic
│   └── db/               # Database schema & connection
└── public/               # Observability dashboard

docker-compose.yml        # Run everything with one command
```

## How to Use

### View the Dashboard

Open http://localhost:4000 to see:
- Real-time statistics (events received, tasks synced)
- Task query interface (search by workspace, status, date)
- Manual reconciliation trigger
- Recent activity feed

### Test with the Simulator

Open http://localhost:3000 to:
1. **Create test events** - Trigger webhook deliveries
2. **Simulate failures** - Enable duplicates, missed webhooks, or API downtime
3. **Watch the sync** - See how the system handles edge cases

### Query the API

```bash
# Get statistics
curl http://localhost:4000/api/stats

# Search tasks
curl "http://localhost:4000/api/tasks?workspace_id=WS-100&status=open"

# Get task details
curl http://localhost:4000/api/tasks/TASK-1001

# View event history for a task
curl http://localhost:4000/api/tasks/TASK-1001/events

# Trigger manual reconciliation (last 48 hours)
curl -X POST http://localhost:4000/reconciliation/trigger \
  -H "Content-Type: application/json" \
  -d '{"hoursBack": 48}'
```

## How It Works

### 3 Core Components

**1. Webhook Ingestion** (`/webhook` endpoint)
- Validates HMAC signatures for security
- Stores all events in an audit log (no data loss)
- Prevents duplicate processing with unique constraints

**2. Background Worker** (polls every 5 seconds)
- Fetches latest task data from the API (source of truth)
- Handles out-of-order events automatically
- Retries failures up to 3 times, then moves to Dead Letter Queue

**3. Reconciliation Service** (runs hourly)
- Catches missed webhooks during downtime
- Syncs tasks updated in the last 24 hours
- Safety limit: Max 10,000 tasks per run

### Database Schema

**webhook_events** - Complete audit trail
- Every webhook received is stored forever
- Enables replay and debugging

**tasks** - Current state of each task
- Single source of truth (deduplicated)
- Tracks which component synced it (worker vs reconciliation)

**failed_events** - Dead Letter Queue
- Events that failed after 3 retries
- Manual investigation and replay

## Available Commands

**To see all commands:**
```bash
.\run.ps1 help    # Windows
make help         # Linux/Mac
```

### PowerShell (Windows)
```powershell
.\run.ps1 up       # Start all services
.\run.ps1 down     # Stop services (keeps data)
.\run.ps1 logs     # View live logs
.\run.ps1 health   # Check service health
.\run.ps1 clean    # Stop and remove all data
```

### Makefile (Linux/Mac)
```bash
make up       # Start all services
make down     # Stop services (keeps data)
make logs     # View live logs
make health   # Check service health
make clean    # Stop and remove all data
```

## Key Features

✅ **Handles Duplicates** - Database constraints prevent duplicate events from creating duplicate tasks

✅ **Out-of-Order Events** - Latest data always wins (based on ClickUp's version number)

✅ **Missed Webhooks** - Hourly reconciliation catches tasks that were missed during downtime

✅ **Observability** - Real-time dashboard shows what's happening and lets you query data

✅ **Safety Limits** - Bounded queries prevent runaway operations (max 10k tasks per reconciliation)

✅ **Audit Trail** - Every webhook is stored forever for debugging and compliance

## Testing Scenarios

Use the simulator at http://localhost:3000 to test:

**1. Normal Operation**
- Create task events → See them appear in sync service dashboard
- Tasks synced via worker show `synced_by: worker`

**2. Duplicate Events**
- Enable "Duplicates" → Trigger same event multiple times
- Only one task record created (database constraint)

**3. Missed Webhooks**
- Enable "Missed Webhooks" → Create tasks
- Tasks don't reach sync service immediately
- Run reconciliation → Tasks appear with `synced_by: reconciliation`

**4. API Downtime**
- Enable "API Downtime" → Trigger events
- Worker retries 3 times then sends to Dead Letter Queue
- Re-enable API → Process failed events manually

## Architecture Decisions

This is a **pragmatic monolith** designed for:
- Small to medium scale (<10k tasks, <1k events/min)
- Single deployment (simpler than microservices)
- Easy to understand and debug
- Straightforward to evolve when needs grow

**Key Tradeoffs:**
- Polling instead of message queue → Simpler, good enough for moderate scale
- Single worker instead of distributed → Easier to reason about
- Incremental reconciliation only → Bounded queries over completeness

See [DESIGN.md](DESIGN.md) for detailed architecture decisions and scaling considerations.

## Additional Documentation

- **DESIGN.md** - Architecture decisions, tradeoffs, and when to evolve
