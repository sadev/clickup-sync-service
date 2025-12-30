import { Router } from 'express';
import { db } from '../db/index.js';

const router = Router();

/**
 * GET /api/tasks - List tasks with filters
 * Query params: workspace_id, status, updated_since, limit
 */
router.get('/tasks', async (req, res) => {
  try {
    const { workspace_id, status, updated_since, limit = '50' } = req.query;
    
    let query = `
      SELECT 
        task_id, workspace_id, title, status, priority,
        assignees, tags, is_deleted, version,
        clickup_created_at, clickup_updated_at,
        first_synced_at, last_synced_at, synced_by, sync_count
      FROM tasks
      WHERE 1=1
    `;
    
    const values = [];
    let paramCount = 1;
    
    if (workspace_id) {
      query += ` AND workspace_id = $${paramCount++}`;
      values.push(workspace_id);
    }
    
    if (status) {
      query += ` AND status = $${paramCount++}`;
      values.push(status);
    }
    
    if (updated_since) {
      query += ` AND clickup_updated_at >= $${paramCount++}`;
      values.push(updated_since);
    }
    
    query += ` ORDER BY clickup_updated_at DESC LIMIT $${paramCount}`;
    values.push(parseInt(limit, 10));
    
    const result = await db.pool.query(query, values);
    
    res.json({
      count: result.rows.length,
      tasks: result.rows
    });
  } catch (error) {
    console.error('Error fetching tasks:', error);
    res.status(500).json({ error: 'Failed to fetch tasks', message: error.message });
  }
});

/**
 * GET /api/tasks/:task_id - Get task by ID with key fields
 */
router.get('/tasks/:task_id', async (req, res) => {
  try {
    const { task_id } = req.params;
    
    const result = await db.pool.query(
      `SELECT 
        task_id, workspace_id, title, description, status, priority,
        assignees, tags, custom_fields, is_deleted, version,
        clickup_created_at, clickup_updated_at,
        first_synced_at, last_synced_at, synced_by, sync_count
      FROM tasks
      WHERE task_id = $1`,
      [task_id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Task not found' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error fetching task:', error);
    res.status(500).json({ error: 'Failed to fetch task', message: error.message });
  }
});

/**
 * GET /api/tasks/:task_id/events - Get raw events for a task (audit log)
 */
router.get('/tasks/:task_id/events', async (req, res) => {
  try {
    const { task_id } = req.params;
    const { limit = '100' } = req.query;
    
    const result = await db.pool.query(
      `SELECT 
        id, event_id, event_type, task_id, workspace_id,
        received_at, processed, processed_at, processing_attempts,
        error_message, raw_payload
      FROM webhook_events
      WHERE task_id = $1
      ORDER BY received_at DESC
      LIMIT $2`,
      [task_id, parseInt(limit, 10)]
    );
    
    res.json({
      task_id,
      count: result.rows.length,
      events: result.rows
    });
  } catch (error) {
    console.error('Error fetching events:', error);
    res.status(500).json({ error: 'Failed to fetch events', message: error.message });
  }
});

/**
 * GET /api/stats - Get comprehensive statistics
 */
router.get('/stats', async (req, res) => {
  try {
    // Task stats by source
    const tasksBySource = await db.pool.query(`
      SELECT 
        synced_by,
        COUNT(*) as total_tasks,
        COUNT(CASE WHEN is_deleted THEN 1 END) as deleted_tasks,
        COUNT(CASE WHEN NOT is_deleted THEN 1 END) as active_tasks
      FROM tasks
      GROUP BY synced_by
    `);
    
    // Event processing stats
    const eventStats = await db.pool.query(`
      SELECT 
        COUNT(*) as total_events,
        COUNT(CASE WHEN processed THEN 1 END) as processed_events,
        COUNT(CASE WHEN NOT processed THEN 1 END) as unprocessed_events,
        COUNT(CASE WHEN processing_attempts > 0 AND NOT processed THEN 1 END) as retry_events
      FROM webhook_events
    `);
    
    // Failed events
    const failedStats = await db.pool.query(`
      SELECT 
        COUNT(*) as total_failed,
        COUNT(DISTINCT task_id) as unique_tasks_failed
      FROM failed_events
    `);
    
    // Status breakdown
    const statusBreakdown = await db.pool.query(`
      SELECT 
        status,
        COUNT(*) as count
      FROM tasks
      WHERE NOT is_deleted
      GROUP BY status
      ORDER BY count DESC
    `);
    
    // Recent sync activity
    const recentActivity = await db.pool.query(`
      SELECT 
        synced_by,
        COUNT(*) as syncs_last_hour,
        MAX(last_synced_at) as last_sync_time
      FROM tasks
      WHERE last_synced_at >= NOW() - INTERVAL '1 hour'
      GROUP BY synced_by
    `);
    
    // Events by type
    const eventsByType = await db.pool.query(`
      SELECT 
        event_type,
        COUNT(*) as count,
        COUNT(CASE WHEN processed THEN 1 END) as processed
      FROM webhook_events
      GROUP BY event_type
      ORDER BY count DESC
    `);
    
    res.json({
      tasks: {
        by_source: tasksBySource.rows,
        by_status: statusBreakdown.rows
      },
      events: {
        summary: eventStats.rows[0],
        by_type: eventsByType.rows
      },
      failed: failedStats.rows[0],
      recent_activity: recentActivity.rows
    });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats', message: error.message });
  }
});

export { router as apiRouter };
