import express from 'express';
import { worker } from '../worker/index.js';
import { eventProcessor } from '../worker/eventProcessor.js';
import { taskRepository } from '../services/taskRepository.js';
import { pool } from '../db/index.js';

const router = express.Router();

// Get worker stats
router.get('/stats', async (req, res) => {
  try {
    const stats = await worker.getStats();
    res.json(stats);
  } catch (error) {
    console.error('Error getting worker stats:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Start worker
router.post('/start', async (req, res) => {
  try {
    await worker.start();
    res.json({ message: 'Worker started', status: 'running' });
  } catch (error) {
    console.error('Error starting worker:', error);
    res.status(500).json({ error: 'Failed to start worker' });
  }
});

// Stop worker
router.post('/stop', async (req, res) => {
  try {
    await worker.stop();
    res.json({ message: 'Worker stopped', status: 'stopped' });
  } catch (error) {
    console.error('Error stopping worker:', error);
    res.status(500).json({ error: 'Failed to stop worker' });
  }
});

// Process single batch manually
router.post('/process-batch', async (req, res) => {
  try {
    const batchSize = parseInt(req.body.batchSize) || 10;
    const result = await eventProcessor.processBatch(batchSize);
    res.json(result);
  } catch (error) {
    console.error('Error processing batch:', error);
    res.status(500).json({ error: 'Failed to process batch' });
  }
});

// Get all tasks
router.get('/tasks', async (req, res) => {
  try {
    const { workspace_id, status, is_deleted } = req.query;
    
    let query = 'SELECT * FROM tasks WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (workspace_id) {
      query += ` AND workspace_id = $${paramIndex++}`;
      params.push(workspace_id);
    }

    if (status) {
      query += ` AND status = $${paramIndex++}`;
      params.push(status);
    }

    if (is_deleted !== undefined) {
      query += ` AND is_deleted = $${paramIndex++}`;
      params.push(is_deleted === 'true');
    }

    query += ' ORDER BY updated_at DESC LIMIT 100';

    const result = await pool.query(query, params);
    res.json({
      count: result.rows.length,
      tasks: result.rows
    });
  } catch (error) {
    console.error('Error getting tasks:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get single task
router.get('/tasks/:taskId', async (req, res) => {
  try {
    const task = await taskRepository.getTask(req.params.taskId);
    
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    res.json(task);
  } catch (error) {
    console.error('Error getting task:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get failed events
router.get('/failed-events', async (req, res) => {
  try {
    const query = `
      SELECT * FROM failed_events
      ORDER BY failed_at DESC
      LIMIT 100
    `;
    
    const result = await pool.query(query);
    res.json({
      count: result.rows.length,
      events: result.rows
    });
  } catch (error) {
    console.error('Error getting failed events:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
