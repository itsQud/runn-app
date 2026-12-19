# Runn: product plan

## 1. The idea in one paragraph

Runn connects **runners** with their **trainers**. Runners bring their training data in automatically from Garmin and Strava, see their plan in a calendar, and tell their trainer when they can't train or need an easy day. Trainers manage a roster of runners: they write each runner's plan, see how well it's being followed and how the runner is performing, and set long-term goals such as "Vilnius Marathon in 3:30". The app combines everything it knows to predict whether the runner will hit that goal, and explains why.

## 2. Where the app was (before this rebuild)

| Area | State |
|---|---|
| Accounts | None. A Runner/Trainer toggle in the top bar faked the role. |
| Data | One shared JSON file, one runner, one Garmin + one Strava connection. |
| Dashboard | Static mock-up (hard-coded "Thursday, Oct 24", fake workouts, fake approvals). |
| Training plan | A hard-coded weekly template on the server. Trainers couldn't edit anything. |
| Activities | Fetched live from Garmin/Strava every time, never stored. No history, no trends. |
| Trainer features | None. |
| Goals / predictions | None. |
| Mobile | Side menu hidden on phones with no alternative navigation. |

What works and stays: the design language (Lexend/Manrope, blue/green palette), the Garmin sign-in + MCP server, Strava OAuth, the Connect wizards, activity merging across sources.

## 3. Who uses it and what they need

### Runner
1. **Connect** Garmin and/or Strava once (wizards already built).
2. **See today**: what's planned today, how this week is going.
3. **Calendar**: month view of planned workouts, with what they actually did next to it.
4. **Tell the trainer** about days they **can't train** or want a **low-intensity day**, with an optional note.
5. **See progress**: how well they follow the plan, fitness trend, goal prediction.
6. **Join a trainer** with an invite code.

### Trainer
1. **Roster**: all their runners at a glance: plan adherence, weekly volume, goal outlook, alerts (missed sessions, upcoming unavailable days).
2. **Runner detail**: the runner's calendar where the trainer **creates and edits workouts**, sees availability flags, and actual activities.
3. **Generate a plan** toward the goal (base → build → peak → taper), then tweak it day by day. The generator respects days marked "can't train" and turns "low" days into easy runs.
4. **Insights**: adherence by week, planned vs actual volume, fitness trend, race-time predictions.
5. **Goal**: set race, date, distance and target time; see the predicted finish and the probability of making it, with the reasons.
6. **Invite runners** with a personal invite code.

## 4. Core concepts and rules

### Accounts
- Email + password sign-up with a role (runner or trainer). Passwords hashed with scrypt; HTTP-only session cookie.
- A runner has at most one trainer. A trainer has a permanent **invite code**; the runner enters it in Settings → Coach.
- A trainer can only see and edit runners linked to them.
- A runner without a trainer can coach themselves or switch on the **Runn coach** (Settings → Coach). Joining a human trainer turns it off.

### Runn coach
The runner asks for a block (2–12 weeks, training days per week, long-run day, favourite speed work) and picks who writes it. Either way the plan is a **draft** until the runner approves it; approving replaces planned workouts in that window. The runner can re-plan any time from their latest runs.

**Simple Runn program (free, built in, no key, no network)** — `server/analytics/simpleCoach.ts`
- Start volume = recent reality: 6-week average weighted toward the last two weeks. After a quiet fortnight it eases back in; brand-new runners start at ~3.5 km per run.
- Growth per week from plan adherence: under 60% → hold steady (and 10% lighter), 60–80% → +5%, above 80% → +8%. Every 4th week is 25% lighter.
- Long run starts from the recent longest run and grows 1.5 km a week up to a cap (32 km marathon, 21 half, 16 10K). Goal races get a taper, race-pace sessions and the race on its date.
- One speed session a week in the runner's favourite style (intervals, sprints, hills, tempo or mixed), two at 5+ days when adherence is good. Never two hard days in a row.
- Paces from current fitness (VDOT); effort cues when there is no fitness estimate.
- Can't-train days stay free (a long run or speed session moves to a free day nearby); low days become short recovery runs. Every change is listed.

