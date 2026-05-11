/**
 * ForgeFlow — Webhook Routes
 * Receives GitLab webhook events and routes them to agents
 */

import { Router } from 'express';
import crypto from 'crypto';
import { config } from '../../config.js';
import { routeEvent } from '../../orchestrator/router.js';
import { logger } from '../logger.js';

const router = Router();

// Validate GitLab webhook HMAC signature
function validateSignature(req) {
  const token = req.headers['x-gitlab-token'];
  if (!token) return false;
  return crypto.timingSafeEqual(
    Buffer.from(token),
    Buffer.from(config.gitlab.webhookSecret)
  );
}

// Map GitLab event headers + object_kind to our internal event types
function resolveEventType(headers, body) {
  const eventHeader = headers['x-gitlab-event'];
  const kind = body?.object_attributes?.action || body?.object_kind;

  const map = {
    'Merge Request Hook:open':    'merge_request:open',
    'Merge Request Hook:reopen':  'merge_request:reopen',
    'Merge Request Hook:update':  'merge_request:update',
    'Merge Request Hook:merge':   'merge_request:merge',
    'Pipeline Hook:failed':       'pipeline:failed',
    'Pipeline Hook:success':      'pipeline:success',
    'Issue Hook:update':          'issue:update',
    'Issue Hook:close':           'issue:close',
  };

  return map[`${eventHeader}:${kind}`] || null;
}

router.post('/gitlab', async (req, res) => {
  // Validate signature
  if (!validateSignature(req)) {
    logger.warn('Webhook rejected: invalid token', { ip: req.ip });
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const eventType = resolveEventType(req.headers, req.body);

  if (!eventType) {
    logger.debug('Webhook ignored: unhandled event', {
      event: req.headers['x-gitlab-event'],
      action: req.body?.object_attributes?.action,
    });
    return res.status(200).json({ status: 'ignored' });
  }

  // Acknowledge immediately — agent runs async
  res.status(202).json({ status: 'accepted', event: eventType });

  // Run agent async (don't await — respond fast to GitLab)
  setImmediate(async () => {
    try {
      await routeEvent(eventType, req.body);
    } catch (err) {
      logger.error('Webhook agent failed', { eventType, error: err.message });
    }
  });
});

export default router;
