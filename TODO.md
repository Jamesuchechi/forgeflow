# ForgeFlow — Build Phases & TODO

> Track progress here. Check off items as they're completed.
> Phases are ordered by dependency — complete each phase before starting the next.

---

## Phase 0 — Project Foundation

_Goal: Repo, tooling, and credentials all working before a single agent line is written._

- [ ] Create GitLab repository with MIT license
- [ ] Initialise Node.js project (`npm init`, `package.json`)
- [ ] Set up `.env.example` with all required variable names
- [ ] Set up `.gitignore` (node_modules, .env, service-account.json)
- [ ] Create Google Cloud project and enable required APIs
  - [ ] Agent Builder API
  - [ ] Vertex AI API
  - [ ] Cloud Run API
  - [ ] Cloud Build API
- [ ] Create MongoDB Atlas cluster (M0 free tier)
  - [ ] Create database user
  - [ ] Whitelist IP / set network access
  - [ ] Copy connection string to `.env`
- [ ] Obtain GitLab personal access token (scope: api, read_repository)
- [ ] Verify GitLab MCP server runs locally (`npx @gitlab/mcp-server`)
- [ ] Set up ESLint + Prettier
- [ ] Write base `README.md`, `DOCUMENTATION.md`, `TODO.md` ✅

---

## Phase 1 — Data Layer (MongoDB Atlas)

_Goal: All four collections exist, indexes are live, and we can read/write from code._

- [ ] Write `memory/schema.js` — collection definitions and index creation
- [ ] Create all four collections in Atlas
  - [ ] `repo_snapshots`
  - [ ] `agent_memory`
  - [ ] `sprint_health`
  - [ ] `team_patterns`
- [ ] Create Atlas Vector Search indexes on `embedding` fields
  - [ ] `repo_snapshots.embedding`
  - [ ] `agent_memory.embedding`
  - [ ] `team_patterns.embedding`
- [ ] Write `memory/vectors.js` — embedding generation (Gemini text-embedding-004)
- [ ] Write `memory/queries/` — one query template per agent
  - [ ] `standup-context.js`
  - [ ] `risk-history.js`
  - [ ] `sprint-baseline.js`
  - [ ] `reviewer-patterns.js`
- [ ] Seed test data into each collection
- [ ] Verify vector similarity search returns sensible results on test queries

---

## Phase 2 — GitLab MCP Integration

_Goal: All read tools working and returning clean structured data from a real GitLab project._

- [ ] Write `mcp/gitlab-client.js` — MCP server connection wrapper
- [ ] Implement and test each read tool
  - [ ] `list_merge_requests` (with state and date filters)
  - [ ] `list_issues` (with milestone, assignee, label filters)
  - [ ] `get_pipeline` (with job log extraction)
  - [ ] `list_commits` (per branch, last N days)
  - [ ] `get_merge_request_diff` (changed files + line counts)
- [ ] Implement write tools (behind a dry-run flag for now)
  - [ ] `create_merge_request_note`
  - [ ] `update_issue`
  - [ ] `create_issue_note`
- [ ] Write GitLab webhook receiver (`api/routes/webhooks.js`)
  - [ ] Validate HMAC signature
  - [ ] Parse event type and payload
  - [ ] Route to correct handler
- [ ] Set up GitLab webhook on test project pointing to local ngrok URL
- [ ] Verify end-to-end: open an MR → webhook fires → data logged

---

## Phase 3 — Agent Orchestrator

_Goal: The routing and execution engine is working. Agents can be called with context and return structured output._

- [ ] Write `orchestrator/router.js` — event type → agent mapping
- [ ] Write `orchestrator/executor.js` — multi-step agent execution loop
- [ ] Write `orchestrator/human-gate.js` — pending action queue + approve/reject
- [ ] Set up Google Cloud Agent Builder agent
  - [ ] Create agent via gcloud CLI
  - [ ] Configure Gemini model settings (temp 0.2, 2048 tokens)
  - [ ] Upload base system prompt
