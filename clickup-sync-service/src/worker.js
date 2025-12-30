import { eventRepository } from './services/eventRepository.js';
import { taskRepository } from './services/taskRepository.js';
import { clickupClient } from './services/clickupClient.js';

/**
 * Event Processing Worker
 * Continuously polls for unprocessed webhook events and syncs task data from ClickUp API
 */
class EventWorker {
  constructor() {
    this.isRunning = false;
    this.pollInterval = 5000;        // 5 seconds when events found
    this.idleInterval = 30000;       // 30 seconds when no events
    this.batchSize = 10;             // Process up to 10 events per cycle
    this.timeoutId = null;
    this.stats = {
      processed: 0,
      failed: 0,
      startTime: null
    };
  }

  /**
   * Start the worker
   */
  async start() {
    this.isRunning = true;
    this.stats.startTime = new Date();
    
    console.log('\n🔄 Event Worker Starting...');
    console.log(`   Batch Size: ${this.batchSize}`);
    console.log(`   Poll Interval: ${this.pollInterval}ms (active) / ${this.idleInterval}ms (idle)`);
    console.log(`   Max Attempts: 3\n`);
    
    // Setup graceful shutdown
    process.on('SIGTERM', () => this.stop('SIGTERM'));
    process.on('SIGINT', () => this.stop('SIGINT'));
    
    // Start polling loop
    await this.poll();
  }

  /**
   * Main polling loop
   */
  async poll() {
    if (!this.isRunning) return;

    try {
      const eventsProcessed = await this.processEventBatch();
      
      // Adaptive backoff: use longer interval when idle
      const nextInterval = eventsProcessed > 0 
        ? this.pollInterval 
        : this.idleInterval;
      
      this.timeoutId = setTimeout(() => this.poll(), nextInterval);
    } catch (error) {
      console.error('❌ Poll cycle error:', error.message);
      // Continue running even after errors
      this.timeoutId = setTimeout(() => this.poll(), this.pollInterval);
    }
  }

  /**
   * Process a batch of tasks
   * @returns {Promise<number>} Number of tasks processed
   */
  async processEventBatch() {
    try {
      // Fetch distinct task IDs with unprocessed events
      const taskIds = await eventRepository.getUnprocessedTaskIds(this.batchSize);
      
      if (taskIds.length === 0) {
        return 0;
      }

      console.log(`\n📦 Processing batch of ${taskIds.length} task(s)...`);

      // Process each task
      let successCount = 0;
      let totalEvents = 0;
      for (const taskId of taskIds) {
        const { success, eventCount } = await this.processTaskEvents(taskId);
        if (success) {
          successCount++;
        }
        totalEvents += eventCount;
      }

      console.log(`✅ Batch complete: ${successCount}/${taskIds.length} tasks successful (${totalEvents} events)\n`);
      
      return taskIds.length;
    } catch (error) {
      console.error('❌ Error processing batch:', error.message);
      return 0;
    }
  }

  /**
   * Process all events for a single task
   * @param {string} taskId - Task ID
   * @returns {Promise<{success: boolean, eventCount: number}>}
   */
  async processTaskEvents(taskId) {
    const startTime = Date.now();
    
    try {
      // Get all unprocessed events for this task
      const events = await eventRepository.getUnprocessedEventsByTask(taskId);
      
      if (events.length === 0) {
        return { success: true, eventCount: 0 };
      }

      console.log(`  🔄 Task: ${taskId} (${events.length} event(s))`);
      
      // Fetch current task data from ClickUp API once
      const taskData = await clickupClient.getTaskDetails(taskId);
      
      if (!taskData) {
        // Task not found - mark as deleted
        console.log(`     ⚠️  Task not found in API, marking as deleted`);
        await taskRepository.markTaskDeleted(taskId);
      } else {
        // Upsert task data (source of truth)
        await taskRepository.upsertTask(taskData);
        console.log(`     ✓ Task synced: "${taskData.title}"`);
        console.log(`     Status: ${taskData.status}, Priority: ${taskData.priority || 'none'}`);
      }

      // Mark all events for this task as processed
      const eventIds = events.map(e => e.event_id);
      await eventRepository.markEventsProcessed(eventIds);
      
      const duration = Date.now() - startTime;
      console.log(`     ⏱️  Duration: ${duration}ms (${events.length} events)\n`);
      
      this.stats.processed += events.length;
      return { success: true, eventCount: events.length };
      
    } catch (error) {
      console.error(`     ❌ Processing failed for ${taskId}: ${error.message}`);
      
      // Get events again and handle failures
      const events = await eventRepository.getUnprocessedEventsByTask(taskId);
      
      for (const event of events) {
        // Increment attempt counter
        await eventRepository.incrementProcessingAttempts(event.event_id, error.message);
        
        // Check if we've exceeded max attempts
        if (event.processing_attempts + 1 >= 3) {
          console.log(`     ⚰️  Event ${event.event_id} max attempts reached, moving to DLQ`);
          await eventRepository.moveToFailedEvents(event);
        }
      }
      
      this.stats.failed += events.length;
      return { success: false, eventCount: events.length };
    }
  }

  /**
   * Stop the worker gracefully
   */
  async stop(signal) {
    if (!this.isRunning) return;
    
    console.log(`\n🛑 Stopping worker (${signal})...`);
    this.isRunning = false;
    
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
    }

    // Print final stats
    const uptime = Math.floor((Date.now() - this.stats.startTime) / 1000);
    console.log('\n📊 Worker Statistics:');
    console.log(`   Uptime: ${uptime}s`);
    console.log(`   Processed: ${this.stats.processed}`);
    console.log(`   Failed: ${this.stats.failed}`);
    
    const stats = await eventRepository.getStats();
    console.log(`   Pending: ${stats.unprocessed}`);
    console.log(`   Dead Letter: ${stats.failed}\n`);
    
    console.log('👋 Worker stopped gracefully\n');
    
    // Don't call process.exit() - let the main process handle that
  }

  /**
   * Get current worker status
   */
  getStatus() {
    return {
      isRunning: this.isRunning,
      stats: this.stats,
      uptime: this.stats.startTime 
        ? Math.floor((Date.now() - this.stats.startTime) / 1000)
        : 0
    };
  }
}

// Create singleton instance
export const eventWorker = new EventWorker();

// If running as main module, start the worker
if (import.meta.url === `file://${process.argv[1]}`) {
  eventWorker.start().catch(error => {
    console.error('❌ Worker failed to start:', error);
    process.exit(1);
  });
}
