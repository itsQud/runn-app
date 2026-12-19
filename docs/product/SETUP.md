# Runn prerequisites and setup

> Source: [Claude Doc](https://claude.ai/artifact/GX8qB84g12JvStu6UT1NYL), copied into the repo on 2026-12-19 (doc dated 2026-12-15). The repo copy is the one agents read; keep both in sync or edit here and note it in the PR.

A new developer needs Node.js 24, Git, access to the GitHub repo and, for AI features, an Anthropic API key. Everything else is optional and switches on when its keys are set.

## Access and accounts

The owner grants these; the newcomer only needs their own GitHub account to start.

| What | Needed for | Who sets it up |
| --- | --- | --- |
| GitHub collaborator on `itsQud/runn-app` (private) | Reading and pushing code | Owner: repo Settings, Collaborators |
| Anthropic API key (+ workspace ID for a personal key) | Every Runn trainer (AI) feature | Owner shares a dev key, or the developer uses their own |
| Garmin Connect account with a watch | Testing sync, sleep and recovery, watch push | Developer's own account |
| Strava account | Testing Strava sync | Developer's own account |
| Hosting access (Hostinger hPanel or VPS SSH) | Deploying | Owner, only if the developer will deploy |
| Stripe, Google Cloud, Apple Developer | Payments and social sign-in | Owner; not needed for local work |

Local work needs no paid accounts: demo accounts `demo-coach@demo.com` and `demo-user@demo.com` (password `demo`) exist on every start.

## Tools and running it locally

Install Node.js 24 (the repo needs at least 22.13 for built-in SQLite; both deploy guides use 24), npm (comes with Node) and Git. No database server, Docker or Python is needed.

```bash
git clone https://github.com/itsQud/runn-app.git
cd runn-app
git checkout main
npm install
cp .env.example .env.local   # then fill in what you need
npm run dev                  # web on http://localhost:5173, API on :8787
```

| Command | Use |
| --- | --- |
| `npm run seed` | Demo trainer with three runners and ten weeks of history |
| `npm run seed -- --reset` | Deletes every local account, keeps only the two demo ones |
| `npm run test:server` | Server tests (in-memory database) |
| `npm run lint` | ESLint |
| `npm run build` | Typecheck and production build |
| `npm run i18n:check` | Texts missing from the Lithuanian dictionary |

The server reads `.env.local` from the repo root on start. Local data lives in `server/.data/runn.db`; delete that folder for a clean start.

## Environment variables

Locally they go in `.env.local`; in production in the host's environment settings (Hostinger hPanel) or `/etc/runn.env` on a VM. Never commit them. Rows marked "not in .env.example" are read by the code but missing from the template.

| Variable | Required for production? | What it does |
| --- | --- | --- |
| `APP_ORIGIN` | Yes | Public URL, no trailing slash; used for OAuth redirects and the MCP URL. Default `http://localhost:5173` |
| `RUNN_DATA_DIR` | Yes | Folder for `runn.db` and `backups/`, outside the app folder |
| `ANTHROPIC_API_KEY` | Yes, for AI | The app's one key for all Runn trainer features |
| `ANTHROPIC_WORKSPACE_ID` | Only with a personal key | `wrkspc_...` for a key not scoped to a workspace |
| `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET` | Yes, to sell the subscription | Production refuses subscriptions without them |
| `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` | Optional | Strava app keys (can also be entered in the connect wizard) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional | Continue with Google |
| `APPLE_SERVICES_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY_FILE` or `APPLE_PRIVATE_KEY` | Optional | Continue with Apple (https only) |
| `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Optional; not in .env.example | Plan emails from the daily update |
| `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL` | Optional; not in .env.example | Images for the daily dish |
| `RUNN_ADMIN_EMAILS` | Optional; not in .env.example | Comma-separated admin accounts |
| `RUNN_DAILY_HOUR` (7), `RUNN_TZ` (Europe/Vilnius), `RUNN_DAILY_WORKERS` (2), `RUNN_DAILY_GAP_MS` (3000) | Optional; not in .env.example | Daily update timing and pace |
| `RUNN_VISIT_SALT` | Optional; not in .env.example | Salt for anonymous visit counting |
| `RUNN_DEMO_TRAINER` | Optional | Gives public demo accounts the Runn trainer (spends credit) |
| `RUNN_TRAINER_FREE` | Testing only | Everyone gets the Runn trainer free; remove when payments start |
| `RUNN_RESET_ACCOUNTS` | Use with care | A new value deletes every account once on start (after a backup) |
| `PORT`, `API_PORT` | Set by host / default 8787 | Server port |

## Outside services and their URLs

Each service needs the app's public address registered on its side. Replace `example.lt` with the real domain.

| Service | Where | What to set |
| --- | --- | --- |
| Anthropic | console.anthropic.com | API key (and workspace ID); watch spend there |
| Strava | strava.com/settings/api | Authorization Callback Domain = `example.lt` |
| Google | console.cloud.google.com, Credentials | OAuth client (Web application); redirect URI `https://example.lt/api/auth/oauth/google/callback` |
| Apple | developer.apple.com | Services ID + Sign in with Apple key (.p8); return URL `https://example.lt/api/auth/oauth/apple/callback` |
| Stripe | Developers, Webhooks | Endpoint `https://example.lt/api/stripe/webhook`; events `checkout.session.completed`, `customer.subscription.created`, `.updated`, `.deleted` |
| Garmin | none | No developer key: runners sign in with their own Garmin account; endpoints are unofficial |
| SMTP, Gemini | your mail provider, Google AI | Keys only, no callback URL |

For local Google sign-in use `http://localhost:5173/api/auth/oauth/google/callback`. Apple works only over https. Full steps: [docs/SOCIAL-SIGNIN.md](../../docs/SOCIAL-SIGNIN.md).

## Deploying and house rules

Production runs `npm install`, `npm run build`, then `npm start` (sets `NODE_ENV=production`) from the working branch `main`.

- **Hostinger Node.js web apps:** follow [docs/DEPLOY-hostinger.md](../../docs/DEPLOY-hostinger.md).
- **A Linux VM or VPS (Ubuntu):** `deploy/oracle/setup.sh <domain>` once, then `bash /opt/runn/deploy/oracle/update.sh` after each push; logs with `journalctl -u runn -f`. Guide: [docs/DEPLOY-oracle.md](../../docs/DEPLOY-oracle.md). Needs a domain A record, ports 80 and 443 open, and a read-only GitHub deploy key on the server.
- The move to a Hostinger VPS is in progress and not yet written up in the repo; ask the owner which host is live before deploying.

Rules that protect data:

- [ ] Keep `RUNN_DATA_DIR` outside the app folder, or a redeploy can wipe the database.
- [ ] Download a backup from `RUNN_DATA_DIR/backups` weekly; the server keeps only 14.
- [ ] Never commit `.env.local` or keys.
- [ ] Don't change `RUNN_RESET_ACCOUNTS` on production unless you mean to delete every account.
- [ ] Keep the Runn trainer off for public demo accounts unless spend is watched (`RUNN_DEMO_TRAINER`).
- [ ] Run `npm run test:server`, `npm run lint` and `npm run build` before pushing.

The deploy guides are in Lithuanian.
