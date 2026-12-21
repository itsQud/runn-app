# RUNN Coach — one weekly plan engine

## Purpose

The app exposes one weekly planning feature to self-coached runners: **RUNN coach**. Its deterministic plan logic lives in `server/adaptiveCoach/engine.ts`; the HTTP route and calendar write are in `server/routes/adaptiveCoach.ts`. “Adaptive coach” is the old internal module name, not another user-facing trainer.

RUNN coach creates a rolling seven-day proposal. It uses the runner's goal, chosen weekdays and available minutes, onboarding answers, dated check-ins, completed runs, and eligible activity records already stored in RUNN. User-linked activity history is used only after explicit consent. This feature does not make direct Garmin or Strava provider requests. A stored device Max HR, the runner's confirmed profile Max HR, and a per-activity peak are separate values. No HR zone is inferred from a single run.

The session view gives the purpose and the available duration, effort, pace, heart-rate and workout-step guidance. If the evidence does not support a target, it stays unspecified. Injury or adverse symptom reports can hold or reduce suggestions; the feature is not a medical assessment and does not guarantee injury prevention.

## Access and calendar behavior

Entry point: **Calendar → RUNN coach**. Since v0.2.x the RUNN coach is one catalog plan, **Igno planas** (`igno-planas`, authored by Ignas; see [PLANS-AND-PRICING.md](PLANS-AND-PRICING.md)). Real self-coached runners on that plan use this entry point; new self-coached runners start on it, and runners can switch to or away from it in Explore plans. Demo accounts and accounts linked to a human trainer do not use it. The profile questionnaire and explicit consent control use of personal data.

The engine first returns a private seven-day proposal. **Add week to calendar** saves its sessions to the runner's calendar. By default, already-planned workouts are left in place and the new week fills open dates. **Replace next week** asks for confirmation before replacing saved workouts; dates with completed runs are preserved. Applying a week also records its planned sessions for later planned-versus-actual comparison. Human-trainer plan ownership remains in the trainer workflow.

A runner can withdraw consent and delete the private RUNN coach records. This does not erase their account, activities or calendar. The engine reads cached activity rows already stored in RUNN only when the relevant consent is active; it does not add provider calls or use unconsented source data.

## Data and API

The route stores the runner's private profile, check-ins, manual run and wellness entries, planned-session evidence, completed-race confirmations, and decision-history consent. Cached Garmin runs may be included only through the existing RUNN records and explicit imported-history consent. Strava sync/display remains separate from this coach's input path. No trainer can read another runner's private coach rows.

API implementation: `server/routes/adaptiveCoach.ts`; pure planning and evidence logic: `server/adaptiveCoach/`.

Developer API under `/api/adaptive-coach`:

- `PUT /profile`: save the consented coach profile, weekday availability and optional observed easy pace/heart-rate range.
- `POST /runs`, `POST /planned`, `POST /wellness`, `POST /check-in`, `POST /completed-race`: record owner-attested entries.
- `GET`: recompute the private rolling seven-day proposal from currently eligible inputs.
- `POST /apply`: recompute and write the proposal to the RUNN calendar; optional `{replace:true}` explicitly replaces planned sessions while preserving completed-run dates.
- `DELETE`: delete this feature's private records only.

## Sources, methods, and change management

`TRAINING-EVIDENCE-v0.1.0.md` records peer-reviewed sources, strength, populations, limitations and rationales (E01 training distribution, E02 taper, E03 completed load, E04 recovery/HRV, E05 sleep, S01 safety and M01 replay validity). Never introduce one athlete’s success as general evidence. Reviewed rule registry/code need a new version and synthetic/walk-forward tests before change. Version history: v0.1.0 added an optional private deterministic preview. v0.2.0 adds explicit completed-race recovery windows and a hold for experienced profiles without enough recent load. No clinical or performance validation is claimed. Profiles, plans, check-ins, load observations and measure contexts are separate from the public evidence register. Never silently copy private text/raw data into that register.

Replay function accepts explicit time-stamped events with original known/happened timestamps. It excludes later source events and availability, plan/goal/profile revisions unknown at each decision cutoff. With legacy data lacking timestamp/source provenance, leave playback unavailable; never substitute date-of-activity for known-at authorization. Real-world evaluation (user opted-in, license cleared, safety review) remains required. Match tolerances, volume caps, 14-measure minimum and period/quality spacing are product heuristics, not injury guarantees.


