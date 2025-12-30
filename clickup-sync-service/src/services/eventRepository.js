import { db } from '../db/index.js';

const MAX_PROCESSING_ATTEMPTS = 5;

/**
 * Event Repository
 * Handles database operations for webhook_events table
 */
class EventRepository {
  /**
   * Get distinct task IDs with unprocessed events
   * @param {number} limit - Maximum number of tasks to fetch
   */
  async getUnprocessedTaskIds(limit = 10) {
    const query = `
      SELECT DISTINCT task_id
      FROM webhook_events
      WHERE processed = FALSE
        AND processing_attempts < $1
      ORDER BY task_id
      LIMIT $2;
    `;

    const result = await db.pool.query(query, [MAX_PROCESSING_ATTEMPTS, limit]);
    return result.rows.map(row => row.task_id);
  }

  /**
   * Get all unprocessed events for a specific task
   * @param {string} taskId - Task ID
   */
  async getUnprocessedEventsByTask(taskId) {
    const query = `
      SELECT *
      FROM webhook_events
      WHERE task_id = $1
        AND processed = FALSE
        AND processing_attempts < $2
      ORDER BY occurred_at ASC
      FOR UPDATE SKIP LOCKED;
    `;

    const result = await db.pool.query(query, [taskId, MAX_PROCESSING_ATTEMPTS]);
    return result.rows;
  }

  /**
   * Mark multiple events as processed
   * @param {Array<string>} eventIds - Array of event IDs
   */
  async markEventsProcessed(eventIds) {
    if (eventIds.length === 0) return [];

    const query = `
      UPDATE webhook_events
      SET processed = TRUE,
          processed_at = CURRENT_TIMESTAMP,
          error_message = NULL
      WHERE event_id = ANY($1)
      RETURNING *;
    `;

    const result = await db.pool.query(query, [eventIds]);
    return result.rows;
  }

  /**
   * Mark event as processed
   * @param {string} eventId - Event ID
   */
  async markEventProcessed(eventId) {
    const query = `
      UPDATE webhook_events
      SET processed = TRUE,
          processed_at = CURRENT_TIMESTAMP,
          error_message = NULL
      WHERE event_id = $1
      RETURNING *;
    `;

    const result = await db.pool.query(query, [eventId]);
    return result.rows[0];
  }

  /**
   * Increment processing attempts and set error message
   * @param {string} eventId - Event ID
   * @param {string} errorMessage - Error message
   */
  async incrementProcessingAttempts(eventId, errorMessage) {
    const query = `
      UPDATE webhook_events
      SET processing_attempts = processing_attempts + 1,
          error_message = $2
      WHERE event_id = $1
      RETURNING *;
    `;

    const result = await db.pool.query(query, [eventId, errorMessage]);
    return result.rows[0];
  }

  /**
   * Move event to failed_events table (dead letter queue)
   * @param {Object} event - Event object
   */
  async moveToFailedEvents(event) {
    const client = await db.pool.connect();
    
    try {
      await client.query('BEGIN');

      // Insert into failed_events
      const insertQuery = `
        INSERT INTO failed_events (
          event_id, event_type, task_id, attempts, last_error, event_data
        ) VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *;
      `;

      const insertResult = await client.query(insertQuery, [
        event.event_id,
        event.event_type,
        event.task_id,
        event.processing_attempts,
        event.error_message,
        event.raw_payload || JSON.stringify(event)
      ]);

      // Mark original event as processed (moved to DLQ)
      await client.query(
        `UPDATE webhook_events SET processed = TRUE, processed_at = CURRENT_TIMESTAMP WHERE event_id = $1`,
        [event.event_id]
      );

      await client.query('COMMIT');
      return insertResult.rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Get processing stats
   */
  async getStats() {
    const query = `
      SELECT
        COUNT(*) FILTER (WHERE processed = FALSE) as unprocessed,
        COUNT(*) FILTER (WHERE processed = TRUE) as processed,
        COUNT(*) FILTER (WHERE processing_attempts >= $1 AND processed = FALSE) as failed_threshold
      FROM webhook_events;
    `;

    const result = await db.pool.query(query, [MAX_PROCESSING_ATTEMPTS]);
    
    const failedQuery = 'SELECT COUNT(*) as failed FROM failed_events';
    const failedResult = await db.pool.query(failedQuery);

    return {
      ...result.rows[0],
      failed: parseInt(failedResult.rows[0].failed)
    };
  }
}

export const eventRepository = new EventRepository();
