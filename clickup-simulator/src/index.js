import express from 'express';
import { createServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { taskRouter } from './routes/tasks.js';
import { webhookRouter } from './routes/webhooks.js';
import { errorSimulator } from './middleware/errorSimulator.js';
import { rateLimiter } from './middleware/rateLimiter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = createServer(app);

const PORT = process.env.PORT || 3000;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'default-webhook-secret';

// Middleware
app.use(express.json());
app.use(express.raw({ type: 'application/json' }));

// Serve static files (UI)
app.use(express.static(path.join(__dirname, '../public')));

// Apply error simulator to all API routes
app.use('/clickup/api', errorSimulator);

// Apply rate limiter to API routes
app.use('/clickup/api', rateLimiter);

// Routes
app.use('/clickup/api/v1/tasks', taskRouter);
app.use('/webhooks', webhookRouter);
app.use('/api/simulation', webhookRouter); // Simulation endpoints

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

server.listen(PORT, () => {
  console.log(`ClickUp Simulator running on port ${PORT}`);
  console.log(`Webhook Secret: ${WEBHOOK_SECRET}`);
  console.log(`\nWeb UI: http://localhost:${PORT}`);
  console.log(`\nAvailable endpoints:`);
  console.log(`  GET  /clickup/api/v1/tasks/:task_id`);
  console.log(`  GET  /clickup/api/v1/tasks?workspace_id=X&updated_since=ISO&cursor=X&limit=100`);
  console.log(`  POST /webhooks/register - Register webhook endpoint`);
  console.log(`  POST /api/simulation/trigger - Trigger test event`);
});

export { WEBHOOK_SECRET };
