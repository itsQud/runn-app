# Runn

Training plans for runners and their trainers, with Garmin, Suunto, Strava and WHOOP sync and goal-race predictions.
The product plan behind it is in [docs/PLAN.md](docs/PLAN.md). All specs and product docs are indexed in [docs/README.md](docs/README.md); AI coding agents start at [AGENTS.md](AGENTS.md). Versions, changelog and how we work together: [docs/RELEASING.md](docs/RELEASING.md) and [CHANGELOG.md](CHANGELOG.md).

- **Runners** connect Garmin and/or Strava, see their plan in a calendar next to what they actually ran, and mark days they can't train or want to keep easy. With Garmin connected they can **send the next 6 weeks of planned workouts to Garmin Connect and their watch**; the Calendar shows what changed since the last send (new, changed, removed) and re-sends only those days.
- **Activity details:** click any activity for a side drawer with every recorded data point charted — heart rate, running power, pace, cadence, elevation, ground contact time, vertical oscillation, stride length, respiration and any other metric Garmin or Strava provides — on a shared cursor, plus km splits, device laps, heart-rate zones and the route.
- **Suunto:** runners sign in with Suunto in Settings → Data sources; workouts, sleep and Resources are imported on sync and pushed by Suunto's webhooks as soon as the watch syncs. Needs Suunto partner access and keys on the server: step by step in [docs/SUUNTO.md](docs/SUUNTO.md).
- **Sleep and recovery:** with Garmin connected, each sync also imports sleep (time, stages, score), resting heart rate, HRV and Body Battery (first sync: 4 weeks, then the last 3 days). Runn compares this morning with the runner's own last four weeks; when they're not recovered, the runner and trainer both see why, the runner can make today easy in one tap, and the next Runn trainer plan starts easier. Without Garmin connected (demo accounts included) none of this is shown or used. These Garmin endpoints are unofficial, so they can change.
- **WHOOP:** runners connect WHOOP in Settings → Data sources (a WHOOP sign-in, no password in Runn). Each sync imports WHOOP workouts plus sleep, resting heart rate, HRV, recovery % and day strain through WHOOP's official API (first sync: 4 weeks of mornings and about 4 months of workouts). Recovery below 34 % (WHOOP's red) counts towards "not recovered". With Garmin connected too, Garmin's sleep and HRV numbers are kept and WHOOP adds recovery and strain; the same workout from both is shown once. Setup: [docs/WHOOP.md](docs/WHOOP.md).
- **Oura Ring:** Settings → Data sources → Oura Ring (OAuth, Oura API v2). Each sync imports sleep (time, stages, score), the night's lowest heart rate, HRV, the Oura readiness score and body temperature deviation (first sync: 4 weeks, then the last 3 days), plus Oura workouts as activities (merged with the same workout from another service, which wins). With Garmin or WHOOP connected too, their sleep and HRV numbers are kept and Oura adds readiness and temperature. Readiness under 60 or a temperature 0.8 °C above normal counts against recovery.
- **Google Calendar:** Settings → Data sources creates a private calendar link (iCalendar) that Google Calendar, Apple Calendar or Outlook subscribe to; plan changes appear there by themselves. Google fetches the link from its servers, so it works once the app is online.
- **Sign in** with email and password, or **Continue with Google / Apple** (once their keys are configured: step by step in `docs/SOCIAL-SIGNIN.md`).
- **Two ways to get training** (chosen right after a runner signs up, changeable in Settings → Profile & coach): a **personal trainer** (invite code), and/or the **Runn trainer**, a subscription for **8.90 € a month** that works on its own or next to a personal trainer. The Runn trainer runs on one Anthropic account for the whole app (`ANTHROPIC_API_KEY` on the server); runners never add keys. It:
  - reads last night's sleep and recovery every morning and **recommends the day** (keep, easier, shorter, rest, or move the session). In **Auto mode** it changes today's session by itself, without approval; the runner and their trainer see the change and can undo it. A morning job (6:00–12:00) syncs Garmin and runs this for Auto mode runners.
  - **analyses every activity** from every recorded data point (pace, heart-rate drift and decoupling, zones, power, cadence, running dynamics, splits, laps) and shows insights and recommendations at the top of the activity drawer.
  - shows **calendar insights** for any runner, whoever writes the plan: the last three months, last week, recent days with sleep, and the next two weeks.
  - **writes the training plan** from past performance for runners without a personal trainer (the runner approves it first).
