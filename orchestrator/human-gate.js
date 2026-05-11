/**
 * ForgeFlow — Human Review Gate
 *
 * All agent write actions are queued here before execution.
 * Actions must be explicitly approved via the dashboard or API.
 */

import { getCollection, COLLECTIONS } from '../memory/db.js';
import { logger } from '../api/logger.js';

export const ActionStatus = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  EXECUTED: 'executed',
  FAILED: 'failed',
};

export const ActionType = {
  MR_COMMENT: 'mr_comment',
  ISSUE_COMMENT: 'issue_comment',
  ISSUE_UPDATE: 'issue_update',
  LABEL_UPDATE: 'label_update',
};

/**
 * Queue an agent action for human review.
 * Returns the pending action ID.
 */
export async function queueAction({
  agentType,
  actionType,
  target,        // { type: 'mr'|'issue', projectId, iid, url, title }
  payload,       // action-specific data
  proposedText,  // human-readable description of what will happen
  severity = 'low',  // 'low' | 'medium' | 'high' — affects dashboard badge
}) {
  const collection = await getCollection(COLLECTIONS.PENDING_ACTIONS);

  const action = {
    agent_type: agentType,
    action_type: actionType,
    target,
    payload,
    proposed_text: proposedText,
    severity,
    status: ActionStatus.PENDING,
    created_at: new Date(),
    resolved_at: null,
    resolved_by: null,
  };

  const result = await collection.insertOne(action);
  logger.info(`Action queued for review`, {
    id: result.insertedId,
    agentType,
    actionType,
    target: target.title,
  });

  return result.insertedId;
}

/**
 * Approve a pending action and execute it via the provided executor function.
 */
export async function approveAction(actionId, resolvedBy, executor) {
  const collection = await getCollection(COLLECTIONS.PENDING_ACTIONS);
  const { ObjectId } = await import('mongodb');

  const action = await collection.findOne({ _id: new ObjectId(actionId) });
  if (!action) throw new Error(`Action ${actionId} not found`);
  if (action.status !== ActionStatus.PENDING) {
    throw new Error(`Action ${actionId} is already ${action.status}`);
  }

  await collection.updateOne(
    { _id: new ObjectId(actionId) },
    { $set: { status: ActionStatus.APPROVED, resolved_at: new Date(), resolved_by: resolvedBy } }
  );

  try {
    await executor(action);
    await collection.updateOne(
      { _id: new ObjectId(actionId) },
      { $set: { status: ActionStatus.EXECUTED } }
    );
    logger.info(`Action executed`, { id: actionId, type: action.action_type });
  } catch (err) {
    await collection.updateOne(
      { _id: new ObjectId(actionId) },
      { $set: { status: ActionStatus.FAILED, error: err.message } }
    );
    logger.error(`Action execution failed`, { id: actionId, error: err.message });
    throw err;
  }
}

/**
 * Reject a pending action — it will not be executed.
 */
export async function rejectAction(actionId, resolvedBy) {
  const collection = await getCollection(COLLECTIONS.PENDING_ACTIONS);
  const { ObjectId } = await import('mongodb');

  await collection.updateOne(
    { _id: new ObjectId(actionId) },
    { $set: { status: ActionStatus.REJECTED, resolved_at: new Date(), resolved_by: resolvedBy } }
  );

  logger.info(`Action rejected`, { id: actionId, by: resolvedBy });
}

/**
 * Get all pending actions, optionally filtered by agent type.
 */
export async function getPendingActions(agentType = null) {
  const collection = await getCollection(COLLECTIONS.PENDING_ACTIONS);
  const filter = { status: ActionStatus.PENDING };
  if (agentType) filter.agent_type = agentType;

  return collection
    .find(filter)
    .sort({ created_at: -1 })
    .toArray();
}

/**
 * Get recent action history (approved + rejected + executed).
 */
export async function getActionHistory(limit = 50) {
  const collection = await getCollection(COLLECTIONS.PENDING_ACTIONS);
  return collection
    .find({ status: { $ne: ActionStatus.PENDING } })
    .sort({ resolved_at: -1 })
    .limit(limit)
    .toArray();
}
