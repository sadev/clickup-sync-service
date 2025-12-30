import crypto from 'crypto';
import axios from 'axios';
import { WEBHOOK_SECRET } from '../index.js';
import { storage } from '../storage/index.js';

let eventCounter = 0;

function generateEventId() {
  eventCounter++;
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `evt_${timestamp}${random}`.substring(0, 30);
}

function generateSignature(payload, secret) {
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(payload);
  return hmac.digest('hex');
}

export async function emitWebhookEvent(event) {
  const webhooks = storage.getWebhooks();
  
  if (webhooks.length === 0) {
    console.log('No webhooks registered. Event not sent:', event.event_type);
    return;
  }

  const payload = JSON.stringify(event);
  const signature = generateSignature(payload, WEBHOOK_SECRET);

  const headers = {
    'Content-Type': 'application/json',
    'X-ClickUp-Signature': signature,
    'X-ClickUp-Event-Id': event.event_id,
    'X-ClickUp-Event-Type': event.event_type
  };

  console.log(`\n🔔 Emitting webhook event: ${event.event_type} (${event.event_id})`);
  console.log(`   Task: ${event.task_id}`);
  console.log(`   Webhooks: ${webhooks.length}`);

  const results = await Promise.allSettled(
    webhooks.map(async (url) => {
      try {
        const response = await axios.post(url, payload, { 
          headers,
          timeout: 5000,
          validateStatus: () => true // Don't throw on any status
        });
        
        console.log(`   ✓ ${url} - ${response.status}`);
        return { url, status: response.status, success: true };
      } catch (error) {
        console.log(`   ✗ ${url} - ${error.message}`);
        return { url, error: error.message, success: false };
      }
    })
  );

  return results;
}

export function createTaskUpdateEvent(taskId, workspaceId, changes, actor) {
  return {
    event_id: generateEventId(),
    event_type: 'task.updated',
    workspace_id: workspaceId,
    task_id: taskId,
    occurred_at: new Date().toISOString(),
    delivery_attempt: 1,
    actor: actor,
    changes: changes
  };
}

export function createTaskCreatedEvent(taskId, workspaceId, taskData, actor) {
  return {
    event_id: generateEventId(),
    event_type: 'task.created',
    workspace_id: workspaceId,
    task_id: taskId,
    occurred_at: new Date().toISOString(),
    delivery_attempt: 1,
    actor: actor,
    task: taskData
  };
}

export function createTaskDeletedEvent(taskId, workspaceId, actor) {
  return {
    event_id: generateEventId(),
    event_type: 'task.deleted',
    workspace_id: workspaceId,
    task_id: taskId,
    occurred_at: new Date().toISOString(),
    delivery_attempt: 1,
    actor: actor
  };
}