- **Payments:** Stripe Checkout when `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID` and `STRIPE_WEBHOOK_SECRET` are set (webhook: `POST /api/stripe/webhook`, events `checkout.session.completed` and `customer.subscription.*`; cancelling goes through Stripe's billing portal). Without Stripe, a development server activates the subscription with a test switch; production refuses. Demo runners always have the Runn trainer.
- **Trainers** manage a roster: they build and edit each runner's plan, see plan adherence and fitness, and set a goal race. The app predicts the finish time and how likely the goal is.

- **Languages:** Lithuanian (default) and English. Switch with LT | EN in the top bar (on phones: in the account menu); the choice is saved to the account, and the server answers in it too (errors, predictions, generated plans, coach texts).

## Run it

Requires Node.js 22.5+ (uses the built-in SQLite).

```bash
npm install
npm run dev        # web app on http://localhost:5173 + API on :8787
```

Optional demo data (a trainer with three runners and ten weeks of history):

```bash
npm run seed
```

Demo sign-ins: `demo-coach@demo.com` (trainer) and `demo-user@demo.com` (their runner), password `demo`. The server creates them on start when they are missing. `npm run seed` recreates them; `npm run seed -- --reset` deletes every account first and leaves only these two. On a server without a shell, set `RUNN_RESET_ACCOUNTS` to a new value (e.g. today's date) and restart: it does the same once per value, after copying the database to `backups/`.

## Going public

`npm run build` then `npm start` runs everything from one Node process (site + API) on `PORT`. Step-by-step for Hostinger Node.js web apps: [docs/DEPLOY-hostinger.md](docs/DEPLOY-hostinger.md). Set `RUNN_DATA_DIR` outside the app folder; the server writes a daily backup to `RUNN_DATA_DIR/backups` (14 kept).

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Web app (Vite) and API (Express, auto-restarts) together |
| `npm run seed` | Creates or refreshes the demo accounts |
| `npm run test:server` | Tests for plan matching, fitness, predictions and the plan generator |
| `npm run build` | Typecheck and production build of the web app |
| `npm run lint` | ESLint |
| `npm run i18n:check` | Lists texts missing from the Lithuanian dictionaries |
| `npm run release:patch` / `release:minor` / `release:major` | Cuts a release: version, changelog, tag ([docs/RELEASING.md](docs/RELEASING.md)) |

## How it fits together

```
src/                     React + Tailwind web app (hash routes)
  auth/                  session context (sign in / sign up / me)
  i18n/                  t()/tn() helpers, LT | EN switch, Lithuanian dictionary (lt.ts)
  pages/runner/          Today, Calendar, Activities, Progress
  pages/trainer/         Roster, Runner detail (plan, progress, activities)
  pages/settings/        Profile & trainer link, Data sources (Garmin/Strava wizards)
  components/runner/     calendar, day editor, plan builder, goal card, activity list
server/                  Express API
  db.ts                  SQLite schema (server/.data/runn.db, git-ignored)
  i18n.ts, lt.ts         per-request language (X-Runn-Lang header) and Lithuanian server texts
  auth.ts                scrypt passwords, cookie sessions, access rules
  routes/                auth, integrations (Garmin, Strava, MCP), runners (plan, availability, goal, insights)
  activities.ts          import from Garmin/Strava, merge duplicates across services
  aiCoach.ts             Runn trainer plans (Claude) + safety rules
  runnTrainer.ts         Runn trainer: activity insights, daily recommendation + Auto mode, calendar insights
  subscription.ts        8.90 €/month subscription (Stripe Checkout + webhook, test mode)
  claude.ts              the one server-side Claude client
  analytics/             plan matching, VDOT fitness, race + goal prediction, plan generators (incl. simpleCoach.ts)
  garmin/                Garmin sign-in, API client, per-runner MCP server
  suunto.ts              Suunto sign-in (OAuth), API client; suuntoWebhook.ts receives Suunto's pushes
```

## Configuration

Everything works without configuration. Optional `.env.local` (see `.env.example`):

- `STRAVA_CLIENT_ID` / `STRAVA_CLIENT_SECRET`: Strava app keys (they can also be entered once in the Strava connect window).
- `SUUNTO_CLIENT_ID`, `SUUNTO_CLIENT_SECRET`, `SUUNTO_SUBSCRIPTION_KEY`, `SUUNTO_WEBHOOK_SECRET`: turn on Suunto (see `docs/SUUNTO.md`).
- `OURA_CLIENT_ID` / `OURA_CLIENT_SECRET`: Oura app keys (they can also be entered once in the Oura connect window). Register an application at developer.ouraring.com/applications with the redirect URI `{APP_ORIGIN}/api/oura/callback` and the scopes Email, Personal, Daily and Workout. Oura limits a new application to 10 users until it approves the app.
- `WHOOP_CLIENT_ID` / `WHOOP_CLIENT_SECRET`: the app's WHOOP developer app ([docs/WHOOP.md](docs/WHOOP.md)). Without them the WHOOP card says it isn't set up yet.
- `ANTHROPIC_API_KEY`: the app's own Anthropic key for every Runn trainer feature (put it in `.env.local`). Without it those features answer "not available".
- `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`: the subscription payments (see above).
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`: turns on “Continue with Google”. Create an OAuth client of type *Web application* in Google Cloud Console and add the redirect URI `{APP_ORIGIN}/api/auth/oauth/google/callback` (for local use: `http://localhost:5173/api/auth/oauth/google/callback`).
- `APPLE_SERVICES_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY_FILE` (or `APPLE_PRIVATE_KEY`): turns on “Continue with Apple”. Needs an Apple Developer account: a Services ID with Sign in with Apple, a key (.p8) for it, and the return URL `{APP_ORIGIN}/api/auth/oauth/apple/callback`. Apple only accepts https domains, so it works once the app is online (or through an https tunnel), not on plain localhost.
- `APP_ORIGIN`: public URL of the web app (OAuth redirect + MCP URL), default `http://localhost:5173`.

## Notes

- Garmin has no public sign-in for individual apps; Runn signs in the way the Garmin Connect app does (following the open-source `garth` library). Passwords are never stored, only tokens.
- Predictions are estimates (Jack Daniels' VDOT model, adjusted for heart rate, weekly volume, long runs and plan adherence). See `server/analytics/fitness.ts`.
