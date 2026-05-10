# ForgeFlow — Documentation

## Table of Contents

1. [System Architecture](#1-system-architecture)
2. [Prerequisites](#2-prerequisites)
3. [Project Structure](#3-project-structure)
4. [Environment Setup](#4-environment-setup)
5. [GitLab MCP Integration](#5-gitlab-mcp-integration)
6. [MongoDB Atlas Setup](#6-mongodb-atlas-setup)
7. [Google Cloud Agent Builder](#7-google-cloud-agent-builder)
8. [Agent Reference](#8-agent-reference)
9. [Data Flow](#9-data-flow)
10. [MongoDB Schema](#10-mongodb-schema)
11. [API Reference](#11-api-reference)
12. [Deployment](#12-deployment)
13. [Environment Variables](#13-environment-variables)

---

## 1. System Architecture

ForgeFlow is composed of three logical layers:

**Data Sources Layer**
Pulls live data from GitLab via the official MCP server — issues, merge requests, pipelines, commits, and team activity. No direct GitLab API calls; everything flows through MCP for consistent tool interface and auditability.

**Agent Intelligence Layer**
Four specialised agents run on Gemini via Google Cloud Agent Builder. Each agent has a defined trigger, a set of MCP tools it can call, a MongoDB memory query it runs for context, and a structured output schema. The orchestrator routes incoming events to the correct agent and manages multi-step execution.

**Output Interface Layer**
Agents produce outputs in three forms: structured data to the React dashboard, notification payloads for Slack/email alerts, and direct GitLab actions (comments, assignments, label updates) via MCP write tools.

---

## 2. Prerequisites

- Node.js 20+
- Python 3.11+ (for Cloud Agent Builder tooling)
- Google Cloud account with Agent Builder API enabled
- GitLab account with a personal access token (scope: `api`, `read_repository`)
- MongoDB Atlas account (free tier is sufficient to start)
- Gemini API access via Google AI Studio or Vertex AI

---

## 3. Project Structure

```
ForgeFlow/
├── README.md
├── DOCUMENTATION.md
├── TODO.md
│
├── agents/                        # Agent definitions
│   ├── standup/
│   │   ├── agent.yaml             # Agent Builder config
│   │   ├── prompt.md              # System prompt
│   │   └── tools.yaml             # MCP tools this agent uses
│   ├── risk-detector/
│   ├── sprint-health/
│   └── code-review/
│
├── mcp/                           # MCP server integration layer
│   ├── gitlab-client.js           # GitLab MCP wrapper
│   └── tools/                     # Tool definitions per agent
│
├── memory/                        # MongoDB Atlas memory layer
│   ├── schema.js                  # Collection schemas + indexes
│   ├── vectors.js                 # Embedding generation + search
│   └── queries/                   # Per-agent memory query templates
│
├── orchestrator/                  # Event routing + agent coordination
│   ├── router.js                  # Incoming event → agent mapping
│   ├── executor.js                # Multi-step agent execution
│   └── human-gate.js              # Human review checkpoint
│
├── dashboard/                     # Next.js frontend
│   ├── app/
│   ├── components/
│   └── lib/
│
├── api/                           # Backend REST API (Cloud Run)
│   ├── routes/
│   └── server.js
│
└── deploy/
    ├── cloudbuild.yaml
    └── cloudrun.yaml
```

---

## 4. Environment Setup

Clone the repository and install dependencies:

```bash
git clone https://gitlab.com/your-username/ForgeFlow.git
cd ForgeFlow
npm install
cp .env.example .env
```

Fill in your `.env` file — see [Environment Variables](#13-environment-variables) for the full list.

---

## 5. GitLab MCP Integration

ForgeFlow uses the official GitLab MCP server. It must be running as a sidecar alongside the agent orchestrator.

### Starting the MCP server

```bash
npx @gitlab/mcp-server --token $GITLAB_TOKEN --base-url $GITLAB_BASE_URL
```

The MCP server exposes the following tool categories that ForgeFlow uses:

**Read tools** (used by all agents)

- `list_merge_requests` — fetch open/merged MRs with filters
- `list_issues` — fetch issues by milestone, assignee, label
- `get_pipeline` — fetch pipeline run details and job logs
- `list_commits` — fetch recent commit history per branch
- `get_merge_request_diff` — fetch changed files and diff for a given MR

**Write tools** (used by risk detector and code review agents, gated by human review)

- `create_merge_request_note` — post a comment on an MR
- `update_issue` — change assignee, label, or due date
- `create_issue_note` — post a comment on an issue

### MCP tool call pattern

All agent MCP calls follow this pattern in the orchestrator:

```javascript
const result = await mcpClient.callTool("list_merge_requests", {
  project_id: projectId,
  state: "opened",
  updated_before: new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString(),
});
```

---

## 6. MongoDB Atlas Setup

### Create a cluster

1. Log in to [cloud.mongodb.com](https://cloud.mongodb.com)
2. Create a new M0 (free) cluster, region: any
3. Add a database user with readWrite access
4. Whitelist your IP (or use `0.0.0.0/0` for development)
5. Copy your connection string into `MONGODB_URI` in `.env`

### Enable Vector Search

In Atlas UI: go to **Atlas Search → Create Search Index → Atlas Vector Search**. Create one index per collection that has an `embedding` field. Use this configuration:

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 768,
      "similarity": "cosine"
    }
  ]
}
```

### Initialise the schema

```bash
node memory/schema.js --init
```

This creates the four collections and all required indexes.

---

## 7. Google Cloud Agent Builder

### Enable the API

```bash
gcloud services enable dialogflow.googleapis.com
gcloud services enable aiplatform.googleapis.com
```

### Create the agent

```bash
gcloud alpha dialogflow agents create \
  --display-name="ForgeFlow Orchestrator" \
  --default-language-code=en \
  --time-zone="America/New_York"
```

### Deploy agent tools

Each agent in `agents/*/agent.yaml` defines its tool bindings to MCP and memory. Deploy them with:

```bash
node deploy/push-agents.js
```

### Model configuration

All agents use `gemini-2.5-pro` with the following defaults:

```yaml
model: gemini-2.5-pro
temperature: 0.2
max_output_tokens: 2048
grounding: false
```

Low temperature is intentional — agents should be deterministic and factual, not creative.

---

## 8. Agent Reference

### Standup Agent

**Trigger:** Scheduled daily at 08:00 (configurable per timezone)

**Steps:**

1. Calls `list_merge_requests` for MRs updated in last 24h
2. Calls `list_issues` for issues with `blocked` label or overdue due date
3. Calls `get_pipeline` for any failed pipelines in last 24h
4. Queries `agent_memory` for similar past standup contexts (vector search)
5. Generates a structured standup brief with sections: merged, in-review, blocked, pipeline status
6. Pushes to dashboard and optionally to Slack webhook

**Output schema:**

```json
{
  "date": "ISO date",
  "merged_yesterday": ["MR titles"],
  "in_review": ["MR titles + reviewer"],
  "blocked": ["issue titles + reason"],
  "pipeline_failures": ["pipeline name + failing job"],
  "summary_text": "2-3 sentence natural language summary"
}
```

---

### Risk Detector Agent

**Trigger:** Webhook on every MR update, issue update, and pipeline completion event from GitLab

**Risk signals detected:**

- MR open > 72h with no review activity
- Pipeline failing on the same job for 3+ consecutive runs
- Issue assigned to a user with no GitLab activity in 7+ days
- MR with > 500 line diff and only one reviewer assigned

**Actions (human-gated):**

- Post a nudge comment on stale MRs
- Re-assign issues from inactive members
- Add `needs-review` label to under-reviewed MRs

---

### Sprint Health Agent

**Trigger:** Scheduled weekly on Friday at 17:00, and on-demand via dashboard

**Velocity calculation:**
Issues closed per day over the last two sprints are averaged. The agent projects forward against remaining open issues weighted by label complexity (`bug` = 1, `feature` = 2, `epic` = 3).

**Output:**

- Completion probability percentage
- Recommended descope list (lowest-priority open issues)
- Velocity trend chart data (returned to dashboard)
- Risk score written to `sprint_health` collection

---

### Code Review Assistant Agent

**Trigger:** Webhook on `merge_request:opened` and `merge_request:reopened` events

**Steps:**

1. Calls `get_merge_request_diff` to fetch changed files
2. Queries `team_patterns` collection for file ownership history
3. Queries `agent_memory` for past MRs that touched the same files
4. Generates: MR summary, change rationale, suggested reviewers, related MRs
5. Posts summary as a comment on the MR (human-gated by default, can be set to auto-post)

---

## 9. Data Flow

Every event processed by ForgeFlow follows this nine-step path:

```
1. GitLab event fires (webhook or schedule)
2. GitLab MCP fetches structured data for the event
3. Orchestrator receives data and routes to the correct agent
4. Gemini agent begins multi-step reasoning
5. Agent queries MongoDB Atlas for relevant memory (vector search)
6. Agent builds enriched context: live data + historical patterns
7. Agent generates output (brief / alert / action payload)
8. Human review gate: user approves, edits, or rejects
9. Approved action executes via MCP write tool; outcome saved to memory
```

The feedback loop at step 9 is what makes ForgeFlow improve over time — every outcome (comment posted, issue reassigned, sprint prediction accuracy) is stored as a vector in `agent_memory` and influences future reasoning.

---

## 10. MongoDB Schema

### `repo_snapshots`

Point-in-time captures of project state, used by the standup and sprint agents.

```javascript
{
  _id: ObjectId,
  project_id: String,       // GitLab project ID
  snapshot_at: Date,
  open_mrs: [{ id, title, author, days_open, reviewer }],
  failing_pipelines: [{ id, name, failing_job, run_count }],
  overdue_issues: [{ id, title, assignee, days_overdue }],
  embedding: [Number]       // 768-dim vector of snapshot summary
}
```

### `agent_memory`

Episodic memory of every agent action and its outcome.

```javascript
{
  _id: ObjectId,
  agent_type: String,        // 'standup' | 'risk' | 'sprint' | 'review'
  context_summary: String,   // Natural language description of situation
  action_taken: String,      // What the agent did
  outcome: String,           // What happened as a result
  timestamp: Date,
  embedding: [Number]        // Vector of context_summary for similarity search
}
```

### `sprint_health`

Rolling sprint metrics per milestone.

```javascript
{
  _id: ObjectId,
  milestone_id: String,
  recorded_at: Date,
  issues_total: Number,
  issues_closed: Number,
  velocity_avg: Number,       // Issues closed per day (14-day rolling)
  predicted_completion: Date,
  risk_score: Number          // 0–100, higher = more at risk
}
```

### `team_patterns`

Per-developer behavioural patterns learned over time.

```javascript
{
  _id: ObjectId,
  author: String,             // GitLab username
  avg_review_time_hrs: Number,
  common_reviewers: [String],
  peak_active_hours: [Number], // UTC hours 0–23
  files_owned: [String],       // File paths with most commits
  embedding: [Number]          // Vector for reviewer suggestion matching
}
```

---

## 11. API Reference

The ForgeFlow backend exposes a REST API consumed by the dashboard.

| Method | Endpoint                | Description                       |
| ------ | ----------------------- | --------------------------------- |
| `GET`  | `/api/standup/latest`   | Latest standup brief              |
| `GET`  | `/api/risks`            | Current open risks                |
| `GET`  | `/api/sprint`           | Current sprint health             |
| `POST` | `/api/actions/approve`  | Approve a pending agent action    |
| `POST` | `/api/actions/reject`   | Reject a pending agent action     |
| `GET`  | `/api/memory/search?q=` | Semantic search over agent memory |

---

## 12. Deployment

### Build and push to Cloud Run

```bash
gcloud builds submit --config deploy/cloudbuild.yaml
gcloud run deploy ForgeFlow \
  --image gcr.io/$PROJECT_ID/ForgeFlow \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated
```

### GitLab webhook setup

In your GitLab project: **Settings → Webhooks → Add new webhook**

- URL: `https://your-cloudrun-url/api/webhooks/gitlab`
- Trigger: Merge request events, Pipeline events, Issue events
- Secret token: use the value of `GITLAB_WEBHOOK_SECRET` from your env

---

## 13. Environment Variables

```bash
# GitLab
GITLAB_TOKEN=glpat-xxxxxxxxxxxxxxxxxxxx
GITLAB_BASE_URL=https://gitlab.com
GITLAB_WEBHOOK_SECRET=your-webhook-secret

# MongoDB Atlas
MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/ForgeFlow

# Google Cloud
GOOGLE_CLOUD_PROJECT=your-project-id
GOOGLE_APPLICATION_CREDENTIALS=./service-account.json
AGENT_BUILDER_LOCATION=us-central1
AGENT_ID=your-agent-builder-agent-id

# Gemini
GEMINI_API_KEY=your-gemini-api-key

# Optional: Slack notifications
SLACK_WEBHOOK_URL=https://hooks.slack.com/services/xxx/yyy/zzz

# App
PORT=3000
NODE_ENV=production
```
