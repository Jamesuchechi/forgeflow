/**
 * ForgeFlow — GitLab MCP Client
 *
 * Wraps the GitLab MCP server tools into clean async functions.
 * All data ingestion into ForgeFlow flows through this module.
 */

import { config } from '../config.js';
import { logger } from '../api/logger.js';

const BASE_URL = `${config.mcp.host}:${config.mcp.port}`;

class GitLabMCPClient {
  constructor() {
    this.baseUrl = `http://${BASE_URL}`;
    this.headers = {
      'Content-Type': 'application/json',
      'X-GitLab-Token': config.gitlab.token,
    };
  }

  async callTool(toolName, params) {
    logger.debug(`MCP call: ${toolName}`, { params });

    const response = await fetch(`${this.baseUrl}/tools/${toolName}`, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify(params),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`MCP tool ${toolName} failed: ${err}`);
    }

    const data = await response.json();
    logger.debug(`MCP response: ${toolName}`, { count: Array.isArray(data) ? data.length : 1 });
    return data;
  }

  // ── Read Tools ────────────────────────────────────────────────────────────

  async listMergeRequests(projectId, { state = 'opened', updatedAfter = null, updatedBefore = null } = {}) {
    return this.callTool('list_merge_requests', {
      project_id: projectId,
      state,
      ...(updatedAfter ? { updated_after: updatedAfter } : {}),
      ...(updatedBefore ? { updated_before: updatedBefore } : {}),
      per_page: 100,
    });
  }

  async listIssues(projectId, { milestoneId = null, assignee = null, labels = [], state = 'opened' } = {}) {
    return this.callTool('list_issues', {
      project_id: projectId,
      state,
      ...(milestoneId ? { milestone_id: milestoneId } : {}),
      ...(assignee ? { assignee_username: assignee } : {}),
      ...(labels.length ? { labels: labels.join(',') } : {}),
      per_page: 100,
    });
  }

  async getPipeline(projectId, pipelineId) {
    return this.callTool('get_pipeline', {
      project_id: projectId,
      pipeline_id: pipelineId,
    });
  }

  async listPipelines(projectId, { status = null, updatedAfter = null } = {}) {
    return this.callTool('list_pipelines', {
      project_id: projectId,
      ...(status ? { status } : {}),
      ...(updatedAfter ? { updated_after: updatedAfter } : {}),
      per_page: 50,
    });
  }

  async listCommits(projectId, { branch = 'main', since = null, until = null } = {}) {
    return this.callTool('list_commits', {
      project_id: projectId,
      ref_name: branch,
      ...(since ? { since } : {}),
      ...(until ? { until } : {}),
      per_page: 100,
    });
  }

  async getMergeRequestDiff(projectId, mrIid) {
    return this.callTool('get_merge_request_diff', {
      project_id: projectId,
      merge_request_iid: mrIid,
    });
  }

  async getProjectMembers(projectId) {
    return this.callTool('list_project_members', { project_id: projectId });
  }

  async getMilestone(projectId, milestoneId) {
    return this.callTool('get_milestone', {
      project_id: projectId,
      milestone_id: milestoneId,
    });
  }

  // ── Write Tools (gated by DRY_RUN and human approval) ────────────────────

  async postMRComment(projectId, mrIid, body) {
    if (config.app.dryRun) {
      logger.info(`[DRY RUN] Would post MR comment`, { projectId, mrIid, body: body.slice(0, 80) });
      return { dry_run: true };
    }
    return this.callTool('create_merge_request_note', {
      project_id: projectId,
      merge_request_iid: mrIid,
      body,
    });
  }

  async postIssueComment(projectId, issueIid, body) {
    if (config.app.dryRun) {
      logger.info(`[DRY RUN] Would post issue comment`, { projectId, issueIid, body: body.slice(0, 80) });
      return { dry_run: true };
    }
    return this.callTool('create_issue_note', {
      project_id: projectId,
      issue_iid: issueIid,
      body,
    });
  }

  async updateIssue(projectId, issueIid, updates) {
    if (config.app.dryRun) {
      logger.info(`[DRY RUN] Would update issue`, { projectId, issueIid, updates });
      return { dry_run: true };
    }
    return this.callTool('update_issue', {
      project_id: projectId,
      issue_iid: issueIid,
      ...updates,
    });
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  daysSince(dateStr) {
    const ms = Date.now() - new Date(dateStr).getTime();
    return Math.floor(ms / (1000 * 60 * 60 * 24));
  }

  hoursSince(dateStr) {
    const ms = Date.now() - new Date(dateStr).getTime();
    return Math.floor(ms / (1000 * 60 * 60));
  }
}

export const gitlab = new GitLabMCPClient();
