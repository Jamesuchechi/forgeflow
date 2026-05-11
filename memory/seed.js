/**
 * ForgeFlow — Seed Script
 * Populates MongoDB with realistic test data for development and demo.
 * Run: node memory/seed.js
 */

import { connectDB, closeDB, getCollection, COLLECTIONS } from './db.js';
import { logger } from '../api/logger.js';

const NOW = new Date();
const hoursAgo = (h) => new Date(NOW - h * 60 * 60 * 1000);
const daysAgo = (d) => new Date(NOW - d * 24 * 60 * 60 * 1000);
const daysFromNow = (d) => new Date(NOW.getTime() + d * 24 * 60 * 60 * 1000);

async function seed() {
  await connectDB();
  logger.info('Seeding ForgeFlow database...');

  // ── repo_snapshots ──────────────────────────────────────────────────────
  const snapshots = await getCollection(COLLECTIONS.REPO_SNAPSHOTS);
  await snapshots.deleteMany({});
  await snapshots.insertMany([
    {
      project_id: '99999999',
      snapshot_at: hoursAgo(24),
      open_mrs: [
        { id: 101, iid: 101, title: 'feat: add OAuth2 login flow', author: 'alice', days_open: 4, reviewer: 'bob', web_url: 'https://gitlab.com/demo/project/-/merge_requests/101' },
        { id: 102, iid: 102, title: 'fix: memory leak in websocket handler', author: 'carol', days_open: 1, reviewer: null, web_url: 'https://gitlab.com/demo/project/-/merge_requests/102' },
        { id: 103, iid: 103, title: 'chore: upgrade all dependencies to latest', author: 'dave', days_open: 8, reviewer: 'alice', web_url: 'https://gitlab.com/demo/project/-/merge_requests/103' },
      ],
      failing_pipelines: [
        { id: 5001, name: 'main pipeline', failing_job: 'unit-tests', run_count: 4 },
      ],
      overdue_issues: [
        { id: 201, iid: 201, title: 'Implement rate limiting on API endpoints', assignee: 'dave', days_overdue: 3 },
      ],
      embedding: Array(768).fill(0).map(() => Math.random() * 2 - 1),
    },
  ]);
  logger.info('✓ repo_snapshots seeded');

  // ── agent_memory ────────────────────────────────────────────────────────
  const memory = await getCollection(COLLECTIONS.AGENT_MEMORY);
  await memory.deleteMany({});
  await memory.insertMany([
    {
      agent_type: 'standup',
      context_summary: 'Standup on Monday: 3 MRs merged, 1 pipeline failing on unit-tests, no blockers',
      action_taken: 'Generated standup brief. Health score: 78. Attention required: true',
      outcome: 'brief_generated',
      timestamp: daysAgo(1),
      embedding: Array(768).fill(0).map(() => Math.random() * 2 - 1),
    },
    {
      agent_type: 'standup',
      context_summary: 'Standup on Friday: sprint wrapping up, 5 MRs merged, all pipelines green',
      action_taken: 'Generated standup brief. Health score: 95. Attention required: false',
      outcome: 'brief_generated',
      timestamp: daysAgo(4),
      embedding: Array(768).fill(0).map(() => Math.random() * 2 - 1),
    },
    {
      agent_type: 'risk',
      context_summary: 'Risk scan: MR !103 open 8 days with no review. Chore upgrade PR stalled.',
      action_taken: 'Queued nudge comment on MR !103, suggested re-assigning reviewer',
      outcome: 'risks_queued',
      timestamp: daysAgo(2),
      embedding: Array(768).fill(0).map(() => Math.random() * 2 - 1),
    },
    {
      agent_type: 'review',
      context_summary: 'Code review for MR !101 "feat: add OAuth2 login flow" by alice. Files: src/auth/oauth.ts, src/middleware/session.ts',
      action_taken: 'Generated MR summary, suggested reviewers: bob, carol',
      outcome: 'review_queued',
      timestamp: daysAgo(4),
      embedding: Array(768).fill(0).map(() => Math.random() * 2 - 1),
    },
    {
      agent_type: 'sprint',
      context_summary: 'Sprint health for v2.4.0: 60% completion, velocity 1.8 issues/day, at risk of missing deadline',
      action_taken: 'Predicted 45% on-time completion. Risk score: 72. Recommended 3 issues for descoping.',
      outcome: 'at_risk',
      timestamp: daysAgo(7),
      embedding: Array(768).fill(0).map(() => Math.random() * 2 - 1),
    },
  ]);
  logger.info('✓ agent_memory seeded');

  // ── sprint_health ───────────────────────────────────────────────────────
  const sprint = await getCollection(COLLECTIONS.SPRINT_HEALTH);
  await sprint.deleteMany({});
  await sprint.insertMany([
    {
      project_id: '99999999',
      milestone_id: 'v2.5.0',
      milestone_title: 'v2.5.0 — Q2 Release',
      recorded_at: hoursAgo(2),
      due_date: daysFromNow(6).toISOString().split('T')[0],
      days_remaining: 6,
      issues_total: 24,
      issues_closed: 14,
      issues_open: 10,
      completion_percentage: 58,
      velocity_avg: 1.4,
      predicted_completion_date: daysFromNow(9).toISOString(),
      will_complete_on_time: false,
      completion_probability: 38,
      risk_score: 74,
      risk_factors: [
        'Current velocity of 1.4 issues/day insufficient to close 10 open issues in 6 days',
        'MR !101 (OAuth feature) has been in review 4 days — blocks 2 dependent issues',
        '2 issues assigned to dave who has been inactive for 5 days',
      ],
      descope_recommendations: [
        { issue_title: 'Add dark mode to settings page', issue_id: '210', reason: 'Low priority UI enhancement, not blocking release', complexity_points: 2 },
        { issue_title: 'Implement advanced search filters', issue_id: '215', reason: 'Nice-to-have, can ship in v2.6.0', complexity_points: 2 },
        { issue_title: 'Add export to CSV feature', issue_id: '218', reason: 'Customer request but not P0, velocity too low to include safely', complexity_points: 2 },
      ],
      summary: 'Sprint v2.5.0 is at risk with 58% completion and 6 days remaining. At current velocity the team will complete roughly 8 of the 10 remaining issues. Recommend descoping 3 non-critical issues to ensure a clean release.',
    },
  ]);
  logger.info('✓ sprint_health seeded');

  // ── team_patterns ───────────────────────────────────────────────────────
  const patterns = await getCollection(COLLECTIONS.TEAM_PATTERNS);
  await patterns.deleteMany({});
  await patterns.insertMany([
    {
      author: 'alice',
      avg_review_time_hrs: 18,
      common_reviewers: ['bob', 'carol'],
      peak_active_hours: [9, 10, 11, 14, 15, 16],
      files_owned: ['src/auth/', 'src/middleware/', 'tests/auth/'],
      last_active: hoursAgo(3),
      embedding: Array(768).fill(0).map(() => Math.random() * 2 - 1),
    },
    {
      author: 'bob',
      avg_review_time_hrs: 12,
      common_reviewers: ['alice', 'dave'],
      peak_active_hours: [8, 9, 10, 11, 13, 14],
      files_owned: ['src/api/', 'src/routes/', 'src/controllers/'],
      last_active: hoursAgo(1),
      embedding: Array(768).fill(0).map(() => Math.random() * 2 - 1),
    },
    {
      author: 'carol',
      avg_review_time_hrs: 24,
      common_reviewers: ['bob', 'alice'],
      peak_active_hours: [10, 11, 12, 15, 16, 17],
      files_owned: ['src/components/', 'src/pages/', 'src/styles/'],
      last_active: hoursAgo(6),
      embedding: Array(768).fill(0).map(() => Math.random() * 2 - 1),
    },
    {
      author: 'dave',
      avg_review_time_hrs: 36,
      common_reviewers: ['alice'],
      peak_active_hours: [11, 12, 13, 16, 17],
      files_owned: ['src/db/', 'src/models/', 'migrations/'],
      last_active: daysAgo(5),
      embedding: Array(768).fill(0).map(() => Math.random() * 2 - 1),
    },
  ]);
  logger.info('✓ team_patterns seeded');

  // ── standup_briefs ──────────────────────────────────────────────────────
  const briefs = await getCollection('standup_briefs');
  await briefs.deleteMany({});
  await briefs.insertOne({
    date: hoursAgo(2).toISOString(),
    generated_at: hoursAgo(2),
    project_ids: ['99999999'],
    merged_yesterday: [
      { title: 'fix: correct pagination offset bug', author: 'bob', mr_url: 'https://gitlab.com/demo/project/-/merge_requests/99' },
      { title: 'docs: update API reference for v2', author: 'carol', mr_url: 'https://gitlab.com/demo/project/-/merge_requests/98' },
    ],
    in_review: [
      { title: 'feat: add OAuth2 login flow', author: 'alice', days_open: 4, reviewer: 'bob' },
      { title: 'fix: memory leak in websocket handler', author: 'carol', days_open: 1, reviewer: null },
      { title: 'chore: upgrade all dependencies to latest', author: 'dave', days_open: 8, reviewer: 'alice' },
    ],
    blocked: [
      { title: 'Implement rate limiting on API endpoints', assignee: 'dave', reason: 'Waiting on auth MR !101 to merge first' },
    ],
    pipeline_failures: [
      { pipeline_name: 'main pipeline', failing_job: 'unit-tests', consecutive_failures: 4 },
    ],
    summary_text: 'Two MRs merged yesterday — solid progress. The unit-test pipeline has been failing for 4 consecutive runs which needs immediate attention. Dave\'s dependency upgrade PR has been open 8 days; it needs a review nudge today.',
    attention_required: true,
    health_score: 72,
  });
  logger.info('✓ standup_briefs seeded');

  // ── pending_actions ─────────────────────────────────────────────────────
  const actions = await getCollection(COLLECTIONS.PENDING_ACTIONS);
  await actions.deleteMany({});
  await actions.insertMany([
    {
      agent_type: 'risk',
      action_type: 'mr_comment',
      target: { type: 'mr', projectId: '99999999', id: '103', url: 'https://gitlab.com/demo/project/-/merge_requests/103', title: 'chore: upgrade all dependencies to latest' },
      payload: { project_id: '99999999', mr_iid: 103, body: '👋 This MR has been open for 8 days without a review. @alice — could you take a look today? Happy to help if you need context on the changes.' },
      proposed_text: 'Post a review nudge on MR !103 (open 8 days)\n\nComment: "👋 This MR has been open for 8 days without a review..."',
      severity: 'medium',
      status: 'pending',
      created_at: hoursAgo(1),
      resolved_at: null,
      resolved_by: null,
    },
    {
      agent_type: 'review',
      action_type: 'mr_comment',
      target: { type: 'mr', projectId: '99999999', id: '102', url: 'https://gitlab.com/demo/project/-/merge_requests/102', title: 'fix: memory leak in websocket handler' },
      payload: { project_id: '99999999', mr_iid: 102, body: '## 🔍 ForgeFlow Review Summary\n\n**What changed:** This MR fixes a memory leak in the WebSocket connection handler by properly cleaning up event listeners on socket close.\n\n**Areas to review carefully:**\n- `src/websocket/handler.ts` — the cleanup logic in `onClose()`\n- Check that all edge cases (timeout, error, graceful close) are covered\n\n**Suggested reviewers:** @bob (owns `src/api/`), @alice (reviewed similar fix in !87)\n\n**Related MRs:** !87 "fix: websocket reconnect loop"' },
      proposed_text: 'Post code review summary on MR !102: "fix: memory leak in websocket handler"\n\nSuggested reviewers: bob, alice',
      severity: 'low',
      status: 'pending',
      created_at: hoursAgo(0.5),
      resolved_at: null,
      resolved_by: null,
    },
  ]);
  logger.info('✓ pending_actions seeded');

  logger.info('');
  logger.info('Database seeded successfully. 🌱');
  logger.info('Demo project ID: 99999999');
  logger.info('Team: alice, bob, carol, dave');
}

seed()
  .then(() => closeDB())
  .catch(err => {
    logger.error('Seed failed', { error: err.message });
    process.exit(1);
  });
