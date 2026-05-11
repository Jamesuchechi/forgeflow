/**
 * ForgeFlow — Sprint Health Agent
 *
 * Trigger: Weekly cron (Friday 17:00) or on-demand
 * Output: Sprint prediction + descope recommendations saved to DB
 */

import { gitlab } from '../mcp/gitlab-client.js';
import { AgentRunner } from './runner.js';
import { saveWithEmbedding } from '../memory/vectors.js';
import { getCollection, COLLECTIONS } from '../memory/db.js';
import { config } from '../config.js';
import { logger } from '../api/logger.js';

const runner = new AgentRunner('sprint');

const SYSTEM_PROMPT = `You are ForgeFlow's sprint health agent. Your job is to assess the health of an engineering sprint and make honest, data-driven predictions.

You will receive:
- The active milestone (sprint) details: title, due date, total issues
- Open issues in the sprint with their labels and complexity
- Closed issues in the sprint
- Team velocity: average issues closed per day over the past ${config.agents.sprint.velocityWindowDays} days

Complexity weights:
- bug: 1 point
- feature: 2 points
- epic: 3 points
- default (no label): 1 point

Your predictions must be realistic. Do not be optimistic. If the sprint is at risk, say so clearly.
Recommend specific issues to descope (by title) if the sprint cannot be completed — prioritise descoping epics and features over bugs.`;

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    milestone_title: { type: 'string' },
    due_date: { type: 'string' },
    days_remaining: { type: 'number' },
    issues_total: { type: 'number' },
    issues_closed: { type: 'number' },
    issues_open: { type: 'number' },
    completion_percentage: { type: 'number' },
    velocity_avg: { type: 'number', description: 'Issues closed per day (rolling average)' },
    predicted_completion_date: { type: 'string' },
    will_complete_on_time: { type: 'boolean' },
    completion_probability: { type: 'number', description: '0-100 probability of on-time completion' },
    risk_score: { type: 'number', description: '0-100 sprint risk score' },
    risk_factors: { type: 'array', items: { type: 'string' } },
    descope_recommendations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          issue_title: { type: 'string' },
          issue_id: { type: 'string' },
          reason: { type: 'string' },
          complexity_points: { type: 'number' },
        },
        required: ['issue_title', 'issue_id', 'reason'],
      }
    },
    summary: { type: 'string', description: '2-3 sentence sprint health summary' },
  },
  required: [
    'milestone_title', 'due_date', 'days_remaining', 'issues_total',
    'issues_closed', 'issues_open', 'completion_percentage', 'velocity_avg',
    'predicted_completion_date', 'will_complete_on_time', 'completion_probability',
    'risk_score', 'risk_factors', 'descope_recommendations', 'summary'
  ],
};

function calculateVelocity(closedIssues, windowDays) {
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
  const recent = closedIssues.filter(i => new Date(i.closed_at) >= since);
  return recent.length / windowDays;
}

function getComplexityWeight(labels = []) {
  if (labels.includes('epic')) return 3;
  if (labels.includes('feature')) return 2;
  if (labels.includes('bug')) return 1;
  return 1;
}

export async function runSprintHealthAgent(projectId, milestoneId = null) {
  logger.info('Sprint health agent starting', { projectId, milestoneId });

  // Step 1: Find active milestone if not provided
  let milestone;
  if (milestoneId) {
    milestone = await gitlab.getMilestone(projectId, milestoneId);
  } else {
    const allIssues = await gitlab.listIssues(projectId, { state: 'opened' });
    const withMilestone = (allIssues || []).find(i => i.milestone);
    if (!withMilestone?.milestone) {
      logger.warn('No active milestone found', { projectId });
      return null;
    }
    milestone = withMilestone.milestone;
    milestoneId = milestone.id;
  }

  // Step 2: Fetch sprint issues
  const [openIssues, closedIssues] = await Promise.all([
    gitlab.listIssues(projectId, { milestoneId, state: 'opened' }),
    gitlab.listIssues(projectId, { milestoneId, state: 'closed' }),
  ]);

  const open = openIssues || [];
  const closed = closedIssues || [];

  // Step 3: Calculate velocity
  const velocityAvg = calculateVelocity(closed, config.agents.sprint.velocityWindowDays);
  const daysRemaining = Math.max(0, Math.ceil(
    (new Date(milestone.due_date) - new Date()) / (1000 * 60 * 60 * 24)
  ));

  // Step 4: Enrich issues with complexity
  const enrichedOpen = open.map(issue => ({
    id: issue.iid,
    title: issue.title,
    labels: issue.labels || [],
    assignee: issue.assignee?.username,
    due_date: issue.due_date,
    complexity_points: getComplexityWeight(issue.labels || []),
  }));

  // Step 5: Build context
  const context = `Project: ${projectId}
Milestone: ${milestone.title}
Due date: ${milestone.due_date}
Days remaining: ${daysRemaining}

Open issues: ${open.length}
Closed issues: ${closed.length}
Velocity (avg issues/day over last ${config.agents.sprint.velocityWindowDays} days): ${velocityAvg.toFixed(2)}

Open issues detail:
${JSON.stringify(enrichedOpen, null, 2)}

At current velocity of ${velocityAvg.toFixed(2)} issues/day:
- ${daysRemaining} days remaining
- Can close approximately ${(velocityAvg * daysRemaining).toFixed(1)} more issues
- Currently ${open.length} issues open`;

  // Step 6: Run Gemini agent
  const result = await runner.runWithReasoning({
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: `Analyse this sprint and generate a health report:\n\n${context}`,
    outputSchema: OUTPUT_SCHEMA,
  });

  result.recorded_at = new Date();
  result.project_id = projectId;
  result.milestone_id = String(milestoneId);

  // Step 7: Save to sprint_health collection
  const collection = await getCollection(COLLECTIONS.SPRINT_HEALTH);
  await collection.insertOne(result);

  // Step 8: Save to agent memory
  const memorySummary = `Sprint health for ${milestone.title}: ${result.summary}`;
  await saveWithEmbedding(
    COLLECTIONS.AGENT_MEMORY,
    {
      agent_type: 'sprint',
      context_summary: memorySummary,
      action_taken: `Predicted ${result.completion_probability}% on-time completion. Risk score: ${result.risk_score}`,
      outcome: result.will_complete_on_time ? 'on_track' : 'at_risk',
      timestamp: new Date(),
    },
    memorySummary
  );

  logger.info('Sprint health agent complete', {
    milestone: milestone.title,
    completionProbability: result.completion_probability,
    riskScore: result.risk_score,
    willCompleteOnTime: result.will_complete_on_time,
  });

  return result;
}
