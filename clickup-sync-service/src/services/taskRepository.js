import { db } from '../db/index.js';

/**
 * Task Repository
 * Handles database operations for tasks table
 */
class TaskRepository {
  /**
   * Upsert task data into tasks table
   * @param {Object} taskData - Normalized task data
   * @param {string} source - Source of sync ('worker' or 'reconciliation')
   */
  async upsertTask(taskData, source = 'worker') {
    const query = `
      INSERT INTO tasks (
        task_id, workspace_id, title, description, status, priority,
        assignees, tags, custom_fields, is_deleted, version,
        clickup_created_at, clickup_updated_at, synced_by
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14
      )
      ON CONFLICT (task_id) DO UPDATE SET
        workspace_id = EXCLUDED.workspace_id,
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        status = EXCLUDED.status,
        priority = EXCLUDED.priority,
        assignees = EXCLUDED.assignees,
        tags = EXCLUDED.tags,
        custom_fields = EXCLUDED.custom_fields,
        is_deleted = EXCLUDED.is_deleted,
        version = EXCLUDED.version,
        clickup_updated_at = EXCLUDED.clickup_updated_at,
        last_synced_at = CURRENT_TIMESTAMP,
        sync_count = tasks.sync_count + 1,
        synced_by = EXCLUDED.synced_by,
        updated_at = CURRENT_TIMESTAMP
      WHERE tasks.version < EXCLUDED.version OR tasks.clickup_updated_at < EXCLUDED.clickup_updated_at
      RETURNING *;
    `;

    const values = [
      taskData.task_id,
      taskData.workspace_id,
      taskData.title,
      taskData.description,
      taskData.status,
      taskData.priority,
      JSON.stringify(taskData.assignees),
      JSON.stringify(taskData.tags),
      JSON.stringify(taskData.custom_fields),
      taskData.is_deleted,
      taskData.version,
      taskData.created_at,
      taskData.updated_at,
      source
    ];

    const result = await db.pool.query(query, values);
    return result.rows[0];
  }

  /**
   * Mark task as deleted
   * @param {string} taskId - Task ID to mark as deleted
   */
  async markTaskDeleted(taskId) {
    const query = `
      UPDATE tasks
      SET is_deleted = TRUE,
          last_synced_at = CURRENT_TIMESTAMP,
          sync_count = sync_count + 1,
          updated_at = CURRENT_TIMESTAMP
      WHERE task_id = $1
      RETURNING *;
    `;

    const result = await db.pool.query(query, [taskId]);
    return result.rows[0];
  }

  /**
   * Get task by ID
   * @param {string} taskId - Task ID
   */
  async getTask(taskId) {
    const query = 'SELECT * FROM tasks WHERE task_id = $1';
    const result = await db.pool.query(query, [taskId]);
    return result.rows[0] || null;
  }

  /**
   * Get all tasks for a workspace
   * @param {string} workspaceId - Workspace ID
   * @returns {Promise<Array>} Array of tasks
   */
  async getTasksByWorkspace(workspaceId) {
    const query = `
      SELECT * FROM tasks 
      WHERE workspace_id = $1 
      ORDER BY clickup_updated_at DESC
    `;
    const result = await db.pool.query(query, [workspaceId]);
    return result.rows;
  }
}

export const taskRepository = new TaskRepository();
