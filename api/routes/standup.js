import { Router } from 'express';
import { getCollection } from '../../memory/db.js';
import { runStandupAgent } from '../../agents/standup/agent.js';
import { logger } from '../logger.js';

const router = Router();

// GET /api/standup/latest — most recent standup brief
router.get('/latest', async (req, res) => {
  try {
    const collection = await getCollection('standup_briefs');
    const brief = await collection.findOne({}, { sort: { generated_at: -1 } });
    if (!brief) return res.status(404).json({ error: 'No standup brief found' });
    res.json(brief);
  } catch (err) {
    logger.error('GET /standup/latest failed', { error: err.message });
    res.status(500).json({ error: 'Failed to fetch standup' });
  }
});

// GET /api/standup/history — last 14 briefs
router.get('/history', async (req, res) => {
  try {
    const collection = await getCollection('standup_briefs');
    const briefs = await collection
      .find({})
      .sort({ generated_at: -1 })
      .limit(14)
      .toArray();
    res.json(briefs);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch standup history' });
  }
});

// POST /api/standup/run — trigger standup agent on demand
router.post('/run', async (req, res) => {
  try {
    logger.info('Manual standup trigger via API');
    const brief = await runStandupAgent();
    res.json(brief);
  } catch (err) {
    logger.error('POST /standup/run failed', { error: err.message });
    res.status(500).json({ error: 'Standup agent failed', details: err.message });
  }
});

export default router;
