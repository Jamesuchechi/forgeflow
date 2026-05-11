import { Router } from 'express';
import { getPendingActions } from '../../orchestrator/human-gate.js';
import { runRiskDetectorAgent } from '../../agents/risk-detector/agent.js';
import { config } from '../../config.js';
import { logger } from '../logger.js';

const router = Router();

// GET /api/risks — all current pending risk actions
router.get('/', async (req, res) => {
  try {
    const risks = await getPendingActions('risk');
    res.json({ risks, total: risks.length });
  } catch (err) {
    logger.error('GET /risks failed', { error: err.message });
    res.status(500).json({ error: 'Failed to fetch risks' });
  }
});

// POST /api/risks/scan — trigger a full risk scan on demand
router.post('/scan', async (req, res) => {
  const { projectId } = req.body;
  const targetProject = projectId || config.gitlab.projectIds[0];

  if (!targetProject) {
    return res.status(400).json({ error: 'projectId required' });
  }

  try {
    logger.info('Manual risk scan trigger', { projectId: targetProject });
    const result = await runRiskDetectorAgent(targetProject);
    res.json(result);
  } catch (err) {
    logger.error('POST /risks/scan failed', { error: err.message });
    res.status(500).json({ error: 'Risk scan failed', details: err.message });
  }
});

export default router;
