# ForgeFlow 🚀

> **Autonomous engineering intelligence for GitLab teams.**
> ForgeFlow monitors your repos, understands your team's velocity, detects risks before they become problems, and takes action — not just reports.

---

## What is ForgeFlow?

Engineering managers and developers spend 3+ hours daily just _reading_ — PRs, pipelines, issues, comments. ForgeFlow reads everything, reasons over it, and surfaces only what needs a human decision.

Built on **Gemini** via **Google Cloud Agent Builder**, integrated with **GitLab MCP**, and powered by **MongoDB Atlas** vector memory — ForgeFlow is an always-on intelligence layer for your engineering workflow.

---

## Key Features

### 🌅 Morning Standup Agent

Automatically scans all MRs opened/merged since yesterday, identifies pipeline failures and the breaking commit, checks overdue issues and blocked team members, and generates a concise written standup briefing — before your first coffee.

### ⚠️ Risk Detection Agent

Monitors PRs that have been open too long without review, detects recurring pipeline failure patterns, flags issues assigned to inactive team members, and proactively comments on stale MRs with a nudge to unblock.

### 📊 Sprint Health Agent

Tracks issue velocity vs. milestone deadline, predicts sprint completion probability, recommends issues to descope when behind, and posts a weekly health report to the team.

### 🔍 Code Review Assistant

When a new MR opens, automatically summarises what changed and why, links related issues and past MRs for context, and suggests the best reviewers based on file ownership history.

---

## Tech Stack

| Layer                  | Technology                            |
| ---------------------- | ------------------------------------- |
| Agent brain            | Gemini via Google Cloud Agent Builder |
| GitLab integration     | GitLab MCP server                     |
| Memory & vector search | MongoDB Atlas                         |
| Frontend dashboard     | Next.js + React                       |
| Hosting                | Google Cloud Run                      |

---

## Architecture Overview

```
┌─────────────────────────────────────────────────┐
│               Output Interfaces                 │
│  Dashboard · Standup Brief · Alerts · Actions   │
└────────────────────┬────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────┐
│         Agent Intelligence Layer                │
│  Standup · Risk · Sprint · Code Review agents   │
│  ── Orchestrator (Cloud Agent Builder) ──       │
│  ── Memory (MongoDB Atlas Vector Search) ──     │
└────────────────────┬────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────┐
│               Data Sources                      │
│  GitLab MCP · Git history · CI/CD · Activity    │
└─────────────────────────────────────────────────┘
```

---

## Getting Started

See [DOCUMENTATION.md](./DOCUMENTATION.md) for full setup and configuration instructions.

See [TODO.md](./TODO.md) for the current build phases and progress tracking.

---

## Hackathon Submission

This project is submitted to the **Building Agents for Real-World Challenges** hackathon under the **GitLab track**.

- Partner: GitLab (MCP server integration)
- Secondary: MongoDB Atlas (vector memory)
- Agent platform: Google Cloud Agent Builder + Gemini

---

## License

MIT License — see [LICENSE](./LICENSE) for details.
