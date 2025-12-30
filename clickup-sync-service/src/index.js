import express from 'express';
import axios from 'axios';
import path from 'path';
import { fileURLToPath } from 'url';
import { webhookRouter } from './routes/webhook.js';
import { apiRouter } from './routes/api.js';
import { db } from './db/index.js';
import { eventWorker } from './worker.js';
import { reconciliationScheduler } from './scheduler.js';
import { reconciliationService } from './services/reconciliationService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 4000;
const SIMULATOR_URL = process.env.SIMULATOR_URL || 'http://clickup-simulator:3000';
const SERVICE_URL = process.env.SERVICE_URL || 'http://clickup-sync-service:4000';

// Middleware
app.use(express.json());

// Serve static files
app.use(express.static(path.join(__dirname, '../public')));

// Routes
app.use('/webhook', webhookRouter);
app.use('/api', apiRouter);

// Health check
app.get('/health', async (req, res) => {
  const dbHealth = await db.healthCheck();
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    database: dbHealth
  });
});

// Root endpoint
app.get('/', (req, res) => {
  res.redirect('/index.html');
});

// Reconciliation endpoints
app.get('/reconciliation/status', (req, res) => {
  res.json(reconciliationScheduler.getStatus());
});

app.post('/reconciliation/trigger', async (req, res) => {
  const { hoursBack } = req.body;
  
  try {
    const result = await reconciliationScheduler.triggerIncremental(hoursBack);
    
    res.json({
      message: 'Incremental reconciliation triggered',
      hoursBack,
      result
    });
  } catch (error) {
    res.status(500).json({
      error: 'Reconciliation failed',
      message: error.message
    });
  }
});

// Auto-register webhook with simulator on startup
async function registerWithSimulator() {
  const webhookUrl = `${SERVICE_URL}/webhook`;
  
  console.log(`\n🔗 Registering webhook with simulator...`);
  console.log(`   Simulator: ${SIMULATOR_URL}`);
  console.log(`   Webhook URL: ${webhookUrl}`);
  
  let attempts = 0;
  const maxAttempts = 10;
  const retryDelay = 3000;
  
  while (attempts < maxAttempts) {
    try {
      const response = await axios.post(
        `${SIMULATOR_URL}/webhooks/register`,
        { url: webhookUrl },
        { timeout: 5000 }
      );
      
      if (response.status === 201) {
        console.log(`   ✓ Successfully registered webhook`);
        return true;
      }
    } catch (error) {
      attempts++;
      
      if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') {
        console.log(`   ⏳ Simulator not ready, retrying (${attempts}/${maxAttempts})...`);
      } else if (error.response?.status === 400 && error.response?.data?.message?.includes('already')) {
        console.log(`   ℹ️  Webhook already registered`);
        return true;
      } else {
        console.log(`   ⚠️  Registration failed: ${error.message}`);
      }
      
      if (attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, retryDelay));
      }
    }
  }
  
  console.log(`   ✗ Failed to register after ${maxAttempts} attempts`);
  console.log(`   ℹ️  Service will continue, but you may need to register manually`);
  return false;
}

// Initialize and start server
async function start() {
  try {
    // Initialize database
    console.log('Starting ClickUp Sync Service...\n');
    await db.initializeDatabase();
    
    // Start server
    app.listen(PORT, async () => {
      console.log(`\n✓ ClickUp Sync Service running on port ${PORT}`);
      console.log(`  Health check: http://localhost:${PORT}/health`);
      console.log(`  Webhook endpoint: http://localhost:${PORT}/webhook`);
      console.log(`  Stats: http://localhost:${PORT}/webhook/stats`);
      
      // Auto-register with simulator
      await registerWithSimulator();
      
      console.log(`\n🚀 Service ready to receive webhooks!\n`);
      
      // Start the event processing worker
      await eventWorker.start();
      
      // Start the reconciliation scheduler
      reconciliationScheduler.start();
    });
    
  } catch (error) {
    console.error('Failed to start service:', error);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGTERM', async () => {
  console.log('\nReceived SIGTERM, shutting down gracefully...');
  reconciliationScheduler.stop();
  await eventWorker.stop('SIGTERM');
  await db.pool.end();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('\nReceived SIGINT, shutting down gracefully...');
  reconciliationScheduler.stop();
  await eventWorker.stop('SIGINT');
  await db.pool.end();
  process.exit(0);
});

start();
