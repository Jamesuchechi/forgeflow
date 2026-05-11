/**
 * ForgeFlow — MongoDB Schema Initialisation
 * Run with: node memory/schema.js --init
 *
 * Creates all collections, standard indexes, and Atlas Vector Search indexes.
 * Safe to re-run — uses createIndex which is idempotent.
 */

import { connectDB, closeDB, COLLECTIONS } from './db.js';
import { logger } from '../api/logger.js';

const VECTOR_DIMENSIONS = 768;

async function initSchema() {
  const db = await connectDB();
  logger.info('Initialising ForgeFlow schema...');

  // ── repo_snapshots ──────────────────────────────────────────────────────
  const snapshots = db.collection(COLLECTIONS.REPO_SNAPSHOTS);
  await snapshots.createIndex({ project_id: 1, snapshot_at: -1 });
  await snapshots.createIndex({ snapshot_at: -1 });
  logger.info('✓ repo_snapshots indexes created');

  // ── agent_memory ────────────────────────────────────────────────────────
  const memory = db.collection(COLLECTIONS.AGENT_MEMORY);
  await memory.createIndex({ agent_type: 1, timestamp: -1 });
  await memory.createIndex({ timestamp: -1 });
  logger.info('✓ agent_memory indexes created');

  // ── sprint_health ───────────────────────────────────────────────────────
  const sprint = db.collection(COLLECTIONS.SPRINT_HEALTH);
  await sprint.createIndex({ milestone_id: 1, recorded_at: -1 });
  await sprint.createIndex({ recorded_at: -1 });
  logger.info('✓ sprint_health indexes created');

  // ── team_patterns ───────────────────────────────────────────────────────
  const patterns = db.collection(COLLECTIONS.TEAM_PATTERNS);
  await patterns.createIndex({ author: 1 }, { unique: true });
  logger.info('✓ team_patterns indexes created');

  // ── pending_actions ─────────────────────────────────────────────────────
  const actions = db.collection(COLLECTIONS.PENDING_ACTIONS);
  await actions.createIndex({ status: 1, created_at: -1 });
  await actions.createIndex({ agent_type: 1, status: 1 });
  logger.info('✓ pending_actions indexes created');

  logger.info('');
  logger.info('Schema initialisation complete.');
  logger.info('');
  logger.info('IMPORTANT: Atlas Vector Search indexes must be created manually.');
  logger.info('Go to Atlas UI → Atlas Search → Create Search Index → Atlas Vector Search');
  logger.info('');
  logger.info('Create a vector index on each of these collections with this config:');
  logger.info(JSON.stringify({
    fields: [{
      type: 'vector',
      path: 'embedding',
      numDimensions: VECTOR_DIMENSIONS,
      similarity: 'cosine',
    }]
  }, null, 2));
  logger.info('');
  logger.info('Collections needing vector indexes:');
  logger.info('  - repo_snapshots');
  logger.info('  - agent_memory');
  logger.info('  - team_patterns');
}

// ── Document shape validators (for reference) ──────────────────────────────

export const Shapes = {
  repoSnapshot: {
    project_id: 'String',
    snapshot_at: 'Date',
    open_mrs: '[{ id, title, author, days_open, reviewer }]',
    failing_pipelines: '[{ id, name, failing_job, run_count }]',
    overdue_issues: '[{ id, title, assignee, days_overdue }]',
    embedding: `Number[${VECTOR_DIMENSIONS}]`,
  },

  agentMemory: {
    agent_type: "'standup' | 'risk' | 'sprint' | 'review'",
    context_summary: 'String',
    action_taken: 'String',
    outcome: 'String',
    timestamp: 'Date',
    embedding: `Number[${VECTOR_DIMENSIONS}]`,
  },

  sprintHealth: {
    milestone_id: 'String',
    recorded_at: 'Date',
    issues_total: 'Number',
    issues_closed: 'Number',
    velocity_avg: 'Number',
    predicted_completion: 'Date',
    risk_score: 'Number (0-100)',
  },

  teamPattern: {
    author: 'String (GitLab username)',
    avg_review_time_hrs: 'Number',
    common_reviewers: 'String[]',
    peak_active_hours: 'Number[] (UTC 0-23)',
    files_owned: 'String[] (file paths)',
    embedding: `Number[${VECTOR_DIMENSIONS}]`,
  },

  pendingAction: {
    agent_type: "'standup' | 'risk' | 'sprint' | 'review'",
    action_type: "'comment' | 'assign' | 'label' | 'close'",
    target: '{ type, id, url }',
    payload: 'Object (action-specific)',
    proposed_text: 'String',
    status: "'pending' | 'approved' | 'rejected'",
    created_at: 'Date',
    resolved_at: 'Date | null',
    resolved_by: 'String | null',
  },
};

// Run if called directly
if (process.argv.includes('--init')) {
  initSchema()
    .then(() => closeDB())
    .catch(err => {
      logger.error('Schema init failed', { error: err.message });
      process.exit(1);
    });
}

export { initSchema };
