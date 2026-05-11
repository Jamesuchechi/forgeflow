/**
 * ForgeFlow — API Server
 * Entry point: node api/server.js
 */

import express from 'express';
import rateLimit from 'express-rate-limit';
import cron from 'node-cron';
import { config } from '../config.js';
import { connectDB } from '../memory/db.js';
import { logger } from './logger.js';

// Route handlers
import webhookRoutes from './routes/webhooks.js';
import standupRoutes from './routes/standup.js';
import riskRoutes from './routes/risks.js';
import sprintRoutes from './routes/sprint.js';
import actionsRoutes from './routes/actions.js';
import memoryRoutes from './routes/memory.js';
import toolsRoutes from './routes/tools.js';

const app = express();

// ── Middleware ────────────────────────────────────────────────────────────────

app.use(express.json({ limit: '1mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', limiter);

// Request logger
app.use((req, _res, next) => {
  logger.debug(`${req.method} ${req.path}`);
  next();
});

// CORS (allow dashboard origin in dev)
app.use((req, res, next) => {
  if (config.app.env === 'development') {
    res.setHeader('Access-Control-Allow-Origin', 'http://localhost:3001');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-API-Key');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

// ── Routes ────────────────────────────────────────────────────────────────────

app.use('/api/webhooks', webhookRoutes);
app.use('/api/standup', standupRoutes);
app.use('/api/risks', riskRoutes);
app.use('/api/sprint', sprintRoutes);
app.use('/api/actions', actionsRoutes);
app.use('/api/memory', memoryRoutes);
app.use('/api/tools', toolsRoutes);

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', version: '1.0.0', dryRun: config.app.dryRun });
});

// 404
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, _req, res, _next) => {
  logger.error('Unhandled error', { error: err.message, stack: err.stack });
  res.status(500).json({ error: 'Internal server error' });
});

// ── Scheduled Jobs ────────────────────────────────────────────────────────────

async function setupCronJobs() {
  const { runStandupAgent } = await import('../agents/standup/agent.js');
  const { runSprintHealthAgent } = await import('../agents/sprint-health/agent.js');

  // Daily standup
  cron.schedule(config.agents.standup.cron, async () => {
    logger.info('Cron: running standup agent');
    try {
      await runStandupAgent();
    } catch (err) {
      logger.error('Standup cron failed', { error: err.message });
    }
  });

  // Weekly sprint health
  cron.schedule(config.agents.sprint.cron, async () => {
    logger.info('Cron: running sprint health agent');
    for (const projectId of config.gitlab.projectIds) {
      try {
        await runSprintHealthAgent(projectId);
      } catch (err) {
        logger.error('Sprint health cron failed', { projectId, error: err.message });
      }
    }
  });

  logger.info('Cron jobs scheduled', {
    standup: config.agents.standup.cron,
    sprint: config.agents.sprint.cron,
  });
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────

async function start() {
  try {
    await connectDB();
    await setupCronJobs();

    app.listen(config.app.port, () => {
      logger.info(`ForgeFlow API running on port ${config.app.port}`, {
        env: config.app.env,
        dryRun: config.app.dryRun,
        projects: config.gitlab.projectIds,
      });
    });
  } catch (err) {
    logger.error('Failed to start server', { error: err.message });
    process.exit(1);
  }
}

start();
