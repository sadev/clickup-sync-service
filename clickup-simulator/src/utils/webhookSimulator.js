import { emitWebhookEvent } from './webhook.js';
import { storage } from '../storage/index.js';
import { createTaskUpdateEvent, createTaskCreatedEvent, createTaskDeletedEvent } from './webhook.js';

// Helper function to generate a random event with different event_type
function generateRandomEvent(baseEvent, sequenceId) {
  const eventTypes = ['created', 'updated', 'deleted'];
  const randomType = eventTypes[Math.floor(Math.random() * eventTypes.length)];
  
  const newEvent = {
    ...baseEvent,
    event_id: `${baseEvent.event_id}_seq${sequenceId}`,
    event_type: `task.${randomType}`,
    event_time: baseEvent.event_time,
    occurred_at: baseEvent.occurred_at,
    task_id: baseEvent.task_id,
    workspace_id: baseEvent.workspace_id
  };
  
  // Preserve task data for created events, changes for updated events
  if (randomType === 'created' && baseEvent.task) {
    newEvent.task = baseEvent.task;
  } else if (randomType === 'updated' && baseEvent.changes) {
    newEvent.changes = baseEvent.changes;
  }
  // For deleted events, we only need task_id and workspace_id (already set above)
  
  return newEvent;
}

class WebhookSimulator {
  constructor() {
    this.isRunning = true; // Start running by default
    this.config = {
      duplicates: false,
      missedWebhooks: false,
      apiDowntime: false,
      duplicateCount: 2
    };
    this.eventQueue = [];
    this.history = [];
    this.maxHistorySize = 100;
    this.eventCounter = 0;
  }

  isWebhookBlocked() {
    // Return missedWebhooks state - when enabled, webhooks are not sent
    return this.config.missedWebhooks;
  }

  isApiDown() {
    // Return API downtime state - when enabled, task APIs return 503
    return this.config.apiDowntime;
  }

  start() {
    this.isRunning = true;
    this.addToHistory({
      type: 'system',
      message: 'Simulation started',
      delivered: false
    });
    return { running: this.isRunning };
  }

  stop() {
    this.isRunning = false;
    this.addToHistory({
      type: 'system',
      message: 'Simulation stopped',
      delivered: false
    });
    return { running: this.isRunning };
  }

  getStatus() {
    return {
      running: this.isRunning,
      config: this.config,
      historyCount: this.history.length,
      eventsGenerated: this.eventCounter
    };
  }

  setConfig(config) {
    this.config = { ...this.config, ...config };
  }

  getConfig() {
    return { ...this.config };
  }

  getHistory() {
    return [...this.history].reverse(); // Most recent first
  }

  clearHistory() {
    this.history = [];
  }

  addToHistory(entry) {
    this.history.push({
      ...entry,
      timestamp: new Date().toISOString()
    });
    
    if (this.history.length > this.maxHistorySize) {
      this.history.shift();
    }
  }

  async simulateEvent(event) {
    // Check if simulation is running
    if (!this.isRunning) {
      this.addToHistory({
        type: 'blocked',
        eventId: event.event_id,
        eventType: event.event_type,
        message: 'Event blocked - simulation stopped',
        delivered: false
      });
      
      return { 
        simulations: ['stopped'], 
        delivered: false, 
        message: 'Simulation is stopped' 
      };
    }

    const simulations = [];

    // Check for missed webhooks simulation
    if (this.isWebhookBlocked()) {
      this.addToHistory({
        type: 'missed',
        eventId: event.event_id,
        eventType: event.event_type,
        message: 'Webhook not sent (simulating missed event)',
        delivered: false
      });
      
      simulations.push('missed-webhook');
      return { 
        simulations, 
        delivered: false, 
        message: 'Webhook blocked - simulating missed event' 
      };
    }

    const eventsToSend = [];

    // Handle duplicates
    if (this.config.duplicates) {
      for (let i = 0; i < this.config.duplicateCount; i++) {
        eventsToSend.push({ ...event, delivery_attempt: i + 1 });
      }
      simulations.push('duplicates');
    } else {
      eventsToSend.push(event);
    }

    // Send events
    const results = [];
    for (let i = 0; i < eventsToSend.length; i++) {
      const evt = eventsToSend[i];

      const result = await emitWebhookEvent(evt);
      results.push(result);

      this.addToHistory({
        type: 'sent',
        eventId: evt.event_id,
        eventType: evt.event_type,
        attempt: evt.delivery_attempt || 1,
        simulations: [...simulations],
        delivered: true,
        webhookCount: storage.getWebhooks().length
      });
    }

    return {
      simulations,
      delivered: true,
      count: eventsToSend.length,
      results
    };
  }
}

// Singleton instance
export const webhookSimulator = new WebhookSimulator();
