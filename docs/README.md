# Runn documentation index

Start here. Humans and AI coding agents both use this page to find the right document before changing code.
Agent rules live in [AGENTS.md](../AGENTS.md); project skills for Claude Code live in [.claude/skills/](../.claude/skills/).

## Product

| Document | What it covers |
|---|---|
| [product/OVERVIEW.md](product/OVERVIEW.md) | What Runn is, main features, architecture, code layout, background jobs, deployment |
| [PLAN.md](PLAN.md) | Original product plan: roles, accounts, coach rules, the simple Runn program, predictions |
| [../README.md](../README.md) | Current feature list, scripts, configuration (the most up-to-date summary) |
| [../CHANGELOG.md](../CHANGELOG.md) | What shipped in each version |

## Feature specs

Status says how much of the spec is in the code today. Update it in the same PR that changes it.

| Spec | Status | Main code |
|---|---|---|
| [specs/training-plan-catalog.md](specs/training-plan-catalog.md) | Shipped in v0.2.0 (catalog, plan form, preview, approval, ratings, missed-session rules). Changed since (#29): only trainers and admins create plans, not runners; runners without a plan get the built-in balanced style (`balancedStyle()`). | `server/plans.ts`, `server/routes/plans.ts`, `server/planPreview.ts`, `src/pages/plans/` |
| [specs/changing-training-plan.md](specs/changing-training-plan.md) | Shipped (#26, #29): calendar plan header, Explore plans drawer, try it on, switch, trainer requests with approve / edit / decline, 48 h reminder, enforce after 7 days, trainer applies a plan. Rules as built are summarised in [PLAN.md](PLAN.md) under "Switching plans". | `server/planSwitch.ts`, `server/plans.ts`, `src/pages/runner/`, `src/pages/settings/` |
| [ADAPTIVE-COACH.md](ADAPTIVE-COACH.md) | Pilot behind server settings (allowlist, or new accounts after a set date) | `server/adaptiveCoach/`, `server/routes/adaptiveCoach.ts` |
| [AUTOMATIC-TRAINING-HISTORY.md](AUTOMATIC-TRAINING-HISTORY.md) | Design and synthetic tests; live provider import not enabled | `server/adaptiveCoach/history.ts` |
| [TRAINING-EVIDENCE-v0.1.0.md](TRAINING-EVIDENCE-v0.1.0.md) | Evidence register behind the adaptive coach rules | n/a |
| [RACE-CALENDAR.md](RACE-CALENDAR.md) | Race catalog data and refresh scripts | `src/data/`, `scripts/refresh-*.py`, `src/lib/raceCatalog.ts` |

## Integrations

| Document | Service |
|---|---|
| [SOCIAL-SIGNIN.md](SOCIAL-SIGNIN.md) | Continue with Google / Apple |
| [SUUNTO.md](SUUNTO.md) | Suunto (OAuth, webhooks) |
| [WHOOP.md](WHOOP.md) | WHOOP (OAuth, API v2) |
| [../README.md#configuration](../README.md#configuration) | Strava, Oura, Garmin, Stripe, Anthropic keys |

## Setup, deploy and release

| Document | What it covers |
|---|---|
| [product/SETUP.md](product/SETUP.md) | Accounts, tools, environment variables, outside services and data-safety rules for a new developer |
| [RELEASING.md](RELEASING.md) | Branches, PRs, changelog, semantic versions, cutting a release |
| [DEPLOY-hostinger.md](DEPLOY-hostinger.md) | Hostinger Node.js web apps (Lithuanian) |
| [DEPLOY-oracle.md](DEPLOY-oracle.md) | Linux VM / VPS with systemd and Caddy (Lithuanian) |
| [../.claude/skills/runn-shared-work/SKILL.md](../.claude/skills/runn-shared-work/SKILL.md) | How two people and their agents share branches, PRs and hot files |
| `.claude/skills/runn-deploy/SKILL.md` | Deploying and staging on the shared VPS without overwriting each other |
| [lt-translations-rewrite.md](lt-translations-rewrite.md) | Notes on the Lithuanian translation rewrite |

## Keeping docs current

- A new feature gets a spec in `docs/specs/` (kebab-case file name) and a row in the table above.
- Some specs were first written as shared Claude Docs; the copy in this repo is the one agents read. Each copied spec names its source at the top.
- When code and a spec disagree, the code is what runs. Fix whichever is wrong in the same PR and say so in the PR description.