## First-week and feedback release

v0.4.0 binds the seven-day calibration to the first actual consent date. It holds to verified recent volume and does not add intensity during that window. The full week is re-evaluated after each logged completed activity or check-in, using elapsed training minutes and the latest explicit effort. A known easy activity's mean heart rate is interpreted only against the runner's declared range and with additional corroboration; it is not used to invent a zone. Recent long effort, fatigue, sleep or other recovery measurements can combine to lower the next proposal. Only dated plans already recorded before that day contribute to overrun evidence. Chosen running weekdays and multiple long-run weekday alternatives are respected; insufficient history keeps the existing conservative/hold paths. See [calibration evidence and limits](FIRST-WEEK-CALIBRATION.md).

### v0.4.1: compact view and optional calibration for sparse history

For an opted-in adult with at least six months of running experience, a goal more than seven days away, and no active adverse effort, recovery, injury or recent-race evidence that would stop or reduce the normal decision, a fresh same-day check-in of fatigue 1–2 and no symptoms can unlock a short calibration proposal. It offers at most two ten-minute easy sessions at conversational effort, separated by at least one full day, only on eligible days and subject to existing recent-minute caps. It excludes blocked/reduced days, has no target distance, pace, heart rate or quality work, and cannot infer weekly volume from empty data. With a missing check-in the main screen shows the necessary form; an existing hold remains a hold, not seven prescribed rest sessions. The full training and recovery inputs are available in coach settings. No new provider import or provider request is made. Already stored activity data is included only with explicit consent. Saved calendar workouts stay untouched until the runner applies the proposal. Ten minutes and the selection guard are product heuristics, not an individualized dose derived from absent data.

## Distance and priority (v0.4.2)
The optional training priority (balanced, speed, endurance) is stored with the consented coach profile. A target near 5K, 10K, half-marathon or marathon sets a preparation window and emphasis, not evidence that the runner is ready. Custom targets use neutral scheduling. Far from the goal, the calendar date by itself does not trigger quality work or an above-baseline workload. Near the event, the 5K proposal uses shorter repetitions, 10K longer repetitions, half marathon sustained controlled blocks, and marathon more easy endurance with controlled aerobic blocks only when observed load supports them. During taper the long share is not boosted, overall duration falls, and quality, if eligible, is briefer. Speed does not override the event or safety checks; endurance shifts a little time to the long run, never above the runner's recent longest duration and weekly ceiling. First-week, sparse history, pain, fatigue and recorded post-race protections take priority. Pace guidance requires declared pace or comparable completed runs; device Max HR alone never supplies a pace.

