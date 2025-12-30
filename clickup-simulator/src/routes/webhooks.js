import { Router } from 'express';
import { storage } from '../storage/index.js';
import { taskStore } from '../storage/taskStore.js';
import { webhookSimulator } from '../utils/webhookSimulator.js';
import { createTaskUpdateEvent, createTaskCreatedEvent, createTaskDeletedEvent } from '../utils/webhook.js';

const router = Router();

// POST /webhooks/register - Register a webhook endpoint
router.post('/register', (req, res) => {
  const { url } = req.body;

  if (!url) {
    return res.status(400).json({
      error: 'url is required',
      message: 'Provide a webhook URL to register'
    });
  }

  // Validate URL format
  try {
    new URL(url);
  } catch (e) {
    return res.status(400).json({
      error: 'Invalid URL',
      message: 'Provide a valid HTTP/HTTPS URL'
    });
  }

  storage.registerWebhook(url);

  res.status(201).json({
    message: 'Webhook registered successfully',
    url,
    timestamp: new Date().toISOString()
  });
});

// DELETE /webhooks/unregister - Unregister a webhook endpoint
router.delete('/unregister', (req, res) => {
  const { url } = req.body;

  if (!url) {
    return res.status(400).json({
      error: 'url is required'
    });
  }

  const removed = storage.unregisterWebhook(url);

  if (!removed) {
    return res.status(404).json({
      error: 'Webhook not found',
      url
    });
  }

  res.json({
    message: 'Webhook unregistered successfully',
    url
  });
});

// GET /webhooks - List all registered webhooks
router.get('/', (req, res) => {
  const webhooks = storage.getWebhooks();

  res.json({
    webhooks,
    count: webhooks.length
  });
});

// POST /config - Update simulation configuration
router.post('/config', (req, res) => {
  const config = req.body;
  webhookSimulator.setConfig(config);
  
  res.json({
    message: 'Simulation config updated',
    config: webhookSimulator.getConfig()
  });
});

// GET /config - Get current simulation configuration
router.get('/config', (req, res) => {
  res.json(webhookSimulator.getConfig());
});

// GET /history - Get simulation history
router.get('/history', (req, res) => {
  res.json(webhookSimulator.getHistory());
});

// DELETE /history - Clear simulation history
router.delete('/history', (req, res) => {
  webhookSimulator.clearHistory();
  res.json({ message: 'History cleared' });
});

// GET /status - Get simulation status
router.get('/status', (req, res) => {
  res.json(webhookSimulator.getStatus());
});

// POST /start - Start simulation
router.post('/start', (req, res) => {
  const status = webhookSimulator.start();
  res.json({ 
    message: 'Simulation started',
    ...status
  });
});

// POST /stop - Stop simulation
router.post('/stop', (req, res) => {
  const status = webhookSimulator.stop();
  res.json({ 
    message: 'Simulation stopped',
    ...status
  });
});

// POST /trigger - Manually trigger a webhook event
router.post('/trigger', async (req, res) => {
  const { taskId, workspaceId, eventType } = req.body;
  
  if (!taskId || !workspaceId) {
    return res.status(400).json({
      error: 'taskId and workspaceId are required'
    });
  }
  
  // Use the provided eventType, or default to 'updated'
  // (out-of-order will randomize inside simulateEvent)
  const config = webhookSimulator.getConfig();
  const type = eventType || 'updated';
  
  const actor = { id: 'user_123', name: 'Test User' };
  
  let event;
  
  if (type === 'created') {
    const taskData = {
      task_id: taskId,
      workspace_id: workspaceId,
      title: `Task ${taskId}`,
      description: 'Simulated task for testing',
      status: 'OPEN',
      priority: 'medium',
      assignees: [{ user_id: actor.id, name: actor.name }],
      tags: ['simulated', 'test'],
      custom_fields: { environment: 'development' },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      is_deleted: false,
      version: 1
    };
    
    // Store task in memory
    taskStore.upsertTask(taskId, taskData);
    
    event = createTaskCreatedEvent(taskId, workspaceId, taskData, actor);
  } else if (type === 'deleted') {
    // Mark task as deleted in store
    taskStore.deleteTask(taskId);
    
    event = createTaskDeletedEvent(taskId, workspaceId, actor);
  } else {
    // Default to updated - create task if it doesn't exist
    if (!taskStore.hasTask(taskId)) {
      const taskData = {
        task_id: taskId,
        workspace_id: workspaceId,
        title: `Task ${taskId}`,
        description: 'Simulated task for testing',
        status: 'IN_PROGRESS',
        priority: 'medium',
        assignees: [{ user_id: actor.id, name: actor.name }],
        tags: ['simulated', 'test'],
        custom_fields: { environment: 'development' },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        is_deleted: false,
        version: 1
      };
      taskStore.upsertTask(taskId, taskData);
    } else {
      // Update existing task
      const existingTask = taskStore.getTask(taskId);
      if (existingTask) {
        taskStore.upsertTask(taskId, {
          ...existingTask,
          status: 'IN_PROGRESS'
        });
      }
    }
    
    event = createTaskUpdateEvent(
      taskId,
      workspaceId,
      { status: { old: 'open', new: 'in progress' } },
      actor
    );
  }
  
  try {
    const result = await webhookSimulator.simulateEvent(event);
    
    res.json({
      message: result.delivered ? 'Event sent successfully' : 'Event dropped',
      event_id: event.event_id,
      event_type: event.event_type,
      simulations: result.simulations,
      delivered: result.delivered,
      count: result.count
    });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to trigger webhook',
      message: error.message
    });
  }
});

export { router as webhookRouter };
