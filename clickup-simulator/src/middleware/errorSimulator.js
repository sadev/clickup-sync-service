import { webhookSimulator } from '../utils/webhookSimulator.js';

// Simulate occasional 500 errors (5% chance)
const ERROR_RATE = 0.05;

export function errorSimulator(req, res, next) {
  // Check if API downtime is enabled (blocks task/list endpoints)
  if (webhookSimulator.isApiDown()) {
    return res.status(503).json({
      error: 'Service Unavailable',
      message: 'API is temporarily unavailable due to simulated downtime',
      timestamp: new Date().toISOString(),
      retry_after: 60
    });
  }

  // Randomly throw 500 errors
  if (Math.random() < ERROR_RATE) {
    return res.status(500).json({
      error: 'Internal Server Error',
      message: 'An unexpected error occurred. Please retry.',
      timestamp: new Date().toISOString()
    });
  }

  next();
}
