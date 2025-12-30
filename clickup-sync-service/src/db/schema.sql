-- Create webhook_events table for immutable event storage (audit log)
CREATE TABLE IF NOT EXISTS webhook_events (
    id SERIAL PRIMARY KEY,
    event_id VARCHAR(100) UNIQUE NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    workspace_id VARCHAR(100) NOT NULL,
    task_id VARCHAR(100) NOT NULL,
    occurred_at TIMESTAMP WITH TIME ZONE NOT NULL,
    received_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    delivery_attempt INTEGER DEFAULT 1,
    actor JSONB,
    changes JSONB,
    raw_payload JSONB NOT NULL,
    signature VARCHAR(256) NOT NULL,
    
    -- Processing status columns
    processed BOOLEAN NOT NULL DEFAULT FALSE,
    processed_at TIMESTAMP WITH TIME ZONE,
    processing_attempts INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Create indexes for common queries
-- Worker query: Fetches unprocessed events ordered by time
CREATE INDEX IF NOT EXISTS idx_webhook_events_processing ON webhook_events(processed, processing_attempts, occurred_at) WHERE processed = FALSE;

-- Dashboard: Joins events to tasks by task_id
CREATE INDEX IF NOT EXISTS idx_webhook_events_task_id ON webhook_events(task_id);

-- Dashboard: Filter events by workspace
CREATE INDEX IF NOT EXISTS idx_webhook_events_workspace_id ON webhook_events(workspace_id);

COMMENT ON TABLE webhook_events IS 'Immutable audit log of all webhook events received from ClickUp';
COMMENT ON COLUMN webhook_events.event_id IS 'Unique event identifier from ClickUp';
COMMENT ON COLUMN webhook_events.raw_payload IS 'Complete raw JSON payload as received';
COMMENT ON COLUMN webhook_events.signature IS 'HMAC signature for verification';
COMMENT ON COLUMN webhook_events.processed IS 'Whether the event has been processed by the worker';
COMMENT ON COLUMN webhook_events.processing_attempts IS 'Number of times processing was attempted';

-- Create tasks table for normalized "source of truth" data
CREATE TABLE IF NOT EXISTS tasks (
    id SERIAL PRIMARY KEY,
    task_id VARCHAR(100) UNIQUE NOT NULL,
    workspace_id VARCHAR(100) NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    status VARCHAR(100) NOT NULL,
    priority VARCHAR(50),
    assignees JSONB DEFAULT '[]'::jsonb,
    tags JSONB DEFAULT '[]'::jsonb,
    custom_fields JSONB DEFAULT '{}'::jsonb,
    
    -- Metadata from ClickUp
    clickup_created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    clickup_updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    version INTEGER,
    
    -- Our tracking columns
    first_synced_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    last_synced_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    sync_count INTEGER NOT NULL DEFAULT 1,
    synced_by VARCHAR(50) NOT NULL DEFAULT 'worker',
    
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Create indexes for tasks table
-- Dashboard: Filter tasks by workspace (most common query)
CREATE INDEX IF NOT EXISTS idx_tasks_workspace_id ON tasks(workspace_id);

-- Dashboard: Filter by status (e.g., show only "in progress" tasks)
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

-- Dashboard: Filter out deleted tasks
CREATE INDEX IF NOT EXISTS idx_tasks_is_deleted ON tasks(is_deleted);

-- Reconciliation: Find tasks updated after a timestamp
CREATE INDEX IF NOT EXISTS idx_tasks_updated_at ON tasks(clickup_updated_at DESC);

COMMENT ON TABLE tasks IS 'Normalized source of truth for ClickUp tasks fetched via API';
COMMENT ON COLUMN tasks.task_id IS 'ClickUp task identifier';
COMMENT ON COLUMN tasks.clickup_created_at IS 'Creation timestamp from ClickUp';
COMMENT ON COLUMN tasks.clickup_updated_at IS 'Last update timestamp from ClickUp';
COMMENT ON COLUMN tasks.version IS 'Version number from ClickUp for optimistic locking';
COMMENT ON COLUMN tasks.last_synced_at IS 'When we last fetched this task from ClickUp API';

-- Create failed_events table (dead letter queue)
CREATE TABLE IF NOT EXISTS failed_events (
    id SERIAL PRIMARY KEY,
    event_id VARCHAR(100) NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    task_id VARCHAR(100) NOT NULL,
    attempts INTEGER NOT NULL,
    last_error TEXT NOT NULL,
    event_data JSONB NOT NULL,
    failed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Create indexes for failed_events
-- Dashboard: Lookup failed events by original event_id for debugging
CREATE INDEX IF NOT EXISTS idx_failed_events_event_id ON failed_events(event_id);

-- Dashboard: Show recently failed events (ordered by time)
CREATE INDEX IF NOT EXISTS idx_failed_events_failed_at ON failed_events(failed_at DESC);

COMMENT ON TABLE failed_events IS 'Dead letter queue for events that failed processing after max retries';
COMMENT ON COLUMN failed_events.attempts IS 'Number of processing attempts before failure';
COMMENT ON COLUMN failed_events.last_error IS 'Final error message that caused the failure';
