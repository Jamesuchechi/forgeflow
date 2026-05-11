/**
 * ForgeFlow — Vector embedding generation and Atlas Vector Search
 *
 * Uses Gemini text-embedding-004 to generate 768-dim vectors.
 * Atlas Vector Search must be enabled on the cluster for $vectorSearch to work.
 */

import { config } from '../config.js';
import { getCollection } from './db.js';
import { logger } from '../api/logger.js';

const EMBEDDING_DIMENSIONS = 768;
const EMBEDDING_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${config.gemini.embeddingModel}:embedContent`;

// ── Embedding generation ────────────────────────────────────────────────────

export async function generateEmbedding(text) {
  const response = await fetch(`${EMBEDDING_API_URL}?key=${config.gemini.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: `models/${config.gemini.embeddingModel}`,
      content: { parts: [{ text }] },
      taskType: 'RETRIEVAL_DOCUMENT',
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Embedding API error: ${err}`);
  }

  const data = await response.json();
  return data.embedding.values;
}

export async function generateQueryEmbedding(text) {
  const response = await fetch(`${EMBEDDING_API_URL}?key=${config.gemini.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: `models/${config.gemini.embeddingModel}`,
      content: { parts: [{ text }] },
      taskType: 'RETRIEVAL_QUERY',
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Embedding query API error: ${err}`);
  }

  const data = await response.json();
  return data.embedding.values;
}

// ── Atlas Vector Search ─────────────────────────────────────────────────────

/**
 * Search a collection for documents semantically similar to the query text.
 * The collection must have an Atlas Vector Search index on the `embedding` field.
 */
export async function vectorSearch(collectionName, queryText, {
  limit = 5,
  filter = {},
  indexName = 'vector_index',
} = {}) {
  const queryEmbedding = await generateQueryEmbedding(queryText);
  const collection = await getCollection(collectionName);

  const pipeline = [
    {
      $vectorSearch: {
        index: indexName,
        path: 'embedding',
        queryVector: queryEmbedding,
        numCandidates: limit * 10,
        limit,
        ...(Object.keys(filter).length > 0 ? { filter } : {}),
      },
    },
    {
      $addFields: {
        score: { $meta: 'vectorSearchScore' },
      },
    },
  ];

  const results = await collection.aggregate(pipeline).toArray();
  logger.debug(`Vector search on ${collectionName}`, {
    query: queryText.slice(0, 60),
    results: results.length,
  });

  return results;
}

// ── Convenience search functions per collection ─────────────────────────────

export async function searchAgentMemory(queryText, agentType = null, limit = 5) {
  return vectorSearch('agent_memory', queryText, {
    limit,
    filter: agentType ? { agent_type: { $eq: agentType } } : {},
  });
}

export async function searchRepoSnapshots(queryText, projectId = null, limit = 3) {
  return vectorSearch('repo_snapshots', queryText, {
    limit,
    filter: projectId ? { project_id: { $eq: projectId } } : {},
  });
}

export async function searchTeamPatterns(queryText, limit = 5) {
  return vectorSearch('team_patterns', queryText, { limit });
}

// ── Save document with auto-generated embedding ─────────────────────────────

export async function saveWithEmbedding(collectionName, doc, textForEmbedding) {
  const embedding = await generateEmbedding(textForEmbedding);
  const collection = await getCollection(collectionName);
  const result = await collection.insertOne({ ...doc, embedding });
  logger.debug(`Saved doc with embedding to ${collectionName}`, { id: result.insertedId });
  return result.insertedId;
}

export async function updateWithEmbedding(collectionName, filter, doc, textForEmbedding) {
  const embedding = await generateEmbedding(textForEmbedding);
  const collection = await getCollection(collectionName);
  return collection.updateOne(filter, { $set: { ...doc, embedding } }, { upsert: true });
}
