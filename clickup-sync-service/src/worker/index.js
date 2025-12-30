import { eventProcessor } from './eventProcessor.js';
import { eventRepository } from '../services/eventRepository.js';

const POLLING_INTERVAL = parseInt(process.env.WORKER_POLLING_INTERVAL_MS) || 5000;
const BATCH_SIZE = parseInt(process.env.WORKER_BATCH_SIZE) || 10;

/**
 * Background Worker
 * Continuously polls for unprocessed events and processes them
 */
class Worker {
  constructor() {
    this.isRunning = false;
    this.pollingTimer = null;
  }

  /**
   * Start the worker
   */
  async start() {
    if (this.isRunning) {
      console.log('⚠ Worker already running');
      return;
    }

    this.isRunning = true;
    console.log('\n🚀 Starting background worker');
    console.log(`   Polling interval: ${POLLING_INTERVAL}ms`);
    console.log(`   Batch size: ${BATCH_SIZE}`);

    // Start polling loop
    this.poll();
  }

  /**
   * Stop the worker
   */
  async stop() {
    console.log('\n⏸ Stopping background worker');
    this.isRunning = false;
    
    if (this.pollingTimer) {
      clearTimeout(this.pollingTimer);
      this.pollingTimer = null;
    }
  }

  /**
   * Polling loop
   */
  async poll() {
    if (!this.isRunning) {
      return;
    }

    try {
      // Process batch of events
      await eventProcessor.processBatch(BATCH_SIZE);
    } catch (error) {
      console.error(`⚠ Worker error: ${error.message}`);
    }

    // Schedule next poll
    this.pollingTimer = setTimeout(() => this.poll(), POLLING_INTERVAL);
  }

  /**
   * Get worker stats
   */
  async getStats() {
    const stats = await eventRepository.getStats();
    return {
      isRunning: this.isRunning,
      pollingInterval: POLLING_INTERVAL,
      batchSize: BATCH_SIZE,
      ...stats
    };
  }
}

export const worker = new Worker();
