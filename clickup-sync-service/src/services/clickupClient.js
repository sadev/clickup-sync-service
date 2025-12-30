/**
 * ClickUp API Client
 * Fetches task details from the simulator/API
 */
class ClickUpClient {
  constructor() {
    // In production, this would come from environment variables
    this.baseUrl = process.env.CLICKUP_API_URL || 'http://clickup-simulator:3000/clickup/api/v1';
    this.apiToken = process.env.CLICKUP_API_TOKEN || 'simulated_token';
    this.maxRetries = 5;
    this.baseDelay = 1000; // 1 second
  }

  /**
   * Sleep for specified milliseconds
   */
  async _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Calculate exponential backoff delay
   */
  _getBackoffDelay(attempt, retryAfter = null) {
    if (retryAfter) {
      return retryAfter * 1000; // Convert seconds to ms
    }
    // Exponential backoff: 1s, 2s, 4s, 8s, 16s
    return this.baseDelay * Math.pow(2, attempt);
  }

  /**
   * Check if error is retryable
   */
  _isRetryableError(status) {
    return status === 429 || status === 503 || status === 500;
  }

  /**
   * Fetch task details from ClickUp API with retry logic
   * @param {string} taskId - Task ID to fetch
   * @returns {Promise<Object>} Task details
   */
  async getTaskDetails(taskId) {
    const url = `${this.baseUrl}/tasks/${taskId}`;
    let lastError;
    
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Authorization': this.apiToken,
            'Content-Type': 'application/json'
          }
        });

        if (!response.ok) {
          if (response.status === 404) {
            // Task not found - might be deleted (not retryable)
            return null;
          }
          
          // Check if error is retryable (429, 503, 500)
          if (this._isRetryableError(response.status) && attempt < this.maxRetries) {
            const retryAfter = response.headers.get('Retry-After');
            const delay = this._getBackoffDelay(attempt, retryAfter);
            
            console.log(`   ⏳ API error ${response.status}, retrying in ${delay}ms (attempt ${attempt + 1}/${this.maxRetries})`);
            await this._sleep(delay);
            continue;
          }
          
          throw new Error(`ClickUp API error: ${response.status} ${response.statusText}`);
        }

        const data = await response.json();
        
        // Log retry success if this wasn't the first attempt
        if (attempt > 0) {
          console.log(`   ✓ Retry successful after ${attempt} attempts`);
        }
        
        return data;
      } catch (error) {
        lastError = error;
        
        // If it's a network error and we have retries left, retry
        if (attempt < this.maxRetries && (error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT')) {
          const delay = this._getBackoffDelay(attempt);
          console.log(`   ⏳ Network error, retrying in ${delay}ms (attempt ${attempt + 1}/${this.maxRetries})`);
          await this._sleep(delay);
          continue;
        }
        
        // Non-retryable error or out of retries
        if (attempt === this.maxRetries) {
          console.error(`❌ Failed to fetch task ${taskId} after ${this.maxRetries} retries:`, error.message);
        }
        throw error;
      }
    }
    
    throw lastError;
  }

  /**
   * Fetch multiple tasks (for batch processing if needed)
   * @param {Array<string>} taskIds - Array of task IDs
   * @returns {Promise<Array<Object>>} Array of task details
   */
  async getTasksBatch(taskIds) {
    const tasks = [];
    
    for (const taskId of taskIds) {
      try {
        const task = await this.getTaskDetails(taskId);
        if (task) {
          tasks.push(task);
        }
      } catch (error) {
        console.error(`⚠️ Failed to fetch task ${taskId} in batch:`, error.message);
        // Continue with other tasks
      }
    }
    
    return tasks;
  }

  /**
   * Generic fetch from simulator (for list endpoints, etc.) with retry logic
   * @param {string} path - API path (e.g., '/tasks?workspace_id=X')
   * @returns {Promise<Object>} API response
   */
  async _fetchFromSimulator(path) {
    const url = path.startsWith('http') ? path : `${this.baseUrl}${path}`;
    let lastError;
    
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'Authorization': this.apiToken,
            'Content-Type': 'application/json'
          }
        });

        if (!response.ok) {
          // Check if error is retryable
          if (this._isRetryableError(response.status) && attempt < this.maxRetries) {
            const retryAfter = response.headers.get('Retry-After');
            const delay = this._getBackoffDelay(attempt, retryAfter);
            
            console.log(`   ⏳ API error ${response.status} on ${path}, retrying in ${delay}ms (attempt ${attempt + 1}/${this.maxRetries})`);
            await this._sleep(delay);
            continue;
          }
          
          throw new Error(`API error: ${response.status} ${response.statusText}`);
        }

        // Log retry success if this wasn't the first attempt
        if (attempt > 0) {
          console.log(`   ✓ Retry successful after ${attempt} attempts`);
        }

        return await response.json();
      } catch (error) {
        lastError = error;
        
        // If it's a network error and we have retries left, retry
        if (attempt < this.maxRetries && (error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT')) {
          const delay = this._getBackoffDelay(attempt);
          console.log(`   ⏳ Network error on ${path}, retrying in ${delay}ms (attempt ${attempt + 1}/${this.maxRetries})`);
          await this._sleep(delay);
          continue;
        }
        
        // Non-retryable error or out of retries
        if (attempt === this.maxRetries) {
          console.error(`❌ Failed to fetch ${path} after ${this.maxRetries} retries:`, error.message);
        }
        throw error;
      }
    }
    
    throw lastError;
  }

  /**
   * Health check for ClickUp API
   * @returns {Promise<boolean>} True if API is accessible
   */
  async healthCheck() {
    try {
      // Try to fetch a dummy task or use a health endpoint if available
      const response = await fetch(`${this.baseUrl}/tasks/health`, {
        method: 'GET',
        headers: {
          'Authorization': this.apiToken
        }
      });
      return response.ok;
    } catch (error) {
      console.error('❌ ClickUp API health check failed:', error.message);
      return false;
    }
  }
}

export const clickupClient = new ClickUpClient();
