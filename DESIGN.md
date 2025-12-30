# Architecture Design

## System Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           ClickUp Simulator API                          │
│                       (Webhooks + Task List Endpoint)                    │
└─────────┬─────────────────────────┬──────────────────────┬───────────────┘
          │                         │                      │
          │ POST /webhooks          │ GET /tasks/{id}      │ GET /tasks?updated_since=
          │                         │                      │
          ▼                         ▼                      ▼
┌──────────────────┐    ┌──────────────────┐    ┌──────────────────────┐
│    Webhook       │    │  Event Worker    │    │  Reconciliation      │
│    Ingestion     │    │  (Polling 1s)    │    │  Service (Hourly)    │
│                  │    │                  │    │                      │
│ • HMAC validate  │    │ • Batch 10       │    │ • Query last 24h     │
│ • Dedupe check   │    │ • Get details    │    │ • Compare with DB    │
│ • Insert events  │    │ • Upsert tasks   │    │ • Direct upsert      │
│                  │    │ • Mark processed │    │   to tasks table     │
│                  │    │ • FOR UPDATE     │    │ • MAX_PAGES=100      │
│                  │    │   SKIP LOCKED    │    │                      │
└────────┬─────────┘    └────────┬─────────┘    └──────────┬───────────┘
         │                       │                          │
         │ Writes webhook_events │ Reads webhook_events     │ Reads/writes tasks
         │                       │ Writes/updates tasks     │ (direct update)
         │                       │                          │
         └───────────────────────┴──────────────────────────┘
                                 │
                                 ▼
         ┌───────────────────────────────────────────────────────────────┐
         │                    PostgreSQL Database                         │
         │                                                                │
         │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐          │
         │  │webhook_     │  │   tasks     │  │ failed_     │          │
         │  │events       │  │             │  │ events      │          │
         │  │             │  │ • version   │  │             │          │
         │  │ • event_id  │  │ • is_deleted│  │ • DLQ       │          │
         │  │   (UK)      │  │             │  │             │          │
         │  └─────────────┘  └─────────────┘  └─────────────┘          │
         └───────────────────────────┬───────────────────────────────────┘
                                     │
                                     │ SELECT queries for display
                                     │
                                     ▼
                         ┌───────────────────────┐
                         │      Dashboard        │
                         │      (3 tabs)         │
                         │                       │
                         │ • Webhooks stats      │
                         │ • Tasks view          │
                         │ • Reconciliation info │
                         │ • Manual trigger      │
                         └───────────────────────┘
```

**Key Data Flows:**
1. **Webhook Ingestion:** Simulator POST → Webhook component → DB (webhook_events)
2. **Worker Processing:** Worker reads DB (webhook_events) → Calls Simulator GET /tasks/{id} → Updates DB (tasks)
3. **Reconciliation:** Calls Simulator GET /tasks?updated_since → Compares DB → Directly updates DB (tasks)
4. **Observability:** Dashboard reads DB (all tables for display)
5. **Error Handling:** Failed events → DLQ (failed_events table) after 5 API retries

**Note:** Reconciliation bypasses webhook_events and directly updates tasks table for efficiency.

---

## Core Decisions

### 1. Monolith (vs Microservices)
**Why:** Simpler deployment, easier debugging, shared transactions  
**Trade-off:** Can't scale components independently  
**When to change:** When independent service scaling becomes necessary

### 2. Polling Worker (vs Message Queue)
**Why:** Simple, no extra infrastructure, good for <1k events/min  
**Trade-off:** Not optimal for high throughput  
**When to change:** When processing lag consistently exceeds 5 minutes
- **Processing lag** = time between webhook received and task synced
- **How to measure:** Check dashboard "Unprocessed Events" count and oldest event timestamp
- **Why 5 minutes matters:** Users expect near-real-time sync; longer delays impact UX
- **What triggers this:** Event arrival rate > processing rate (e.g., 1000 events/min but worker only handles 120 tasks/min)
- **Solution:** Switch to Kafka/RabbitMQ for true async processing with multiple consumers

### 3. Incremental Reconciliation Only
**Why:** Bounded queries (max 10k tasks), predictable performance  
**Trade-off:** Won't detect old task deletions  
**When to change:** If you need complete audit of all tasks (add scheduled full scan)

### 4. PostgreSQL for Everything
**Why:** ACID guarantees, unique constraints enforce correctness  
**Trade-off:** Not optimized for 10k+ events/sec  
**When to change:** When write throughput exceeds 5k events/min (add event stream)

### 5. Batch Processing (10 tasks/iteration)
**Why:** Reduces API calls (1 per task vs 1 per event)  
**Trade-off:** Slightly higher latency  
**When to change:** If latency > 30s becomes problematic (increase batch size)

## Database Correctness

**Enforced at DB level, not application:**
- `event_id UNIQUE` → No duplicate event processing
- `task_id UNIQUE` → Single source of truth
- `version` field → Out-of-order handling
- `FOR UPDATE SKIP LOCKED` → Safe concurrent processing

## Scaling Path

**Current capacity:** <10k tasks, <1k events/min

**To scale further:**
1. Increase worker batch size (10 → 50 tasks)
2. Add read replicas for dashboard queries
3. Switch to message queue (Kafka/RabbitMQ) for high throughput
4. Separate services (ingestion, processing, reconciliation)
5. Shard database by workspace_id for multi-tenancy

-- Optimistic locking
version INTEGER (incremented on each update)

-- Soft deletes
is_deleted BOOLEAN (maintains history)
```

**Rationale:** Database enforces correctness, not application logic

### Indexes for Performance
```sql
-- Query optimization
idx_tasks_workspace_id (workspace_id)
idx_tasks_status (status)
idx_tasks_updated_at (clickup_updated_at DESC)
idx_tasks_is_deleted (is_deleted)

-- Worker queries
idx_events_processed (processed, received_at)
```

**Rationale:** Support common query patterns in UI and worker

---

## Operational Considerations

### Health & Observability
- `/health` endpoint for container health checks
- Real-time dashboard showing:
  - Worker vs Reconciliation task counts
  - Unprocessed event backlog
  - Failed events requiring attention
  - Recent sync activity
- Auto-refresh every 30 seconds

### Error Handling Strategy
1. **Transient Errors (429, 503, 500):** Retry 5x with exponential backoff at API client level, then DLQ
2. **Permanent Errors (400, 401, 403):** Immediate DLQ (no retries)
3. **404 Errors:** Mark task as deleted (no retry, no DLQ)
4. **Network Errors (ECONNREFUSED, ETIMEDOUT):** Retry 5x at API client level, then DLQ
5. **Database Errors:** Let container restart (fail-fast)

### Scaling Considerations

**Current Capacity:**
- ~1000 webhook events/minute
- ~600 task updates/hour (10 tasks/batch × 5s interval × 60 min)
