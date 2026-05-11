/**
 * ForgeFlow — Code Review Assistant Agent
 *
 * Trigger: GitLab webhook on merge_request:opened / merge_request:reopened
 * Output: MR summary + reviewer suggestions queued as pending action
 */

import { gitlab } from '../mcp/gitlab-client.js';
import { AgentRunner } from './runner.js';
import { searchTeamPatterns, searchAgentMemory, saveWithEmbedding } from '../memory/vectors.js';
import { queueAction, ActionType } from '../orchestrator/human-gate.js';
import { getCollection, COLLECTIONS } from '../memory/db.js';
import { logger } from '../api/logger.js';

const runner = new AgentRunner('review');

const SYSTEM_PROMPT = `You are ForgeFlow's code review assistant. When a new merge request is opened, you generate a helpful summary and reviewer suggestions.

Your summary should:
1. Briefly describe WHAT changed (files, modules, components affected)
2. Briefly describe WHY (inferred from MR title, description, and diff)
3. Note any areas that deserve careful review (large changes, complex logic, test coverage gaps)
4. Suggest 1-3 specific reviewers based on file ownership history
5. Link to related past MRs if relevant

Keep the tone collegial and useful. This comment should save the reviewer time, not add noise.
Format the output as a clean Markdown comment that will appear in GitLab.`;

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    mr_summary: { type: 'string', description: '2-3 sentence summary of the MR' },
    changes_overview: {
      type: 'array',
      items: { type: 'object', properties: { area: { type: 'string' }, description: { type: 'string' } }, required: ['area', 'description'] }
    },
    review_hotspots: { type: 'array', items: { type: 'string' }, description: 'Areas that need extra attention' },
    suggested_reviewers: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          username: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['username', 'reason'],
      }
    },
    related_mrs: { type: 'array', items: { type: 'string' }, description: 'Titles of related past MRs' },
    gitlab_comment: { type: 'string', description: 'Full Markdown comment to post on the MR' },
    complexity: { type: 'string', enum: ['low', 'medium', 'high'] },
  },
  required: ['mr_summary', 'changes_overview', 'review_hotspots', 'suggested_reviewers', 'related_mrs', 'gitlab_comment', 'complexity'],
};

export async function runCodeReviewAgent(projectId, mrIid) {
  logger.info('Code review agent starting', { projectId, mrIid });

  // Step 1: Fetch MR details and diff via GitLab MCP
  const [mrDetails, mrDiff] = await Promise.all([
    gitlab.listMergeRequests(projectId, { state: 'opened' }).then(mrs =>
      (mrs || []).find(mr => mr.iid === mrIid || mr.iid === parseInt(mrIid))
    ),
    gitlab.getMergeRequestDiff(projectId, mrIid),
  ]);

  if (!mrDetails) {
    throw new Error(`MR !${mrIid} not found in project ${projectId}`);
  }

  // Step 2: Extract changed files
  const changedFiles = (mrDiff?.diffs || []).map(d => ({
    path: d.new_path || d.old_path,
    added_lines: d.diff?.split('\n').filter(l => l.startsWith('+')).length || 0,
    removed_lines: d.diff?.split('\n').filter(l => l.startsWith('-')).length || 0,
    is_new_file: d.new_file,
    is_deleted: d.deleted_file,
  }));

  const totalChangedLines = changedFiles.reduce((sum, f) => sum + f.added_lines + f.removed_lines, 0);

  // Step 3: Query team patterns for reviewer suggestions
  const changedFilePaths = changedFiles.map(f => f.path).join(', ');
  const teamPatterns = await searchTeamPatterns(
    `developer who owns or frequently edits: ${changedFilePaths}`,
    5
  );

  // Step 4: Search past MRs that touched similar files
  const relatedMRs = await searchAgentMemory(
    `code review for files: ${changedFilePaths}`,
    'review',
    3
  );

  // Step 5: Build context
  const context = `Merge Request: !${mrIid}
Title: ${mrDetails.title}
Author: ${mrDetails.author?.username}
Branch: ${mrDetails.source_branch} → ${mrDetails.target_branch}
Description: ${mrDetails.description || '(no description)'}

Changed files (${changedFiles.length} files, ~${totalChangedLines} lines):
${JSON.stringify(changedFiles.slice(0, 30), null, 2)}

Team members with relevant file ownership:
${JSON.stringify(teamPatterns.map(p => ({
  author: p.author,
  files_owned: p.files_owned?.slice(0, 5),
  avg_review_time_hrs: p.avg_review_time_hrs,
})), null, 2)}

Related past MRs:
${relatedMRs.map(r => `- ${r.context_summary}`).join('\n') || 'No related past MRs found.'}`;

  // Step 6: Run Gemini agent
  const result = await runner.run({
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: `Generate a code review summary for this merge request:\n\n${context}`,
    outputSchema: OUTPUT_SCHEMA,
  });

  // Step 7: Queue as pending action for human approval before posting
  const actionId = await queueAction({
    agentType: 'review',
    actionType: ActionType.MR_COMMENT,
    target: {
      type: 'mr',
      projectId,
      id: mrIid,
      url: mrDetails.web_url || '',
      title: mrDetails.title,
    },
    payload: {
      project_id: projectId,
      mr_iid: mrIid,
      body: result.gitlab_comment,
    },
    proposedText: `Post code review summary on MR !${mrIid}: "${mrDetails.title}"\n\nSuggested reviewers: ${result.suggested_reviewers.map(r => r.username).join(', ')}`,
    severity: result.complexity === 'high' ? 'medium' : 'low',
  });

  // Step 8: Update team patterns with this MR data
  const patternsCollection = await getCollection(COLLECTIONS.TEAM_PATTERNS);
  for (const file of changedFiles) {
    await patternsCollection.updateOne(
      { author: mrDetails.author?.username },
      {
        $addToSet: { files_owned: file.path },
        $set: { last_active: new Date() },
        $setOnInsert: { avg_review_time_hrs: 24, common_reviewers: [], peak_active_hours: [] },
      },
      { upsert: true }
    );
  }

  // Step 9: Save to agent memory
  const memorySummary = `Code review for MR !${mrIid} "${mrDetails.title}" by ${mrDetails.author?.username}. Files: ${changedFilePaths.slice(0, 100)}`;
  await saveWithEmbedding(
    COLLECTIONS.AGENT_MEMORY,
    {
      agent_type: 'review',
      context_summary: memorySummary,
      action_taken: `Generated MR summary, suggested reviewers: ${result.suggested_reviewers.map(r => r.username).join(', ')}`,
      outcome: 'review_queued',
      timestamp: new Date(),
    },
    memorySummary
  );

  logger.info('Code review agent complete', {
    mrIid,
    complexity: result.complexity,
    suggestedReviewers: result.suggested_reviewers.map(r => r.username),
    actionId,
  });

  return { ...result, actionId };
}
