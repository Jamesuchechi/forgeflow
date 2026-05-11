/**
 * ForgeFlow — Orchestrator Router
 *
 * Routes GitLab webhook events to the correct agent.
 * Also handles scheduled triggers.
 */

import { runStandupAgent } from '../agents/standup/agent.js';
import { runRiskDetectorAgent } from '../agents/risk-detector/agent.js';
import { runSprintHealthAgent } from '../agents/sprint-health/agent.js';
import { runCodeReviewAgent } from '../agents/code-review/agent.js';
import { logger } from '../api/logger.js';

// Event type → agent mapping
const EVENT_ROUTES = {
  // MR events
  'merge_request:open':   handleMREvent,
  'merge_request:reopen': handleMREvent,
  'merge_request:update': handleMRRiskScan,
  'merge_request:merge':  handleMRRiskScan,

  // Pipeline events
  'pipeline:failed':      handlePipelineEvent,
  'pipeline:success':     handlePipelineEvent,

  // Issue events
  'issue:update':         handleIssueEvent,
  'issue:close':          handleIssueEvent,

  // Scheduled
  'schedule:standup':     handleStandup,
  'schedule:sprint':      handleSprintHealth,
};

export async function routeEvent(eventType, payload) {
  const handler = EVENT_ROUTES[eventType];

  if (!handler) {
    logger.debug(`No handler for event type: ${eventType}`);
    return null;
  }

  logger.info(`Routing event: ${eventType}`, {
    projectId: payload?.project?.id,
    objectId: payload?.object_attributes?.iid,
  });

  try {
    return await handler(payload);
  } catch (err) {
    logger.error(`Agent failed for event ${eventType}`, { error: err.message, stack: err.stack });
    throw err;
  }
}

// ── Event Handlers ────────────────────────────────────────────────────────────

async function handleMREvent(payload) {
  const projectId = String(payload.project.id);
  const mrIid = payload.object_attributes.iid;

  // Run code review agent for new/reopened MRs
  return runCodeReviewAgent(projectId, mrIid);
}

async function handleMRRiskScan(payload) {
  const projectId = String(payload.project.id);
  // Run risk detector on any MR activity
  return runRiskDetectorAgent(projectId, payload);
}

async function handlePipelineEvent(payload) {
  const projectId = String(payload.project.id);
  return runRiskDetectorAgent(projectId, { type: 'pipeline', ...payload });
}

async function handleIssueEvent(payload) {
  const projectId = String(payload.project.id);
  return runRiskDetectorAgent(projectId, { type: 'issue', ...payload });
}

async function handleStandup(payload) {
  const projectIds = payload?.projectIds || null;
  return runStandupAgent(projectIds);
}

async function handleSprintHealth(payload) {
  const { projectId, milestoneId } = payload || {};
  if (!projectId) {
    logger.warn('Sprint health trigger missing projectId');
    return null;
  }
  return runSprintHealthAgent(projectId, milestoneId);
}