- [ ] Write `deploy/push-agents.js` — sync local agent configs to Agent Builder
- [ ] Test orchestrator with a mock event payload

---

## Phase 4 — Standup Agent

_Goal: Running the standup agent on a real project produces a useful, accurate brief._

- [ ] Write `agents/standup/prompt.md` — system prompt
- [ ] Write `agents/standup/tools.yaml` — MCP tool bindings
- [ ] Write `agents/standup/agent.yaml` — Agent Builder config
- [ ] Implement standup agent execution in orchestrator
  - [ ] Fetch MRs updated in last 24h
  - [ ] Fetch issues with `blocked` label or overdue
  - [ ] Fetch failed pipelines
  - [ ] Query `agent_memory` for similar past standups
  - [ ] Generate structured brief (JSON output schema)
- [ ] Set up daily cron trigger (Cloud Scheduler)
- [ ] Write unit tests for standup agent
- [ ] Manual test: run against a real GitLab project
- [ ] Validate output quality — is the brief actually useful?

---

## Phase 5 — Risk Detector Agent

_Goal: Agent correctly identifies stale MRs, broken pipelines, and inactive assignees and proposes the right action._

- [ ] Write `agents/risk-detector/prompt.md`
- [ ] Write `agents/risk-detector/tools.yaml`
- [ ] Implement risk signal detection
  - [ ] MR open > 72h with no review activity
  - [ ] Pipeline failing same job 3+ consecutive runs
  - [ ] Issue assignee inactive 7+ days
  - [ ] MR with >500 line diff and single reviewer
- [ ] Implement action proposal (not auto-execute yet)
  - [ ] Draft nudge comment text for stale MRs
  - [ ] Draft reassignment suggestion for inactive issues
  - [ ] Draft label update suggestion
- [ ] Wire up human-gate: actions enter pending queue, not auto-posted
- [ ] Write unit tests for each risk signal
- [ ] Manual test: create a deliberately stale MR → agent detects it

---

## Phase 6 — Sprint Health Agent

_Goal: Agent produces an accurate sprint prediction and a useful descope recommendation._

- [ ] Write `agents/sprint-health/prompt.md`
- [ ] Implement velocity calculation (rolling 14-day average)
- [ ] Implement completion probability model
  - [ ] Weight issues by label complexity
  - [ ] Project forward against remaining issues
- [ ] Implement descope recommendation (sorted by priority label)
- [ ] Write velocity + trend data to `sprint_health` collection
- [ ] Set up weekly cron trigger (Cloud Scheduler, Friday 17:00)
- [ ] Manual test against a real milestone with open issues

---

## Phase 7 — Code Review Assistant Agent

_Goal: Every new MR automatically gets a useful summary comment (human-gated)._

- [ ] Write `agents/code-review/prompt.md`
- [ ] Implement MR diff summarisation
  - [ ] Fetch diff via MCP
  - [ ] Generate change summary and rationale
- [ ] Implement reviewer suggestion
  - [ ] Query `team_patterns` for file ownership
  - [ ] Vector search for developers with similar past MRs
  - [ ] Rank by recency + review time
- [ ] Implement related MR linking (vector search over `agent_memory`)
- [ ] Wire up webhook trigger: `merge_request:opened`
- [ ] Human-gate: summary posted as draft, user clicks approve to post
- [ ] Write unit tests
- [ ] Manual test: open a real MR → agent generates comment → approve → comment appears

---

## Phase 8 — Dashboard Frontend

_Goal: A polished, functional React dashboard that a judge can use in a 3-minute demo._

- [ ] Set up Next.js project in `dashboard/`
- [ ] Implement layout: sidebar nav + main content area
- [ ] Build Standup page
  - [ ] Latest brief card
  - [ ] MR status list
  - [ ] Pipeline status badges