**AI coach (optional)**
- The runner asks for a block (2–12 weeks, training days per week, long-run day, a free-text note). The server sends Claude (`claude-opus-5-5`) the runner's last 6 weeks: runs, weekly planned vs actual, plan adherence, fitness (VDOT) with training paces, the goal and the app's prediction, and every plan date with the runner's availability marks.
- Claude returns a structured plan (assessment, message to the runner, week focus, workouts). The server then enforces hard rules: dates inside the window, nothing on "can't train" days, only short recovery runs on "low" days, "race" only on race day, distances and paces within sane limits. Every change it makes is listed for the runner.
- The plan is a **draft** until the runner approves it; approving replaces planned workouts in that window. The runner can re-plan any time from their latest runs.
- Needs an Anthropic API key with billing: `ANTHROPIC_API_KEY` in `.env.local`, or entered once in the app (kept on the server, never sent back to the browser). A plan costs roughly $0.10–0.30 (Opus 5.5 at $4 / $20 per million tokens); the actual cost is shown on each AI plan. With no credit on the account the runner gets a plain explanation, a billing link and a one-click switch to the free program.

### Switching plans (server/planSwitch.ts)
- The Calendar shows the runner's plan (name, author, "week 3 of 8") and **Explore plans**: every approved catalog plan, those that fit the goal first. Settings → Trainer opens the same flow.
- **Try it on**: the Runn trainer writes the runner's next weeks (4–8, from the wizard answers) in the chosen plan, starting next Monday or tomorrow. It is a normal draft, shown next to what the calendar holds now. Nothing changes until the switch.
- **No personal trainer**: Switch plan replaces planned sessions from the start date (never the past) and sends the changed days to Garmin.
- **With a personal trainer**: the runner asks them, with an optional note. The trainer approves, approves with edits (type, title, distance, removing days) or declines with a required reason. One open request per runner; a new one replaces the old. Both get an email after 48 hours without an answer; after 7 days the runner may **Switch anyway** (the trainer is told). No switch anyway after a decline.
- **Trainer applies a plan**: from a runner's Calendar tab, same try-on, no approval needed. Open requests are listed at the top of the roster.
- Every applied plan is kept in `plan_assignments` (who applied it, how, which version); requests live in `plan_requests`. Leaving or changing trainer cancels an open request.

### Planned workout (one per runner per day)
`kind`: easy · long · tempo · intervals · recovery · race · rest. Optional target distance, target duration, target pace, and notes for the runner.

### Availability (set by the runner, per day)
- **Can't train**: planned workout is *excused*, not counted against adherence; shown in red to the trainer.
- **Low intensity**: shown in amber; the trainer should make it easy. The generator turns these into easy runs.