Evidence and limits: [Haugen et al.](https://doi.org/10.1186/s40798-022-00438-7) describe growing event specificity nearer the race and different elite track vs marathon schedules; their elite volumes are not appropriate defaults. [Fokkema et al.](https://doi.org/10.1111/sms.13725) found associations between volume, long runs and performance in recreational half/full marathon runners; observational associations are not safe dose prescriptions. [Wang et al.](https://pubmed.ncbi.nlm.nih.gov/37163550/) support reducing load before competition, but not one exact taper duration for everyone. Exact phase cutoffs, set counts and shares are conservative product choices, not validated dose-response rules. The marathon-specific window includes taper; it is not eight escalating weeks.

## Through-race outline (macrocycle-0.1.0)

The RUNN coach response also includes a private, read-only outline from the decision date through the selected future event and a conditional post-race check. Each phase has calendar dates, a distance-aware emphasis, and a conditional flag. The first actionable review is no later than day seven or race day (next day when in protected recovery). Missing recent load puts the emphasis on building a routine rather than assigning a weekly target. A prior verified race can put today's recovery ahead of the future layout; an upcoming event does not imply a finish or medical clearance. The outline assigns no workouts, paces, distances, targets, device messages, or calendar writes. The rolling seven-day plan remains the sole self-coached weekly workout proposal and its safety/volume limits take precedence.

The general build windows are 28 days for 5K, 10K and custom targets, 35 for half marathon, 42 for marathon. The later event preparation and taper cutoffs are shared with the existing weekly decision; these are illustrative product defaults, not evidence that a specific duration is optimal. A short timeline omits elapsed blocks rather than compressing them into harder training. Distances outside the recognized bands show general preparation, never invented specificity. Evidence for arriving at greater specificity near racing is descriptive and mainly elite ([Haugen et al.](https://doi.org/10.1186/s40798-022-00438-7)); taper effects are supported across heterogeneous endurance studies ([Wang et al.](https://doi.org/10.1371/journal.pone.0282838)). Neither validates these exact windows, workout doses, performance potential or the benefit for a specific runner.

## Session rhythm (v0.4.7)

[Practical session rhythm and validation](ADAPTIVE-SESSION-RHYTHM.md) documents the
rules for confirmed repeated work, recovery spacing and windows that cross into taper.
The user can apply the full suggested week to the RUNN calendar. Existing sessions are
left in place by default; replacing them requires explicit confirmation.

## First-plan evidence (v0.4.9)

RUNN coach distinguishes a questionnaire estimate from measured
history. Previously confirmed schedules remain the only automatic scheduling input.
A recently confirmed regular runner can start from declared easy-run duration and
frequency. Reported weekly distance constrains the number of comparable sessions;
reported recent distance, if consistent, can label a same-duration session as approximate.
Questionnaire ranges are stored at their lower bound, never inferred GPS/HR or pace data.
A declared recent longest run and the selected event and days can designate an ordinary
long session without adding duration or intensity. A report of a break leads to spaced
run/walk and never raises load because of an old personal best. Missing fields prompt
review. Existing safety checks, cooldowns and calendar protection still apply.

Four recent, comparable, positively rated easy exposures across several weeks can
attach a rounded pace range to the existing habitual distance and duration. It is an
observed orientation, never an obligation to run faster or a substitute for effort.
Explicit pace settings, taper, reduced days and verified actual history take priority.

The coach does not ingest already cached Garmin/Strava rows without verified permission
for this particular use. No provider API requests or provider authorization are added.
A private coaching PDF is a source of general session principles only, not another athlete's inputs.

## Pulse provenance and history coverage

The runner may enter a profile Max HR or explicitly leave it unknown. The source
and confidence are separate from the per-activity peak. A peak above the configured
value is an internal review signal, not a profile update or intensity classification.
An explicit easy HR range takes priority. An independently measured maximum may
provide the same percentage-of-maximum guidance used by RUNN; an unverified
estimate does not prescribe a range. RPE and the talk test stay available.

The private coach counts observed runs in the previous 7, 14, 28 and 42 local days.
Cached consented data informs the live weekly proposal, not historical replay, and never
establishes complete calendar coverage. A closed-week change signal is used only
when each day in the comparison is certified by an eligible source. Existing
imports do not certify empty days; an account-level sync date is not coverage.
The coach reads eligible cached Garmin rows with explicit RUNN consent and
makes no provider calls. Strava sync/display is untouched; RUNN coach does
not consume its data without confirmed authorization for this use. No weekly time
in HR zones is inferred from run-average or maximum HR.

Only explicitly comparable, continuous, steady measurements qualify for adaptive
drift. The activity view no longer presents drift from arbitrary halves or offers
unverified causes. The planned steps are duration-balanced and do not replace
existing coach-authored calendar entries.

### Actionable easy starts

A complete recent regular-running questionnaire or at least two eligible recorded days
over 14 closed days (including one in the last seven) can support a conservative easy
proposal without daily check-in. Missing wellbeing is not a positive observation. Sparse
history never unlocks hard work or inferred HR/pace. Medical holds, reported breaks,
recent races and late-taper safeguards still take priority. Workout steps appear in the
main plan; the weekly mix calculation remains available internally.

### Distance-first prescription

A planned date with too little rolling room does not consume an available slot.
The scheduler can fill it on a later permissible date without raising accepted
load, bypassing safety, or moving a quality workout. The screen identifies a
one-session proposal rather than passing it off as a full week.

A steady easy/long run can be prescribed by an established habitual distance,
a consistent declared distance or at least two comparable measured runs on
different days in 28 days. The conservative conversion uses each athlete's
measured speed, rounds down, and never exceeds the longest comparable run.
Its easy segments partition the distance without prescribing a segment pace.
With insufficient evidence use time; a stored easy-HR range or measured
profile Max HR can provide a ceiling, never an exercise minimum or a peak
borrowed from another athlete or workout.
