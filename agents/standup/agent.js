/**
 * ForgeFlow — Standup Agent
 *
 * Trigger: Daily cron (weekdays 08:00) or on-demand
 * Output: Structured standup brief saved to DB and pushed to dashboard
 */

import { gitlab } from '../mcp/gitlab-client.js';
import { AgentRunner } from './runner.js';
import { searchAgentMemory, saveWithEmbedding } from '../memory/vectors.js';
import { getCollection, COLLECTIONS } from '../memory/db.js';
import { config } from '../config.js';
import { logger } from '../api/logger.js';

const runner = new AgentRunner('standup');

const SYSTEM_PROMPT = `You are ForgeFlow's standup agent. Your job is to generate a concise, useful daily engineering standup brief for a software development team.

You will receive:
- A list of merge requests updated in the last 24 hours (opened, merged, under review)
- A list of blocked or overdue issues
- A list of failed CI/CD pipelines
- Relevant past standup context from memory

Your output must be accurate, factual, and based only on the data provided. Do not invent or assume anything not in the data.

Tone: direct, informative, like a senior engineer giving a standup — not a chatbot.

Focus on what needs attention today. If everything looks healthy, say so briefly.`;

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    date: { type: 'string', description: 'ISO date string' },
    merged_yesterday: {
      type: 'array',
      items: { type: 'object', properties: { title: { type: 'string' }, author: { type: 'string' }, mr_url: { type: 'string' } }, required: ['title', 'author'] }
    },
    in_review: {
      type: 'array',
      items: { type: 'object', properties: { title: { type: 'string' }, author: { type: 'string' }, days_open: { type: 'number' }, reviewer: { type: 'string' } }, required: ['title', 'author', 'days_open'] }
    },
    blocked: {
      type: 'array',
      items: { type: 'object', properties: { title: { type: 'string' }, assignee: { type: 'string' }, reason: { type: 'string' } }, required: ['title', 'assignee', 'reason'] }
    },
    pipeline_failures: {
      type: 'array',
      items: { type: 'object', properties: { pipeline_name: { type: 'string' }, failing_job: { type: 'string' }, consecutive_failures: { type: 'number' } }, required: ['pipeline_name', 'failing_job'] }
    },
    summary_text: { type: 'string', description: '2-3 sentence natural language standup summary' },
    attention_required: { type: 'boolean', description: 'True if any blockers or failures need immediate action' },
    health_score: { type: 'number', description: 'Overall team health 0-100 based on this standup data' },
  },
  required: ['date', 'merged_yesterday', 'in_review', 'blocked', 'pipeline_failures', 'summary_text', 'attention_required', 'health_score'],
};

export async function runStandupAgent(projectIds = config.gitlab.projectIds) {
  logger.info('Standup agent starting', { projectIds });

  const since = new Date(Date.now() - config.agents.standup.lookbackHours * 60 * 60 * 1000).toISOString();
  const allData = { mrs: [], issues: [], pipelines: [] };

  // Step 1: Fetch data from all monitored projects via GitLab MCP
  for (const projectId of projectIds) {
    try {
      const [mrs, issues, pipelines] = await Promise.all([
        gitlab.listMergeRequests(projectId, { updatedAfter: since }),
        gitlab.listIssues(projectId, { labels: ['blocked'] }),
        gitlab.listPipelines(projectId, { status: 'failed', updatedAfter: since }),
      ]);

      allData.mrs.push(...(mrs || []).map(mr => ({ ...mr, project_id: projectId })));
      allData.issues.push(...(issues || []).map(i => ({ ...i, project_id: projectId })));
      allData.pipelines.push(...(pipelines || []).map(p => ({ ...p, project_id: projectId })));
    } catch (err) {
      logger.error(`Failed to fetch data for project ${projectId}`, { error: err.message });
    }
  }

  // Also grab overdue issues
  for (const projectId of projectIds) {
    try {
      const overdueIssues = await gitlab.listIssues(projectId);
      const overdue = (overdueIssues || []).filter(issue => {
        if (!issue.due_date) return false;
        return new Date(issue.due_date) < new Date();
      });
      allData.issues.push(...overdue.map(i => ({ ...i, project_id: projectId, overdue: true })));
    } catch (err) {
      logger.warn(`Could not check overdue issues for project ${projectId}`);
    }
  }

  logger.info('Data fetched', {
    mrs: allData.mrs.length,
    issues: allData.issues.length,
    pipelines: allData.pipelines.length,
  });

  // Step 2: Query memory for similar past standups
  const memoryContext = await searchAgentMemory(
    'daily standup summary engineering team',
    'standup',
    3
  );

  // Step 3: Build context string for Gemini
  const contextSummary = `Today is ${new Date().toDateString()}.

## Merge Requests (last ${config.agents.standup.lookbackHours}h)
${JSON.stringify(allData.mrs.slice(0, 30), null, 2)}

## Blocked / Overdue Issues
${JSON.stringify(allData.issues.slice(0, 20), null, 2)}

## Failed Pipelines
${JSON.stringify(allData.pipelines.slice(0, 10), null, 2)}

## Past standup memory (similar days)
${memoryContext.map(m => `- ${m.context_summary} → ${m.action_taken}`).join('\n') || 'No relevant past standups found.'}`;

  // Step 4: Run Gemini agent
  const brief = await runner.run({
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: `Generate the standup brief for today based on this data:\n\n${contextSummary}`,
    outputSchema: OUTPUT_SCHEMA,
  });

  brief.date = new Date().toISOString();
  brief.generated_at = new Date();
  brief.project_ids = projectIds;

  // Step 5: Save brief to DB
  const collection = await getCollection('standup_briefs');
  await collection.insertOne(brief);

  // Step 6: Save to agent memory with embedding
  const memorySummary = `Standup on ${new Date().toDateString()}: ${brief.summary_text}`;
  await saveWithEmbedding(
    COLLECTIONS.AGENT_MEMORY,
    {
      agent_type: 'standup',
      context_summary: memorySummary,
      action_taken: `Generated standup brief. Health score: ${brief.health_score}. Attention required: ${brief.attention_required}`,
      outcome: 'brief_generated',
      timestamp: new Date(),
    },
    memorySummary
  );

  logger.info('Standup agent complete', {
    healthScore: brief.health_score,
    attentionRequired: brief.attention_required,
    mergedCount: brief.merged_yesterday.length,
    blockedCount: brief.blocked.length,
  });

  return brief;
}
