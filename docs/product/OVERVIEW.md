# Runn app overview

> Source: [Claude Doc](https://claude.ai/artifact/SLjjqi5GVdAswCPHVRNv8C), copied into the repo on 2026-12-19 (doc dated 2026-12-15). The repo copy is the one agents read; keep both in sync or edit here and note it in the PR.

> This overview was written on 2026-12-15. Since then Suunto, WHOOP and Oura sync, the training plan catalog (v0.2.0) and the release process landed; [README.md](../../README.md) and [CHANGELOG.md](../../CHANGELOG.md) are the most current list of features.

## What Runn is

Runn is a web app that gives runners a training plan and keeps it in step with what they actually ran, slept and recovered. Runners sync Garmin and/or Strava; trainers manage a roster of runners and their plans; an optional AI "Runn trainer" (Claude) adjusts each day and writes plans. It predicts finish times and the chance of hitting a goal race.

The app is bilingual: Lithuanian (default) and English. It runs as one Node.js process (website + API) with one SQLite database file. Source: [itsQud/runn-app](https://github.com/itsQud/runn-app), working branch `main`.

## Main features

| Area | What it does |
| --- | --- |
| Data sync | Imports activities from Garmin and Strava and merges duplicates. With Garmin, also sleep, resting HR, HRV and Body Battery (first sync 4 weeks, then last 3 days). |
| Calendar | Plan next to what was actually run. Runners mark days they can't train or want easy. |
| Send to watch | Pushes the next 6 weeks of planned workouts to Garmin Connect and the watch; re-sends only changed days. |
| Activity details | Drawer with every recorded metric charted (HR, power, pace, cadence, running dynamics), splits, laps, HR zones and the route map. |
| Recovery | Compares this morning with the runner's last 4 weeks; one tap makes today easy. Garmin only. |
| Calendar feed | Private iCalendar link for Google, Apple or Outlook calendars. |
| Trainers | Roster, plan builder and editor, adherence, fitness, goal race with predicted finish and probability. |
| Runn trainer (AI) | Daily recommendation from sleep and recovery, optional Auto mode, per-activity insights, calendar insights, AI-written plans, a daily dish on Today (nutrition). |
| Payments | Runn trainer subscription at 8.90 € a month through Stripe Checkout and billing portal. |
| Sign-in | Email and password, plus Google and Apple once their keys are set. |
| Emails | Daily update queue with a plan email (SMTP). |
| Admin | Admin page, trainer settings and translation editor for addresses in `RUNN_ADMIN_EMAILS`. |

Predictions use Jack Daniels' VDOT model adjusted for heart rate, weekly volume, long runs and plan adherence (`server/analytics/fitness.ts`). Garmin sign-in follows the open-source `garth` approach and its endpoints are unofficial, so they can change.

## Architecture

```mermaid
flowchart LR
  Browser[Web app React] --> S[Node.js server: site + /api + jobs]
  Cal[Calendar apps iCal feed] --> S
  MCP[AI assistants via Garmin MCP] --> S
  S --> DB[(SQLite runn.db)]
  S --> Garmin & Strava & Suunto/WHOOP/Oura & Anthropic & Stripe & SMTP & Google/Apple sign-in
```

The browser, calendar apps and AI assistants all talk to the same server; only the API and jobs call outside services, and each outside service is optional: without its keys, that feature is simply off.

## Tech stack and code layout

Everything is TypeScript, run directly with `tsx` on the server (no separate server build).

| Layer | Technology |
| --- | --- |
| Runtime | Node.js 24 recommended (`package.json` engines: >= 22.13); built-in `node:sqlite` |
| Web app | React 19, Tailwind CSS 4, Vite 8, hash routes, Leaflet for maps |
| API | Express 5, Zod validation, cookie sessions, scrypt passwords |
| Database | One SQLite file (`runn.db`), schema in `server/db.ts` |
| AI | `@anthropic-ai/sdk`, model `claude-opus-5-5` (`server/claude.ts`); Gemini for dish images (optional) |
| Integrations | Garmin (unofficial, garth-style sign-in), Strava OAuth, per-runner Garmin MCP server (`@modelcontextprotocol/sdk`) |
| Email | Nodemailer over SMTP |
| Tooling | ESLint 9, TypeScript 6, Node's built-in test runner |

| Folder | Contents |
| --- | --- |
| `src/pages/runner/` | Today, Calendar, Activities, Progress, onboarding, plan builder |
| `src/pages/trainer/` | Roster and runner detail |
| `src/pages/settings/`, `src/pages/admin/` | Profile, data sources, admin and translations |
| `src/components/` | Calendar, day editor, activity drawer and charts, wizards, cards |
| `src/i18n/` | `t()` helpers, LT / EN switch, Lithuanian dictionary |
| `server/routes/` | auth, OAuth, integrations, runners, AI coach, Runn trainer, calendar feed, admin |
| `server/analytics/` | Plan matching, VDOT fitness, race and goal prediction, plan generators |
| `server/garmin/` | Garmin sign-in, API client, workouts, MCP server |
| `server/*.ts` | Activities, wellness, Runn trainer, subscription, daily update, nutrition, email, backup |
| `deploy/oracle/` | VM setup script, systemd unit, Caddyfile, update script |

## Background jobs and data

Three jobs start inside the server process (`server/index.ts`), so a restart brings them back with no cron needed.

| Job | When | What |
| --- | --- | --- |
| Daily update | From `RUNN_DAILY_HOUR` (default 7:00, `RUNN_TZ` default Europe/Vilnius) | Queue of runners: Auto mode first, then other Runn trainer users, then anyone with Garmin or Strava. Syncs, runs the daily recommendation, sends the plan email. |
| Nutrition | Checked every minute | Writes today's dish 10 minutes after the morning data arrives. |
| Backup | 1 minute after start, then every 24 h | Copies the database to `RUNN_DATA_DIR/backups`, keeps the newest 14. |

All data lives in `runn.db`: in `server/.data/` locally (git-ignored), in `RUNN_DATA_DIR` in production. Garmin and Strava tokens are stored there; Garmin passwords are never stored. Demo accounts `demo-coach@demo.com` and `demo-user@demo.com` (password `demo`) are created on start when missing.

## Deployment

Production is `npm run build` then `npm start`: one Node process serves the built site and the API on `PORT`. The repo documents two ways to host it, both deploying the branch `main`.

| Option | How | Guide |
| --- | --- | --- |
| Hostinger Node.js web apps | hPanel imports the GitHub repo; env vars set in hPanel; data folder outside the app folder | [docs/DEPLOY-hostinger.md](../../docs/DEPLOY-hostinger.md) |
| Linux VM (Oracle Always Free) | `deploy/oracle/setup.sh` installs Node 24 and Caddy (HTTPS), runs Runn as a systemd service; `update.sh` pulls, rebuilds and restarts | [docs/DEPLOY-oracle.md](../../docs/DEPLOY-oracle.md) |

The VM scripts also suit a Hostinger VPS (Ubuntu, systemd, Caddy). Per the owner, the app is moving to a Hostinger VPS while the live site still runs on the old setup; that migration is not yet written up in the repo.


## Further reading in the repo

- [README.md](../../README.md): features, scripts, configuration
- [docs/PLAN.md](../../docs/PLAN.md): product plan and core rules
- [docs/SOCIAL-SIGNIN.md](../../docs/SOCIAL-SIGNIN.md): Google and Apple sign-in setup
- [.env.example](../../.env.example): every optional setting
- Deployment guides (Lithuanian): see Deployment above
