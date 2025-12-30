import express from 'express';
import crypto from 'crypto';
import { db } from '../db/index.js';

const router = express.Router();

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'default-webhook-secret';

// Verify webhook signature
function verifySignature(payload, signature) {
  const hmac = crypto.createHmac('sha256', WEBHOOK_SECRET);
  hmac.update(payload);
  const expectedSignature = hmac.digest('hex');
  
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature)
  );
}

// POST /webhook - Receive webhook events from ClickUp simulator
router.post('/', async (req, res) => {
  const signature = req.headers['x-clickup-signature'];
  const eventId = req.headers['x-clickup-event-id'];
  const eventType = req.headers['x-clickup-event-type'];
  
  // Validate required headers
  if (!signature || !eventId || !eventType) {
    console.log('❌ Missing required headers');
    return res.status(400).json({
      error: 'Missing required headers',
      required: ['x-clickup-signature', 'x-clickup-event-id', 'x-clickup-event-type']
    });
  }

  // Get raw body for signature verification
  const rawBody = JSON.stringify(req.body);
  
  // Verify signature
  try {
    if (!verifySignature(rawBody, signature)) {
      console.log(`❌ Invalid signature for event ${eventId}`);
      return res.status(401).json({
        error: 'Invalid signature',
        event_id: eventId
      });
    }
  } catch (error) {
    console.log(`❌ Signature verification error: ${error.message}`);
    return res.status(401).json({
      error: 'Signature verification failed',
      event_id: eventId
    });
  }

  // Parse event data
  const event = req.body;
  
  console.log(`\n📥 Received webhook: ${eventType} (${eventId})`);
  console.log(`   Task: ${event.task_id}`);
  console.log(`   Workspace: ${event.workspace_id}`);
  console.log(`   Occurred at: ${event.occurred_at}`);
  console.log(`   Delivery attempt: ${event.delivery_attempt || 1}`);

  try {
    // Store event in database as raw, immutable record
    await db.storeWebhookEvent({
      event_id: event.event_id,
      event_type: event.event_type,
      workspace_id: event.workspace_id,
      task_id: event.task_id,
      occurred_at: event.occurred_at,
      delivery_attempt: event.delivery_attempt || 1,
      actor: event.actor,
      changes: event.changes,
      raw_payload: event,
      signature: signature,
      received_at: new Date().toISOString()
    });

    console.log(`   ✓ Stored in database`);

    res.status(200).json({
      success: true,
      event_id: eventId,
      message: 'Webhook received and stored'
    });

  } catch (error) {
    console.error(`   ✗ Database error: ${error.message}`);
    
    // Return 500 but log the event for retry
    res.status(500).json({
      error: 'Failed to store webhook event',
      event_id: eventId,
      message: error.message
    });
  }
});

export { router as webhookRouter };
