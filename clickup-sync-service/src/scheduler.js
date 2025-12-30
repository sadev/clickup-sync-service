import { reconciliationService } from './services/reconciliationService.js';

/**
 * Reconciliation Scheduler
 * Runs periodic reconciliation jobs
 */
class ReconciliationScheduler {
  constructor() {
    this.isRunning = false;
    this.intervals = {
      incremental: null  // Hourly incremental sync
    };
    
    // Configuration
    this.config = {
      workspaceId: process.env.WORKSPACE_ID || 'WS-100',
      incrementalIntervalMs: 60 * 60 * 1000,      // 1 hour
      incrementalLookbackHours: 24,                // Look back 24 hours
      enableIncremental: true
    };
  }

  /**
   * Start the scheduler
   */
  start() {
    if (this.isRunning) {
      console.log('⚠️  Scheduler already running');
      return;
    }

    console.log('\n⏰ Starting Reconciliation Scheduler...');
    console.log(`   Workspace: ${this.config.workspaceId}`);
    console.log(`   Incremental: Every ${this.config.incrementalIntervalMs / 60000} minutes (${this.config.incrementalLookbackHours}h lookback)\n`);

    this.isRunning = true;

    // Schedule incremental reconciliation
    if (this.config.enableIncremental) {
      this._scheduleIncremental();
    }
  }

  /**
   * Stop the scheduler
   */
  stop() {
    if (!this.isRunning) return;

    console.log('\n⏰ Stopping Reconciliation Scheduler...\n');
    this.isRunning = false;

    if (this.intervals.incremental) {
      clearInterval(this.intervals.incremental);
      this.intervals.incremental = null;
    }
  }

  /**
   * Schedule incremental reconciliation
   * @private
   */
  _scheduleIncremental() {
    // Run immediately on start
    this._runIncremental();

    // Then run periodically
    this.intervals.incremental = setInterval(() => {
      this._runIncremental();
    }, this.config.incrementalIntervalMs);
  }

  /**
   * Run incremental reconciliation
   * @private
   */
  async _runIncremental() {
    try {
      await reconciliationService.performIncrementalReconciliation(
        this.config.workspaceId,
        this.config.incrementalLookbackHours
      );
    } catch (error) {
      console.error('❌ Scheduled incremental reconciliation failed:', error.message);
    }
  }

  /**
   * Manually trigger reconciliation
   */
  async triggerIncremental(hoursBack = null) {
    const hours = hoursBack || this.config.incrementalLookbackHours;
    return await reconciliationService.performIncrementalReconciliation(
      this.config.workspaceId,
      hours
    );
  }

  /**
   * Update configuration
   */
  updateConfig(newConfig) {
    this.config = { ...this.config, ...newConfig };
    
    // Restart scheduler with new config
    if (this.isRunning) {
      this.stop();
      this.start();
    }
  }

  /**
   * Get scheduler status
   */
  getStatus() {
    return {
      isRunning: this.isRunning,
      config: this.config,
      reconciliationStats: reconciliationService.getStats()
    };
  }
}

export const reconciliationScheduler = new ReconciliationScheduler();
