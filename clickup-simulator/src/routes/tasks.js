import { Router } from 'express';
import { storage } from '../storage/index.js';
import { taskStore } from '../storage/taskStore.js';
import { paginateResults } from '../utils/pagination.js';
import { webhookSimulator } from '../utils/webhookSimulator.js';

const router = Router();

// Middleware to check for API downtime
router.use((req, res, next) => {
  if (webhookSimulator.isApiDown()) {
    return res.status(503).json({
      error: 'Service Unavailable',
      message: 'ClickUp API is temporarily unavailable due to simulated downtime',
      retry_after: 60
    });
  }
  next();
});

// GET /clickup/api/v1/tasks/:task_id
router.get('/:task_id', (req, res) => {
  const { task_id } = req.params;
  
  // Get task from in-memory store
  const task = taskStore.getTask(task_id);
  
  if (!task) {
    return res.status(404).json({
      error: 'Task not found',
      message: 'Task does not exist or has been deleted',
      task_id
    });
  }

  res.json(task);
});

// GET /clickup/api/v1/tasks
router.get('/', (req, res) => {
  const { workspace_id, updated_since, cursor, limit = '100' } = req.query;

  if (!workspace_id) {
    return res.status(400).json({
      error: 'workspace_id is required'
    });
  }

  // Parse limit
  const parsedLimit = Math.min(parseInt(limit, 10) || 100, 100);

  // Get all tasks from taskStore
  let tasks = taskStore.getAllTasks()
    .filter(task => !task.is_deleted) // Exclude deleted tasks
    .filter(task => task.workspace_id === workspace_id); // Filter by workspace

  // Filter by updated_since if provided
  if (updated_since) {
    const sinceDate = new Date(updated_since);
    tasks = tasks.filter(task => new Date(task.updated_at) > sinceDate);
  }

  // Sort by updated_at descending (most recent first)
  tasks.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));

  // Apply pagination
  const result = paginateResults(tasks, cursor, parsedLimit);

  res.json({
    tasks: result.items,
    next_cursor: result.next_cursor,
    has_more: result.has_more,
    count: result.items.length
  });
});

export { router as taskRouter };