- [ ] Build Risks page
  - [ ] Risk cards with severity badges
  - [ ] Approve / reject action buttons
- [ ] Build Sprint Health page
  - [ ] Completion probability gauge
  - [ ] Velocity trend chart
  - [ ] Descope recommendation list
- [ ] Build Pending Actions page
  - [ ] Queue of proposed agent actions
  - [ ] Approve / edit / reject per action
- [ ] Connect all pages to backend API
- [ ] Mobile responsive layout
- [ ] Dark mode support
- [ ] Loading states + error handling

---

## Phase 9 — Backend API

_Goal: All dashboard data and action endpoints are live and secure._

- [ ] Set up Express server in `api/`
- [ ] Implement all API routes (see DOCUMENTATION.md §11)
  - [ ] `GET /api/standup/latest`
  - [ ] `GET /api/risks`
  - [ ] `GET /api/sprint`
  - [ ] `POST /api/actions/approve`
  - [ ] `POST /api/actions/reject`
  - [ ] `GET /api/memory/search`
- [ ] Add request validation (zod)
- [ ] Add auth middleware (API key for hackathon, JWT-ready for production)
- [ ] Error handling middleware
- [ ] Rate limiting

---

## Phase 10 — Deployment

_Goal: Everything runs on Google Cloud. A public URL exists that judges can visit._

- [ ] Write `deploy/cloudbuild.yaml`
- [ ] Write `deploy/cloudrun.yaml`
- [ ] Dockerise the API server
- [ ] Dockerise the Next.js dashboard
- [ ] Set up Cloud Run services
  - [ ] `ForgeFlow-api`
  - [ ] `ForgeFlow-dashboard`
- [ ] Configure Cloud Scheduler jobs
  - [ ] Daily standup (08:00)
  - [ ] Weekly sprint health (Friday 17:00)
- [ ] Set production environment variables in Cloud Run
- [ ] Update GitLab webhook URL to production endpoint
- [ ] Smoke test full flow end-to-end in production

---

## Phase 11 — Polish & Demo Prep

_Goal: The project looks finished. The demo video is compelling. The submission is tight._

- [ ] Clean up all console.logs and debug code
- [ ] Write comprehensive error messages (no raw stack traces)
- [ ] Add loading skeletons to dashboard
- [ ] Write `LICENSE` file (MIT)
- [ ] Finalise `README.md` with screenshots
- [ ] Record 3-minute demo video
  - [ ] Hook (0:00–0:30): "My team wasted 4 hours finding why the deploy broke. ForgeFlow found it in 8 seconds."
  - [ ] Standup agent live demo (0:30–1:30)
  - [ ] Risk detection + auto-comment (1:30–2:30)
  - [ ] Sprint prediction visual (2:30–3:00)
- [ ] Deploy demo project on GitLab (public, with fake but realistic data)
- [ ] Complete Devpost submission form
  - [ ] Hosted project URL
  - [ ] Public repository URL (with MIT license visible)
  - [ ] Demo video URL
  - [ ] Select GitLab track
- [ ] Final review against judging criteria
  - [ ] Technical implementation quality
  - [ ] Design / UX
  - [ ] Potential impact
  - [ ] Idea originality

---

## Stretch Goals

_Do these only if phases 0–11 are complete and polished._

- [ ] Natural language query interface ("why did the deploy fail on Tuesday?")
- [ ] Slack bot integration (standup brief posted directly to channel)
- [ ] Multi-project support (aggregate across a GitLab group)
- [ ] Agent confidence scores shown in UI
- [ ] Historical trend charts (30-day velocity, risk frequency)
- [ ] Arize integration for agent observability (opens second prize track)

---

## Notes

- Always seed MongoDB with realistic-looking test data before any demo
- Keep the human-review gate visible in the demo — it's a feature, not a limitation
- The demo GitLab project should have a few deliberately stale MRs and one broken pipeline so the risk detector has something to catch live
