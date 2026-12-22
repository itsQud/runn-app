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
3. **Update the plan**: the runner's catalog plan adapted to them again, then tweaked day by day. Days marked "can't train" stay free and "low" days become easy runs.
4. **Insights**: adherence by week, planned vs actual volume, fitness trend, race-time predictions.
5. **Goal**: set race, date, distance and target time; see the predicted finish and the probability of making it, with the reasons.
6. **Invite runners** with a personal invite code.

## 4. Core concepts and rules

### Accounts
- Email + password sign-up with a role (runner or trainer). Passwords hashed with scrypt; HTTP-only session cookie.
- A runner has at most one trainer. A trainer has a permanent **invite code**; the runner enters it in Settings → Coach.
- A trainer can only see and edit runners linked to them.
- A runner without a trainer uses the built-in **RUNN coach** (Settings → Coach). Joining a human trainer moves plan ownership to that trainer.

### RUNN coach
There is one weekly plan engine for self-coached runners: `server/adaptiveCoach/engine.ts`. The app shows it as **RUNN coach**; “adaptive coach” is an internal module name, not a second product or plan path.

- The engine builds a rolling seven-day plan using the runner's selected goal, available days and time, onboarding answers, check-ins, completed runs, and only activity history the runner explicitly approved for this use.
- An unknown input stays unknown. Profile Max HR, device settings and a per-activity recorded peak are kept separate. The planner does not invent a heart-rate zone from one run.
- The plan preview explains each session's purpose, duration, effort and available pace/heart-rate range. Missing evidence is handled as missing, rather than filled with a generic pace or distance.
- Selecting **Add week to calendar** saves the proposed sessions. Existing calendar workouts stay in place by default. **Replace next week** requires an explicit confirmation; dates with a completed run are protected.
- The self-coached calendar, onboarding and plan endpoints all lead to this engine. The former Simple Runn and Claude weekly-plan choices are not alternate self-coached plan writers. The old `simpleCoach.ts` implementation is retained only for shared types and has no active plan-generation call site.
- The optional RUNN Trainer subscription keeps its activity insights and daily recommendation features. Those are not another weekly plan generator.

### Human-trainer plan workflow
A runner linked to a human trainer keeps the trainer-owned plan and approval flow. Trainers use the approved plan catalog. These tools do not create a second self-coached RUNN coach path.

### Activating a catalog plan (`server/planSwitch.ts`)

Fixed rule: every plan is written from three things together, and none of them can be switched off.

1. **Plan**: the catalog plan's style (session mix, rhythm, long-run and pace settings).
2. **Level**: how much (days a week, weekly growth, longest run).
3. **Runs of the last 12 months**: where the runner starts (usual distances, long runs, strong runs and race results).

The history counts the same whether the level was estimated or picked by hand (`buildCoachContext` in `server/aiCoach.ts`). After an injury the plan still sees it, but does not use earlier distances to build back faster.

- The catalog is a list; a plan opens on its own page with **Activate** and **Compare**. Both have Claude write the runner's next weeks in that plan from their level and recent runs (once, shared by the two). The app says "Plan adapted to you" and does not mention AI; the privacy policy does.
- Nothing changes in the calendar until the runner confirms the weeks. All sessions planned from the first day on are replaced, also after the block's last day; races stay. For 7 days the runner can go back to the plan they had.
- **Update** in the calendar does the same for the plan the runner already has. The old goal-based generator (`server/analytics/planGenerator.ts`) only fills demo data.
- The plan's long run and pace settings are hard limits, enforced in code on every written plan (`server/planLimits.ts`), together with the admin's limits for the runner's level: longest run, days per week and weekly growth. Growth is measured from the runner's usual week (the six-week average, or the last three full weeks when higher), then from the biggest planned week; runs already done in the starting week count. Short weeks may always grow by 2 km, no run is cut below 3 km, and races are exempt. Without recent runs the first whole week sets the start.
- At most 10 plans are written per runner in 24 hours.
- For now a runner with a trainer activates plans themselves too. `RUNN_PLAN_APPROVAL=1` brings back asking the trainer, described below.

### Switching human-trainer plans
- Human trainers can preview or assign approved catalog plans for linked runners.
- With `RUNN_PLAN_APPROVAL=1`, a runner with a human trainer can request a change, with an optional note. The trainer can approve, approve with edits, or decline with a reason.
- A plan change is shown before it is applied; trainer ownership and approval remain with the linked trainer.
- Applied plans are kept in `plan_assignments`; requests live in `plan_requests`.

### Planned workout (one per runner per day)
`kind`: easy · long · tempo · intervals · recovery · race · rest. Optional target distance, target duration, target pace, and notes for the runner.

### Availability (set by the runner, per day)
- **Can't train**: planned workout is *excused*, not counted against adherence; shown in red to the trainer.
- **Low intensity**: shown in amber; the trainer should make it easy. The generator turns these into easy runs.

### Matching activities to the plan (per day)
| Planned | What happened | Status |
|---|---|---|
| Run workout | At least 80% of target distance (or time); running more also counts | **Completed** |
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
- The web app sends `X-Runn-Lang` with every request, so server errors, predictions, generated plans and RUNN coach texts come back in that language; Claude-backed trainer drafts are asked to use it.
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
