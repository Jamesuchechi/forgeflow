import { Router } from 'express';
import { gitlab } from '../../mcp/gitlab-client.js';
import { logger } from '../logger.js';

const router = Router();

/**
 * @openapi
 * /api/tools/gitlab/{toolName}:
 *   post:
 *     summary: Execute a GitLab MCP tool
 *     description: Proxy to the underlying GitLab MCP server.
 *     parameters:
 *       - name: toolName
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Tool execution result
 */
router.post('/:toolName', async (req, res) => {
  const { toolName } = req.params;
  const params = req.body;

  try {
    logger.info(`Agent Tool Call: ${toolName}`, { params });
    const result = await gitlab.callTool(toolName, params);
    res.json(result);
  } catch (err) {
    logger.error(`Tool execution failed: ${toolName}`, { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

export default router;
