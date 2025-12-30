import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({
  host: process.env.POSTGRES_HOST || 'postgres',
  port: parseInt(process.env.POSTGRES_PORT || '5432'),
  database: process.env.POSTGRES_DB || 'clickup_sync',
  user: process.env.POSTGRES_USER || 'clickup',
  password: process.env.POSTGRES_PASSWORD || 'clickup_password',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Test connection on startup
pool.on('connect', () => {
  console.log('✓ Connected to PostgreSQL database');
});

pool.on('error', (err) => {
  console.error('Unexpected database error:', err);
});

// Initialize database schema
async function initializeDatabase() {
  const client = await pool.connect();
  try {
    console.log('Initializing database schema...');
    
    // Read and execute schema
    const { readFile } = await import('fs/promises');
    const { fileURLToPath } = await import('url');
    const { dirname, join } = await import('path');
    
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const schemaPath = join(__dirname, 'schema.sql');
    
    const schema = await readFile(schemaPath, 'utf-8');
    await client.query(schema);
    
    console.log('✓ Database schema initialized');
  } catch (error) {
    console.error('Failed to initialize database:', error);
    throw error;
  } finally {
    client.release();
  }
}

// Store webhook event
async function storeWebhookEvent(event) {
  const query = `
    INSERT INTO webhook_events (
      event_id,
      event_type,
      workspace_id,
      task_id,
      occurred_at,
      received_at,
      delivery_attempt,
      actor,
      changes,
      raw_payload,
      signature
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    ON CONFLICT (event_id) DO UPDATE SET
      delivery_attempt = webhook_events.delivery_attempt + 1,
      received_at = EXCLUDED.received_at
    RETURNING id, event_id
  `;

  const values = [
    event.event_id,
    event.event_type,
    event.workspace_id,
    event.task_id,
    event.occurred_at,
    event.received_at,
    event.delivery_attempt,
    JSON.stringify(event.actor),
    JSON.stringify(event.changes),
    JSON.stringify(event.raw_payload),
    event.signature
  ];

  try {
    const result = await pool.query(query, values);
    return result.rows[0];
  } catch (error) {
    console.error('Error storing webhook event:', error);
    throw error;
  }
}

// Get webhook event by event_id
async function getWebhookEvent(eventId) {
  const query = `
    SELECT 
      id,
      event_id,
      event_type,
      workspace_id,
      task_id,
      occurred_at,
      received_at,
      delivery_attempt,
      actor,
      changes,
      raw_payload,
      created_at
    FROM webhook_events
    WHERE event_id = $1
  `;

  try {
    const result = await pool.query(query, [eventId]);
    return result.rows[0] || null;
  } catch (error) {
    console.error('Error fetching webhook event:', error);
    throw error;
  }
}

// List webhook events with pagination
async function listWebhookEvents(limit = 50, offset = 0) {
  const query = `
    SELECT 
      id,
      event_id,
      event_type,
      workspace_id,
      task_id,
      occurred_at,
      received_at,
      delivery_attempt,
      actor,
      changes,
      created_at
    FROM webhook_events
    ORDER BY received_at DESC
    LIMIT $1 OFFSET $2
  `;

  try {
    const result = await pool.query(query, [limit, offset]);
    return result.rows;
  } catch (error) {
    console.error('Error listing webhook events:', error);
    throw error;
  }
}

// Get webhook statistics
async function getWebhookStats() {
  const query = `
    SELECT 
      COUNT(*) as total_events,
      COUNT(DISTINCT workspace_id) as workspaces,
      COUNT(DISTINCT task_id) as tasks,
      MIN(received_at) as first_event,
      MAX(received_at) as last_event
    FROM webhook_events
  `;

  try {
    const result = await pool.query(query);
    return result.rows[0] || {
      total_events: 0,
      workspaces: 0,
      tasks: 0,
      first_event: null,
      last_event: null
    };
  } catch (error) {
    console.error('Error fetching webhook stats:', error);
    throw error;
  }
}

// Health check
async function healthCheck() {
  try {
    const result = await pool.query('SELECT NOW()');
    return { healthy: true, timestamp: result.rows[0].now };
  } catch (error) {
    return { healthy: false, error: error.message };
  }
}

export const db = {
  pool,
  initializeDatabase,
  storeWebhookEvent,
  getWebhookEvent,
  listWebhookEvents,
  getWebhookStats,
  healthCheck
};
