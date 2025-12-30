import { eventRepository } from '../services/eventRepository.js';
import { taskRepository } from '../services/taskRepository.js';
import { clickupClient } from '../services/clickupClient.js';

/**
 * Event Processor
 * Processes webhook events by fetching current truth from ClickUp API
 */
class EventProcessor {
  /**
   * Process a single event
   * @param {Object} event - Event from webhook_events table
   */
  async processEvent(event) {
    console.log(`\n📋 Processing event: ${event.event_type} (${event.event_id})`);
    console.log(`   Task: ${event.task_id}`);
    console.log(`   Attempt: ${event.processing_attempts + 1}`);

    try {
      // Handle delete events differently
      if (event.event_type === 'task.deleted') {
        await taskRepository.markTaskDeleted(event.task_id);
        console.log(`   ✓ Marked task as deleted`);
      } else {
        // Fetch current truth from ClickUp API
        const taskDetails = await clickupClient.getTaskDetails(event.task_id);

        if (!taskDetails) {
          // Task not found - might have been deleted
          console.log(`   ⚠ Task not found (404) - marking as deleted`);
          await taskRepository.markTaskDeleted(event.task_id);
        } else {
          // Normalize and upsert task data
          const normalizedTask = clickupClient.normalizeTask(taskDetails);
          await taskRepository.upsertTask(normalizedTask);
          console.log(`   ✓ Synced task (version ${normalizedTask.version})`);
        }
      }

      // Mark event as processed
      await eventRepository.markEventProcessed(event.event_id);
      console.log(`   ✓ Event processed successfully`);

      return { success: true };
    } catch (error) {
      console.error(`   ✗ Error processing event: ${error.message}`);

      // API client already handled retries (5 attempts for transient errors)
      // Any error at this point means either:
      //   - Permanent error (400, 401, 403) - shouldn't retry
      //   - Transient error exhausted (429, 503, 500) - already retried 5 times
      // Move directly to DLQ without additional retries
      console.log(`   ⚠ Moving to dead letter queue (API retries exhausted or permanent error)`);
      
      await eventRepository.incrementProcessingAttempts(event.event_id, error.message);
      await eventRepository.moveToFailedEvents(event);

      return { success: false, error: error.message };
    }
  }

  /**
   * Process batch of events
   * @param {number} batchSize - Number of events to process
   */
  async processBatch(batchSize = 10) {
    try {
      const events = await eventRepository.getUnprocessedEvents(batchSize);

      if (events.length === 0) {
        return { processed: 0, failed: 0 };
      }

      console.log(`\n🔄 Processing batch of ${events.length} events`);

      let processed = 0;
      let failed = 0;

      for (const event of events) {
        const result = await this.processEvent(event);
        if (result.success) {
          processed++;
        } else {
          failed++;
        }
      }

      console.log(`\n✓ Batch complete: ${processed} processed, ${failed} failed`);

      return { processed, failed };
    } catch (error) {
      console.error(`✗ Batch processing error: ${error.message}`);
      throw error;
    }
  }
}

export const eventProcessor = new EventProcessor();
