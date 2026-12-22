# Runn: guide for AI coding agents

Read this file before you change anything in this repo. It applies to every agent (Claude Code, Codex, Cursor, Copilot and others) and to humans who want the short version.

## 1. Read the right docs first

1. [docs/README.md](docs/README.md) is the index of every spec and product doc, with the status of each spec and the code it maps to.
2. If your task touches a feature that has a spec in `docs/specs/`, read that spec before you write code. Follow its rules, names and phasing. Do not build a later phase unless the task asks for it.
3. For the big picture: [docs/product/OVERVIEW.md](docs/product/OVERVIEW.md) (what Runn is, architecture, code layout) and [README.md](README.md) (current features and configuration).
4. For how we work: [docs/RELEASING.md](docs/RELEASING.md).

If a spec and the code disagree, the code is what runs. Point out the mismatch in your answer or PR, and fix whichever side is wrong only when that is part of the task.

## 2. What Runn is, in five lines

- A web app for runners and their trainers: training plan calendar, synced activities (Garmin, Strava, Suunto, WHOOP, Oura), sleep and recovery, goal-race predictions.
- The **Runn trainer** is the paid AI coach (Claude via `server/claude.ts`, one server-side key). It writes plans from a **training plan catalog**: a plan is a training *style*, never a schedule; goal, dates, days and level come from the runner.
- Roles: runner, trainer (human coach, linked by invite code), admin (`RUNN_ADMIN_EMAILS`).
- Lithuanian is the default language; English is the second.
- One Node.js process (Express 5 API + Vite/React 19 site) and one SQLite file via built-in `node:sqlite`. No ORM, no Docker.

## 3. Code map

| Area | Where |
|---|---|
| SQLite schema (all tables, migrations inline) | `server/db.ts` |
| HTTP routes | `server/routes/*.ts` |
| Auth, sessions, access rules (`HttpError`, `isAdmin`) | `server/auth.ts` |
| Training plan catalog and switching | `server/plans.ts`, `server/planSwitch.ts`, `server/routes/plans.ts`, `server/planPreview.ts`, `src/pages/plans/` |
| AI plan writing and Runn trainer | `server/aiCoach.ts`, `server/runnTrainer.ts`, `server/claude.ts` |
| Plan matching, fitness (VDOT), predictions, simple plan generator | `server/analytics/` |
| Integrations | `server/garmin/`, `server/strava.ts`, `server/suunto.ts`, `server/whoop.ts`, `server/oura.ts`, `server/activities.ts` |
| Adaptive coach (gated by server settings) | `server/adaptiveCoach/` |
| Web pages | `src/pages/` (runner, trainer, settings, admin, plans, landing) |
| Shared UI | `src/components/` |
| Translations | `src/i18n/lt.ts` (web), `server/lt.ts` (server) |

## 4. Rules

**Translations.** Every user-visible string goes through `t()` or `tn()`. The English text is the key; add the Lithuanian text to `src/i18n/lt.ts` (web) or `server/lt.ts` (server) in the same change. `npm run i18n:check` must pass; CI runs it.

**Database.** Schema changes go in `server/db.ts` as `CREATE TABLE IF NOT EXISTS` or additive `ALTER TABLE` steps that are safe on an existing production database. Never drop or rewrite user data in a migration.

**Data safety.** Never commit `.env.local`, keys or anything from `server/.data/`. Do not touch `RUNN_RESET_ACCOUNTS` behaviour. Garmin passwords are never stored, only tokens.

**AI calls.** All Claude calls go through `server/claude.ts` (model constant `AI_MODEL`). Do not add another client or put a key in the browser.

**Integrations.** Each outside service is optional: without its keys the feature turns off quietly. Keep it that way.

**Adaptive coach.** It is gated by server settings with its own privacy rules in [docs/ADAPTIVE-COACH.md](docs/ADAPTIVE-COACH.md). Read that file before touching `server/adaptiveCoach/`; never wire it to provider data or to the calendar.

**Tests.** Server tests use Node's built-in runner. A new `*.test.ts` file must be added to the `test:server` script in `package.json`, or it will not run.

## 5. Working alongside other people's agents

Two people (Paulius and Ignas) and their agents change this repo and deploy to the same server at once. Before you touch branches or pull requests, follow `.claude/skills/runn-shared-work/SKILL.md`; before you deploy, stage or change anything on the server, follow `.claude/skills/runn-deploy/SKILL.md`. In short:

- Branch from the latest `main`; check open PRs for overlap first; open a draft PR early; merge `main` in, never force-push a shared branch.
- Keep edits to hot files (`server/db.ts`, `lt.ts`, `CHANGELOG.md`, `package.json` tests) small and additive; on conflict keep both sides.
- Live is `runn.service` running `/opt/runn` on `main`. Never repoint it with a systemd drop-in or check out another branch there.
- Test unmerged work as a separate `runn-stage-<name>` unit with its own port and database. Deploy only with `deploy/oracle/update.sh` (lock + log in `/var/lib/runn/deploy.log`), and only when your user asked for it.
- Never merge or approve a PR unless your own user asks for that PR.

## 6. Before you open a pull request

```bash
npm run build         # typecheck + production build
npm run test:server   # server tests (in-memory DB)
npm run lint
npm run i18n:check
```

- Work on a branch, never on `main`. Open a PR; CI runs build, tests and the translation check.
- Add a line to `CHANGELOG.md` under `## [Unreleased]` when users will notice the change. Write it for a user, not about code.
- If you implement part of a spec, update its status row in [docs/README.md](docs/README.md).
- Do not bump the version in `package.json`; the release script does that.

## 7. Running it

Node.js 22.13+ (24 recommended). `npm install`, then `npm run dev` (web on :5173, API on :8787). Demo sign-ins: `demo-coach@demo.com` and `demo-user@demo.com`, password `demo`. Details: [docs/product/SETUP.md](docs/product/SETUP.md).
