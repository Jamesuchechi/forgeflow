import { Router } from 'express';
import {
  getPendingActions,
  getActionHistory,
  approveAction,
  rejectAction,
  ActionType,
} from '../../orchestrator/human-gate.js';
import { gitlab } from '../../mcp/gitlab-client.js';
import { logger } from '../logger.js';

const router = Router();

// GET /api/actions/pending — all pending actions across all agents
router.get('/pending', async (req, res) => {
  try {
    const { agentType } = req.query;
    const actions = await getPendingActions(agentType || null);
    res.json({ actions, total: actions.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch pending actions' });
  }
});

// GET /api/actions/history — resolved action history
router.get('/history', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const history = await getActionHistory(limit);
    res.json({ history, total: history.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch action history' });
  }
});

// POST /api/actions/approve — approve and execute a pending action
router.post('/approve', async (req, res) => {
  const { actionId, resolvedBy = 'dashboard-user' } = req.body;

  if (!actionId) {
    return res.status(400).json({ error: 'actionId required' });
  }

  try {
    await approveAction(actionId, resolvedBy, async (action) => {
      // Execute the action via GitLab MCP
      const { projectId, mr_iid, issue_iid, body, updates } = action.payload;

      switch (action.action_type) {
        case ActionType.MR_COMMENT:
          await gitlab.postMRComment(projectId, mr_iid, body);
          break;
        case ActionType.ISSUE_COMMENT:
          await gitlab.postIssueComment(projectId, issue_iid, body);
          break;
        case ActionType.ISSUE_UPDATE:
          await gitlab.updateIssue(projectId, issue_iid, updates);
          break;
        default:
          throw new Error(`Unknown action type: ${action.action_type}`);
      }
    });

    logger.info('Action approved and executed', { actionId, by: resolvedBy });
    res.json({ status: 'executed', actionId });
  } catch (err) {
    logger.error('Action approval failed', { actionId, error: err.message });
    res.status(500).json({ error: 'Failed to approve action', details: err.message });
  }
});

// POST /api/actions/reject — reject a pending action
router.post('/reject', async (req, res) => {
  const { actionId, resolvedBy = 'dashboard-user' } = req.body;

  if (!actionId) {
    return res.status(400).json({ error: 'actionId required' });
  }

  try {
    await rejectAction(actionId, resolvedBy);
    res.json({ status: 'rejected', actionId });
  } catch (err) {
    logger.error('Action rejection failed', { actionId, error: err.message });
    res.status(500).json({ error: 'Failed to reject action', details: err.message });
  }
});

export default router;
