import dotenv from 'dotenv';
dotenv.config();

function required(key) {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required env variable: ${key}`);
  return val;
}

function optional(key, fallback = undefined) {
  return process.env[key] ?? fallback;
}

export const config = {
  app: {
    port: parseInt(optional('PORT', '3000')),
    env: optional('NODE_ENV', 'development'),
    logLevel: optional('LOG_LEVEL', 'info'),
    dryRun: optional('DRY_RUN', 'true') === 'true',
  },

  gitlab: {
    token: required('GITLAB_TOKEN'),
    baseUrl: optional('GITLAB_BASE_URL', 'https://gitlab.com'),
    webhookSecret: required('GITLAB_WEBHOOK_SECRET'),
    projectIds: optional('GITLAB_PROJECT_IDS', '')
      .split(',')
      .map(id => id.trim())
      .filter(Boolean),
  },

  mongodb: {
    uri: required('MONGODB_URI'),
    dbName: optional('MONGODB_DB_NAME', 'ForgeFlow'),
  },

  gemini: {
    apiKey: required('GEMINI_API_KEY'),
    model: optional('GEMINI_MODEL', 'gemini-2.5-pro'),
    embeddingModel: optional('GEMINI_EMBEDDING_MODEL', 'text-embedding-004'),
    temperature: parseFloat(optional('GEMINI_TEMPERATURE', '0.2')),
    maxTokens: parseInt(optional('GEMINI_MAX_TOKENS', '2048')),
  },

  mcp: {
    port: parseInt(optional('MCP_SERVER_PORT', '3100')),
    host: optional('MCP_SERVER_HOST', 'localhost'),
  },

  slack: {
    webhookUrl: optional('SLACK_WEBHOOK_URL'),
    channel: optional('SLACK_CHANNEL', '#engineering'),
  },

  agents: {
    standup: {
      cron: optional('STANDUP_CRON', '0 8 * * 1-5'),
      lookbackHours: parseInt(optional('STANDUP_LOOKBACK_HOURS', '24')),
    },
    risk: {
      staleMrHours: parseInt(optional('RISK_STALE_MR_HOURS', '72')),
      inactiveAssigneeDays: parseInt(optional('RISK_INACTIVE_ASSIGNEE_DAYS', '7')),
      pipelineFailureThreshold: parseInt(optional('RISK_PIPELINE_FAILURES', '3')),
      largeDiffLines: parseInt(optional('RISK_LARGE_DIFF_LINES', '500')),
    },
    sprint: {
      cron: optional('SPRINT_CRON', '0 17 * * 5'),
      velocityWindowDays: parseInt(optional('SPRINT_VELOCITY_WINDOW', '14')),
    },
  },
};
