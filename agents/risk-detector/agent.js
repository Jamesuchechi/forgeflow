/**
 * ForgeFlow — Risk Detector Agent
 *
 * Trigger: GitLab webhook on MR/issue/pipeline events, or on-demand
 * Output: Risk findings queued as pending actions for human review
 */

import { gitlab } from '../mcp/gitlab-client.js';
import { AgentRunner } from './runner.js';
import { searchAgentMemory, saveWithEmbedding } from '../memory/vectors.js';
import { queueAction, ActionType } from '../orchestrator/human-gate.js';
import { COLLECTIONS } from '../memory/db.js';
import { config } from '../config.js';
import { logger } from '../api/logger.js';

const runner = new AgentRunner('risk');

const SYSTEM_PROMPT = `You are ForgeFlow's risk detection agent. Your job is to identify real engineering risks and propose clear, specific actions to address them.

You will receive live data about merge requests, pipelines, and issues from a GitLab project.

Risk signals to detect:
1. STALE MR: MR open more than ${config.agents.risk.staleMrHours} hours with no review activity
2. BROKEN PIPELINE: Same pipeline job failing ${config.agents.risk.pipelineFailureThreshold}+ consecutive times
3. INACTIVE ASSIGNEE: Issue assigned to someone with no GitLab activity in ${config.agents.risk.inactiveAssigneeDays}+ days
4. LARGE DIFF: MR with more than ${config.agents.risk.largeDiffLines} changed lines and only one reviewer

For each risk found, propose a specific, concise action. Actions should be helpful, not nagging.
Only flag genuine risks — false positives erode trust.`;

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    risks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          risk_type: { type: 'string', enum: ['stale_mr', 'broken_pipeline', 'inactive_assignee', 'large_diff'] },
          severity: { type: 'string', enum: ['low', 'medium', 'high'] },
          title: { type: 'string' },
          description: { type: 'string' },
          target_type: { type: 'string', enum: ['mr', 'issue', 'pipeline'] },
          target_id: { type: 'string' },
          target_url: { type: 'string' },
          proposed_action: { type: 'string', description: 'What action should be taken' },
          proposed_comment: { type: 'string', description: 'Exact comment text to post if action is a comment' },
        },
        required: ['risk_type', 'severity', 'title', 'description', 'target_type', 'target_id', 'proposed_action'],
      }
    },
    scan_summary: { type: 'string' },
    total_risks: { type: 'number' },
  },
  required: ['risks', 'scan_summary', 'total_risks'],
};

export async function runRiskDetectorAgent(projectId, triggerEvent = null) {
  logger.info('Risk detector agent starting', { projectId, triggerEvent: triggerEvent?.type });

  // Step 1: Fetch current project state
  const [openMRs, openIssues, recentPipelines] = await Promise.all([
    gitlab.listMergeRequests(projectId, { state: 'opened' }),
    gitlab.listIssues(projectId, { state: 'opened' }),
    gitlab.listPipelines(projectId, { status: 'failed' }),
  ]);

  // Enrich MRs with age
  const enrichedMRs = (openMRs || []).map(mr => ({
    ...mr,
    hours_open: gitlab.hoursSince(mr.created_at),
    days_open: gitlab.daysSince(mr.created_at),
    hours_since_last_activity: gitlab.hoursSince(mr.updated_at),
  }));

  // Enrich issues with overdue flag
  const enrichedIssues = (openIssues || []).map(issue => ({
    ...issue,
    days_since_activity: gitlab.daysSince(issue.updated_at),
    is_overdue: issue.due_date ? new Date(issue.due_date) < new Date() : false,
  }));

  // Step 2: Check past risk patterns from memory
  const pastRisks = await searchAgentMemory('risk detection stale MR pipeline failure', 'risk', 3);

  // Step 3: Build context
  const context = `Project ID: ${projectId}
Current time: ${new Date().toISOString()}
Risk thresholds:
  - Stale MR: >${config.agents.risk.staleMrHours} hours open without review
  - Broken pipeline: ${config.agents.risk.pipelineFailureThreshold}+ consecutive failures
  - Inactive assignee: ${config.agents.risk.inactiveAssigneeDays}+ days no activity
  - Large diff: >${config.agents.risk.largeDiffLines} lines changed

## Open Merge Requests (${enrichedMRs.length})
${JSON.stringify(enrichedMRs.slice(0, 20), null, 2)}

## Open Issues (${enrichedIssues.length})
${JSON.stringify(enrichedIssues.slice(0, 20), null, 2)}

## Recent Pipeline Failures (${(recentPipelines || []).length})
${JSON.stringify((recentPipelines || []).slice(0, 10), null, 2)}

## Past risk patterns from memory
${pastRisks.map(r => `- ${r.context_summary} → ${r.outcome}`).join('\n') || 'No past risk patterns.'}`;

  // Step 4: Run Gemini agent
  const result = await runner.runWithReasoning({
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: `Analyse the following project state and identify all risks:\n\n${context}`,
    outputSchema: OUTPUT_SCHEMA,
  });

  logger.info('Risk scan complete', { projectId, totalRisks: result.total_risks });

  // Step 5: Queue each risk as a pending action for human review
  const actionIds = [];
  for (const risk of result.risks) {
    if (!risk.proposed_comment) continue; // Only queue actionable risks

    const actionId = await queueAction({
      agentType: 'risk',
      actionType: risk.target_type === 'mr' ? ActionType.MR_COMMENT : ActionType.ISSUE_COMMENT,
      target: {
        type: risk.target_type,
        projectId,
        id: risk.target_id,
        url: risk.target_url || '',
        title: risk.title,
      },
      payload: {
        project_id: projectId,
        target_iid: risk.target_id,
        body: risk.proposed_comment,
      },
      proposedText: `${risk.proposed_action}\n\nComment: "${risk.proposed_comment}"`,
      severity: risk.severity,
    });

    actionIds.push(actionId);
  }

  // Step 6: Save to agent memory
  const memorySummary = `Risk scan for project ${projectId}: ${result.scan_summary}`;
  await saveWithEmbedding(
    COLLECTIONS.AGENT_MEMORY,
    {
      agent_type: 'risk',
      context_summary: memorySummary,
      action_taken: `Detected ${result.total_risks} risks, queued ${actionIds.length} actions for review`,
      outcome: 'risks_queued',
      timestamp: new Date(),
    },
    memorySummary
  );

  return { ...result, actionIds };
}
