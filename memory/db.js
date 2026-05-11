import { MongoClient } from 'mongodb';
import { config } from '../config.js';
import { logger } from '../api/logger.js';

let client = null;
let db = null;

export async function connectDB() {
  if (db) return db;

  try {
    client = new MongoClient(config.mongodb.uri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 10000,
    });

    await client.connect();
    db = client.db(config.mongodb.dbName);

    logger.info(`Connected to MongoDB: ${config.mongodb.dbName}`);
    return db;
  } catch (err) {
    logger.error('MongoDB connection failed', { error: err.message });
    throw err;
  }
}

export async function getDB() {
  if (!db) await connectDB();
  return db;
}

export async function closeDB() {
  if (client) {
    await client.close();
    client = null;
    db = null;
    logger.info('MongoDB connection closed');
  }
}

// Collection accessors
export async function getCollection(name) {
  const database = await getDB();
  return database.collection(name);
}

export const COLLECTIONS = {
  REPO_SNAPSHOTS: 'repo_snapshots',
  AGENT_MEMORY: 'agent_memory',
  SPRINT_HEALTH: 'sprint_health',
  TEAM_PATTERNS: 'team_patterns',
  PENDING_ACTIONS: 'pending_actions',
};
