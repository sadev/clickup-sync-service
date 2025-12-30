/**
 * In-Memory Task Store
 * Stores simulated task data for GET requests
 */
class TaskStore {
  constructor() {
    // Map of task_id -> task data
    this.tasks = new Map();
  }

  /**
   * Create or update a task
   * @param {string} taskId - Task ID
   * @param {Object} taskData - Task data
   */
  upsertTask(taskId, taskData) {
    this.tasks.set(taskId, {
      ...taskData,
      updated_at: new Date().toISOString(),
      version: (this.tasks.get(taskId)?.version || 0) + 1
    });
  }

  /**
   * Mark task as deleted
   * @param {string} taskId - Task ID
   */
  deleteTask(taskId) {
    const task = this.tasks.get(taskId);
    if (task) {
      this.tasks.set(taskId, {
        ...task,
        is_deleted: true,
        updated_at: new Date().toISOString(),
        version: task.version + 1
      });
    }
  }

  /**
   * Get task by ID
   * @param {string} taskId - Task ID
   * @returns {Object|null} Task data or null if not found/deleted
   */
  getTask(taskId) {
    const task = this.tasks.get(taskId);
    
    // Return null if task doesn't exist or is deleted
    if (!task || task.is_deleted) {
      return null;
    }
    
    return task;
  }

  /**
   * Check if task exists (including deleted)
   * @param {string} taskId - Task ID
   * @returns {boolean}
   */
  hasTask(taskId) {
    return this.tasks.has(taskId);
  }

  /**
   * Get all tasks (for debugging)
   * @returns {Array} Array of all tasks
   */
  getAllTasks() {
    return Array.from(this.tasks.values());
  }

  /**
   * Clear all tasks
   */
  clear() {
    this.tasks.clear();
  }

  /**
   * Get store statistics
   * @returns {Object} Store stats
   */
  getStats() {
    const tasks = Array.from(this.tasks.values());
    return {
      total: tasks.length,
      active: tasks.filter(t => !t.is_deleted).length,
      deleted: tasks.filter(t => t.is_deleted).length
    };
  }
}

// Singleton instance
export const taskStore = new TaskStore();
