import { Router } from 'express';
import { searchAgentMemory, searchRepoSnapshots, searchTeamPatterns } from '../../memory/vectors.js';
import { logger } from '../logger.js';

const router = Router();

// GET /api/memory/search?q=...&collection=agent_memory&limit=5
router.get('/search', async (req, res) => {
  const { q, collection = 'agent_memory', limit = 5 } = req.query;

  if (!q || q.trim().length < 3) {
    return res.status(400).json({ error: 'Query must be at least 3 characters' });
  }

  try {
    let results;
    switch (collection) {
      case 'agent_memory':
        results = await searchAgentMemory(q, null, parseInt(limit));
        break;
      case 'repo_snapshots':
        results = await searchRepoSnapshots(q, null, parseInt(limit));
        break;
      case 'team_patterns':
        results = await searchTeamPatterns(q, parseInt(limit));
        break;
      default:
        return res.status(400).json({ error: `Unknown collection: ${collection}` });
    }

    // Strip embedding vectors from response (large, not useful to client)
    const cleaned = results.map(({ embedding, ...rest }) => ({ ...rest }));
    res.json({ results: cleaned, total: cleaned.length, query: q });
  } catch (err) {
    logger.error('Memory search failed', { query: q, error: err.message });
    res.status(500).json({ error: 'Memory search failed', details: err.message });
  }
});

export default router;
