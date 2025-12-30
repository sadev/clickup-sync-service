import { clickupClient } from './clickupClient.js';
import { taskRepository } from './taskRepository.js';

/**
 * Reconciliation Service
 * Handles periodic backfills and reconciliation to catch missed webhooks and data drift
 */
class ReconciliationService {
  constructor() {
    this.isRunning = false;
    this.currentRun = null;
    this.stats = {
      lastRunAt: null,
      lastRunDuration: null,
      tasksProcessed: 0,
      tasksCreated: 0,
      tasksUpdated: 0,
      tasksDeleted: 0,
      errors: 0
    };
  }

  /**
   * Perform incremental reconciliation (tasks updated since timestamp)
   * @param {string} workspaceId - Workspace ID
   * @param {number} hoursBack - Hours to look back
   * @returns {Promise<Object>} Reconciliation stats
   */
  async performIncrementalReconciliation(workspaceId = 'WS-100', hoursBack = 24) {
    const updatedSince = new Date(Date.now() - hoursBack * 60 * 60 * 1000).toISOString();
    
    console.log('\n🔄 Starting INCREMENTAL reconciliation...');
    console.log(`   Workspace: ${workspaceId}`);
    console.log(`   Updated since: ${updatedSince} (${hoursBack}h ago)`);
    
    return await this._reconcile(workspaceId, updatedSince);
  }

  /**
   * Internal reconciliation logic
   * @private
   */
  async _reconcile(workspaceId, updatedSince) {
    if (this.isRunning) {
      console.log('⚠️  Reconciliation already running, skipping...');
      return { skipped: true };
    }

    this.isRunning = true;
    const startTime = Date.now();
    const runStats = {
      tasksProcessed: 0,
      tasksCreated: 0,
      tasksUpdated: 0,
      tasksDeleted: 0,
      errors: 0,
      apiCalls: 0
    };

    try {
      // Fetch all tasks from ClickUp API with pagination
      const tasks = await this._fetchAllTasks(workspaceId, updatedSince, runStats);
      
      console.log(`\n📊 Fetched ${tasks.length} task(s) from API`);
      
      // Reconcile each task
      for (const apiTask of tasks) {
        try {
          await this._reconcileTask(apiTask, runStats);
          runStats.tasksProcessed++;
        } catch (error) {
          console.error(`   ❌ Error reconciling ${apiTask.task_id}:`, error.message);
          runStats.errors++;
        }
      }

      const duration = Date.now() - startTime;
      
      // Update stats
      this.stats = {
        lastRunAt: new Date().toISOString(),
        lastRunDuration: duration,
        ...runStats
      };

      console.log('\n✅ Reconciliation complete');
      console.log(`   Duration: ${(duration / 1000).toFixed(2)}s`);
      console.log(`   Tasks processed: ${runStats.tasksProcessed}`);
      console.log(`   Created: ${runStats.tasksCreated}, Updated: ${runStats.tasksUpdated}, Deleted: ${runStats.tasksDeleted}`);
      console.log(`   API calls: ${runStats.apiCalls}`);
      console.log(`   Errors: ${runStats.errors}\n`);

      return this.stats;

    } catch (error) {
      console.error('❌ Reconciliation failed:', error.message);
      throw error;
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Fetch all tasks from API with pagination
   * @private
   */
  async _fetchAllTasks(workspaceId, updatedSince, stats) {
    const allTasks = [];
    let cursor = null;
    let hasMore = true;
    let page = 1;
    const MAX_PAGES = 100; // Safety limit: max 10,000 tasks per reconciliation run

    while (hasMore && page <= MAX_PAGES) {
      try {
        console.log(`   📄 Fetching page ${page}...`);
        
        // Build query params
        const params = new URLSearchParams({
          workspace_id: workspaceId,
          limit: '100'
        });
        
        if (updatedSince) {
          params.append('updated_since', updatedSince);
        }
        
        if (cursor) {
          params.append('cursor', cursor);
        }

        // Fetch from API
        const url = `/tasks?${params.toString()}`;
        const response = await clickupClient._fetchFromSimulator(url);
        stats.apiCalls++;

        if (!response || !response.tasks) {
          console.warn('   ⚠️  Empty response from API');
          break;
        }

        allTasks.push(...response.tasks);
        cursor = response.next_cursor;
        hasMore = response.has_more;
        page++;

        console.log(`      Fetched ${response.tasks.length} tasks (total: ${allTasks.length})`);

        // Rate limiting: small delay between pages
        if (hasMore) {
          await this._delay(200); // 200ms between requests
        }

      } catch (error) {
        console.error(`   ❌ Error fetching page ${page}:`, error.message);
        stats.errors++;
        break;
      }
    }

    if (page > MAX_PAGES) {
      console.warn(`   ⚠️  Hit pagination safety limit (${MAX_PAGES} pages). Consider reducing lookback window.`);
    }

    return allTasks;
  }

  /**
   * Reconcile a single task
   * @private
   */
  async _reconcileTask(apiTask, stats) {
    // Get existing task from database
    const dbTask = await taskRepository.getTask(apiTask.task_id);

    if (!dbTask) {
      // Task doesn't exist in DB - create it
      console.log(`   ➕ Creating: ${apiTask.task_id}`);
      await taskRepository.upsertTask(apiTask, 'reconciliation');
      stats.tasksCreated++;
    } else if (this._needsUpdate(dbTask, apiTask)) {
      // Task exists but is outdated - update it
      console.log(`   🔄 Updating: ${apiTask.task_id} (v${dbTask.version} → v${apiTask.version})`);
      await taskRepository.upsertTask(apiTask, 'reconciliation');
      stats.tasksUpdated++;
    } else {
      // Task is up to date - skip
      // (no log to avoid spam)
    }
  }

  /**
   * Check if task needs update
   * @private
   */
  _needsUpdate(dbTask, apiTask) {
    // Compare versions
    if (apiTask.version && dbTask.version && apiTask.version > dbTask.version) {
      return true;
    }

    // Compare updated_at timestamps
    const dbUpdated = new Date(dbTask.clickup_updated_at);
    const apiUpdated = new Date(apiTask.updated_at);
    
    if (apiUpdated > dbUpdated) {
      return true;
    }

    // Check if marked deleted in DB but exists in API
    if (dbTask.is_deleted) {
      return true;
    }

    return false;
  }

  /**
   * Helper to delay execution (rate limiting)
   * @private
   */
  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get reconciliation stats
   */
  getStats() {
    return {
      ...this.stats,
      isRunning: this.isRunning
    };
  }
}

export const reconciliationService = new ReconciliationService();
