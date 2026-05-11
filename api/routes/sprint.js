import { Router } from 'express';
import { getCollection, COLLECTIONS } from '../../memory/db.js';
import { runSprintHealthAgent } from '../../agents/sprint-health/agent.js';
import { config } from '../../config.js';
import { logger } from '../logger.js';

const router = Router();

// GET /api/sprint — latest sprint health for all monitored projects
router.get('/', async (req, res) => {
  try {
    const collection = await getCollection(COLLECTIONS.SPRINT_HEALTH);
    const results = [];

    for (const projectId of config.gitlab.projectIds) {
      const latest = await collection.findOne(
        { project_id: projectId },
        { sort: { recorded_at: -1 } }
      );
      if (latest) results.push(latest);
    }

    res.json({ sprints: results });
  } catch (err) {
    logger.error('GET /sprint failed', { error: err.message });
    res.status(500).json({ error: 'Failed to fetch sprint health' });
  }
});

// GET /api/sprint/:projectId — sprint history for one project
router.get('/:projectId', async (req, res) => {
  try {
    const collection = await getCollection(COLLECTIONS.SPRINT_HEALTH);
    const history = await collection
      .find({ project_id: req.params.projectId })
      .sort({ recorded_at: -1 })
      .limit(10)
      .toArray();
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch sprint history' });
  }
});

// POST /api/sprint/run — trigger sprint health agent on demand
router.post('/run', async (req, res) => {
  const { projectId, milestoneId } = req.body;
  const targetProject = projectId || config.gitlab.projectIds[0];

  if (!targetProject) {
    return res.status(400).json({ error: 'projectId required' });
  }

  try {
    const result = await runSprintHealthAgent(targetProject, milestoneId);
    res.json(result);
  } catch (err) {
    logger.error('POST /sprint/run failed', { error: err.message });
    res.status(500).json({ error: 'Sprint agent failed', details: err.message });
  }
});

export default router;
