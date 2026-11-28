# Runn

Training plans for runners and their trainers, with Garmin + Strava sync and goal-race predictions.
The product plan behind it is in [docs/PLAN.md](docs/PLAN.md).

- **Runners** connect Garmin and/or Strava, see their plan in a calendar next to what they actually ran, and mark days they can't train or want to keep easy.
- **No trainer?** Runners can switch on the **Runn coach**. The free, built-in **Simple Runn program** turns their last six weeks into the next block; an optional **AI coach** (Claude, about $0.10–0.30 a plan on your Anthropic account) can write it instead. Either way the runner reviews the plan before it goes into the calendar.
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

Demo sign-ins: `demo@demo.com` (trainer) and `demo-alex@example.com`, `demo-jamie@example.com`, `demo-sam@example.com` (runners). The password for all of them is in `server/seed.ts`. Re-running the seed only replaces demo accounts.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Web app (Vite) and API (Express, auto-restarts) together |
| `npm run seed` | Creates or refreshes the demo accounts |
| `npm run test:server` | Tests for plan matching, fitness, predictions and the plan generator |
| `npm run build` | Typecheck and production build of the web app |
| `npm run lint` | ESLint |
| `npm run i18n:check` | Lists texts missing from the Lithuanian dictionaries |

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
  aiCoach.ts             Runn coach: AI coach (Claude) + Simple program entry, safety rules
  analytics/             plan matching, VDOT fitness, race + goal prediction, plan generators (incl. simpleCoach.ts)
  garmin/                Garmin sign-in, API client, per-runner MCP server
```

## Configuration

Everything works without configuration. Optional `.env.local` (see `.env.example`):

- `STRAVA_CLIENT_ID` / `STRAVA_CLIENT_SECRET`: Strava app keys (they can also be entered once in the Strava connect window).
- `ANTHROPIC_API_KEY`: optional, for the AI coach (it can also be entered once in Settings → Coach). The Simple Runn program needs nothing.
- `APP_ORIGIN`: public URL of the web app (OAuth redirect + MCP URL), default `http://localhost:5173`.

## Notes

- Garmin has no public sign-in for individual apps; Runn signs in the way the Garmin Connect app does (following the open-source `garth` library). Passwords are never stored, only tokens.
- Predictions are estimates (Jack Daniels' VDOT model, adjusted for heart rate, weekly volume, long runs and plan adherence). See `server/analytics/fitness.ts`.