### Matching activities to the plan (per day)
| Planned | What happened | Status |
|---|---|---|
| Run workout | Run within ±20% of target distance (or time) | **Completed** |
| Run workout | Run outside that range | **Partial** |
| Run workout | No run | **Missed** (or **Excused** if the day was marked can't train) |
| Rest / nothing | Run | **Unplanned** |
| Rest | No run | **Rest** |

**Adherence** = (completed + ½ × partial) ÷ (planned run days − excused days), over a period. Today and future days don't count.

### Fitness and predictions (explained in the app)
1. **Fitness score (VDOT)** from recent runs (Jack Daniels' formulas). For each run of 20+ minutes in the last 6 weeks: oxygen cost of the pace ÷ estimated effort. Effort comes from heart rate as a share of the runner's max HR (Swain's formula) when HR exists; without HR, only the fastest efforts count. The score is the median of the best estimates, so one odd run can't swing it.
2. **Race prediction** for 5K / 10K / half / marathon: the time that gives the same VDOT.
3. **Marathon reality check**: Daniels assumes marathon-specific training, so low weekly volume (< 50 km) adds up to +8% and a short longest run (< 25 km) adds up to +3%.
4. **Projection to race day**: consistent training adds about 0.25 VDOT per week, scaled by adherence, capped at +4. Planned volume for upcoming weeks (if the trainer has built the plan) replaces current volume in the reality check, scaled by adherence.
5. **Probability**: projected time vs target, with uncertainty that grows the further away the race is (2% + 0.25% per week). ≥ 70% **On track**, 40–70% **Within reach**, < 40% **At risk**.
These are estimates and the app labels them that way.

### Activity details
- Clicking an activity opens a drawer (90% of the screen). The server fetches the full recording once and caches it: Garmin activity details (every metric stream), splits and summary; or Strava streams and laps. Demo activities get a generated recording.
- One chart per metric on a shared distance/time axis with one hover cursor; every sample is drawn (no smoothing). Also km splits, device laps, heart-rate zones (% of max HR) and the route.

### Google Calendar
- A private, unguessable iCalendar link per runner (Settings → Data sources). All planned workouts from 4 weeks ago onwards as all-day events, in the runner's language. Calendar apps refresh it themselves; the link can be renewed (old one stops working) or turned off.

### Send the plan to Garmin
- Runner only, with Garmin connected. Covers today plus the next 6 weeks; rest days are not sent.
- Each planned day becomes a Garmin workout named "Runn · <title>": one run step ending on the planned distance (or time), with a ±10 s/km pace target when a pace is planned, and the notes as description. It is scheduled on its date.
- Every sent day is remembered with a fingerprint of the workout. The Calendar shows each day as new, changed, removed or on the watch; "Send to Garmin" creates new days, replaces changed ones (old Garmin workout deleted) and deletes removed ones. Failures are reported per day and the rest still goes through.

### Languages
- Lithuanian is the default; English is the alternative. English text is the key; Lithuanian lives in `src/i18n/lt.ts` (screens) and `server/lt.ts` (server). Lithuanian plurals use three forms (1 / 2–9 / 0 and 10–20).
- The web app sends `X-Runn-Lang` with every request, so server errors, predictions, generated plans and Simple program texts come back in that language; the AI coach is asked to write in it.
- The account remembers the choice. Saved plan text is stored in the language it was written in; standard titles and notes are shown in the current language when they match the dictionary.
- `npm run i18n:check` lists any text missing from the dictionaries.

## 5. Screens

**Shared:** sign in / sign up, top bar (role badge, name, sign out), side menu on desktop, bottom tab bar on phones.

**Runner menu:** Today · Calendar · Activities · Progress · Settings (Data sources, Coach & profile)

**Trainer menu:** Roster · (Runner → Calendar · Activities · Progress · Goal) · Settings (Profile & invite code)

## 6. Technical plan

- **Database:** Node's built-in SQLite (`node:sqlite`), file in `server/.data/runn.db`. Tables: users, sessions, integrations, activities, workouts, availability, goals, app_settings.
- **Activities are imported and stored** (sync on connect, on opening the app when older than 30 minutes, and on "Refresh"). Trainers can refresh a runner's data too.
- **The old single-user store** (`store.json`) migrates automatically: Strava app keys become app settings, and the existing Garmin/Strava connection goes to the first runner who signs up.
- **Garmin MCP server** becomes per runner (the token identifies the runner).
- **API** grouped by area: `/api/auth`, `/api/me`, `/api/integrations`, `/api/runners/:id/...` (plan, availability, activities, insights, goal), `/api/coach`.
- **Analytics** live in pure modules (`server/analytics/*`) with a test script.
- **Demo data**: `npm run seed` creates a demo trainer and three demo runners with ten weeks of synthetic history, clearly marked "Demo".
- **Units:** km or miles per user (default km).

## 7. Out of scope for now
Messaging between trainer and runner, push/email notifications, payments, multiple trainers per runner, hosting/deployment, Garmin's official partner API.
