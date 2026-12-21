# RUNN adaptive coach v0.4.0 — opt-in, local-only pilot

Entry point: **Calendar → Adaptive coach (beta)**. Activate explicitly. Set adult age, experience, available minutes by weekday, injury-history flag, method template, and optional observed easy pace/heart-rate range. Uses only this owner's explicit manual training and wellness entries, their selected goal distance/date, and their listed unavailability. Multiple comparable trends influence suggestions; missing values are never treated as values. Injury/symptom flags trigger a hold, not a diagnosis. Severe flags stay held until explicitly cleared by a later symptom-free check-in. Seek qualified care for concerning symptoms.

This is a deterministic pilot, not a validated medical or performance product. None of the three method labels promises a complete, optimized distribution across sport, season or population. Threshold-style work is deliberately restricted to the same guarded moderate block used in the pyramidal pilot. Uses recent **completed** load and recovery to plan a rolling seven days, no catch-up; product-specific conservative 5% progression requires stable volume, two comparable wellness signals and a positive recent check-in. A future race date is a review marker, never a new training session or evidence that the athlete actually raced. A separately attested completed race temporarily pauses running suggestions (7 days after marathon-length, 4 after half-marathon-length, 2 after shorter events; heuristic, not evidence of medical clearance). A fresh check-in is required before reduced sessions in the following 7 days. Incomplete history for an experienced runner normally holds the plan for review. The optional calibration exception below is not a novice run–walk classification. The pilot has no apply button, does not alter calendar workouts, sync devices, contact an AI service, predict race performance, or make injury diagnoses. Runner-created calendar goal and availability are read only. The next step is supervised validation before progression logic is considered a general method.

## Private release gate

Eligibility requires the server master switch (RUNN_ADAPTIVE_COACH_PILOT=1) and either an allowlisted runner UUID (RUNN_ADAPTIVE_COACH_OWNER_IDS) or a self-service runner account created at or after the configured UTC instant (RUNN_ADAPTIVE_COACH_DEFAULT_FROM). Existing unlisted accounts, demo accounts and trainer-only accounts are not switched. Invalid configuration cannot broaden access. The eligibility flag makes the setup the default without granting consent. Data withdrawal is available to authenticated owners even if the rollout is paused. Existing calendar workouts stay untouched; the pilot does not sync to external providers. Legacy scheduled workout recommendations and automatic watch pushes are skipped for the adaptive cohort. Existing independently connected history stays outside the adaptive coach.

## What is and is not connected

The draft automatic-history seam is read-only and accepts only records identified by an authorized server-side adapter as completed real activities (running, trail running, treadmill). The initial target is up to 365 closed local days, bounded by the provider's verified permission; recent 7/30 and rolling four-week load drive the plan, while 84/365 are context only. A shorter provider range appears as partial year coverage, not as no training. Optional 35-night recovery history is independently granted and not required for activity synchronization. No official Garmin adapter is yet authorized or enabled here, and no part of this seam can write workouts or plans to Garmin. See [automatic-history details](AUTOMATIC-TRAINING-HISTORY.md).

API implementation: `server/routes/adaptiveCoach.ts`; pure planning/comparison/replay in `server/adaptiveCoach/`. Uses separate `adaptive_coach_events` and `adaptive_coach_completed_races` SQLite tables foreign-keyed to account / row-owner only; session-cookie authentication; no shared view, trainer access, public data, personal specimen or raw PDF in Git, no provider calls, and no existing activity, wellness or workout-table reads. Original account runner/trainer/sync flows unchanged. Revoking consent **deletes this feature's private rows**; legacy calendar and app data unaffected. Ordinary backups can retain earlier snapshots according to production policy; staging stores no real health data. Owner may log their own directly recorded workouts and wellness; do not use Garmin/Strava API data or their derivatives, third-party exports that bypass restrictions, or the legacy fused stream. A pilot production launch is not authorization to change or extend provider usage.

Planned/actual comparison uses manually attested source material, not the existing calendar workout body. It shows distance, elapsed entered time, derived pace, average heart-rate and work-interval deltas only when comparable fields exist. Same-day many-to-one is ambiguous. A unique compatible neighbour is **possibly moved**, not automatically reassigned. Missing actual is an unverified missing log, not proof the runner skipped activity. Duplicates with identical local date, time and distance are collapsed on input; if two genuine entries share that fingerprint, one must be recorded with a distinguishing measured value in a future identity-aware importer. Purpose-built FIT/TCX/GPX parsers, cross-device/provider provenance, streams, elevation/effort normalization and actual 30-week replay remain future developments. No automated populated private plan was copied to the repository.

Developer API under `/api/adaptive-coach`:
- `PUT /profile`: explicit consent, age, experienceMonths, pastInjury, method, 7 minutesByDay values (Monday-Sunday), optional easyPace (s/km), easyHr ([min,max]).
- `POST /planned`: `{ownData:true,plans:[{date,kind,seconds?,distanceM?,pace?,avgHr?,intervals?:number[]}]}`, max 200. Same-date latest revision wins in comparison; intervals are work seconds, not recoveries.
- `POST /runs`: `{ownData:true,runs:[{date,seconds,distanceM?,avgHr?,hard?,rpe?,intervals?:number[]}]}`, max 200. Original records only.
- `POST /wellness`: original record attestation, date, one consistent source/context label, optional sleep duration, resting HR, HRV.
- `POST /completed-race`: original record attestation, local date and distance, explicitly already completed. Receipt time is preserved for walk-forward replay.
- `POST /check-in`: fatigue 1–5 and pain/symptom severity. A severe flag persists beyond the ordinary freshness window.
- `GET`: recomputes 7-day preview on demand as private inputs change; recent comparison. `DELETE`: delete these private rows only.

## Sources, methods, and change management

`TRAINING-EVIDENCE-v0.1.0.md` records peer-reviewed sources, strength, populations, limitations and rationales (E01 training distribution, E02 taper, E03 completed load, E04 recovery/HRV, E05 sleep, S01 safety and M01 replay validity). Never introduce one athlete’s success as general evidence. Reviewed rule registry/code need a new version and synthetic/walk-forward tests before change. Version history: v0.1.0 added an optional private deterministic preview. v0.2.0 adds a default-off operator gate, explicit completed-race recovery windows and a hold for experienced profiles without enough recent load. No clinical or performance validation is claimed. Profiles, plans, check-ins, load observations and measure contexts are separate from the public evidence register. Never silently copy private text/raw data into that register.

Replay function accepts explicit time-stamped events with original known/happened timestamps. It excludes later source events and availability, plan/goal/profile revisions unknown at each decision cutoff. With legacy data lacking timestamp/source provenance, leave playback unavailable; never substitute date-of-activity for known-at authorization. Real-world evaluation (user opted-in, license cleared, safety review) remains required. Match tolerances, volume caps, 14-measure minimum and period/quality spacing are product heuristics, not injury guarantees.


## First-week and feedback release

v0.4.0 binds the seven-day calibration to the first actual consent date. It holds to verified recent volume and does not add intensity during that window. The full week is re-evaluated after each logged completed activity or check-in, using elapsed training minutes and the latest explicit effort. A known easy activity's mean heart rate is interpreted only against the runner's declared range and with additional corroboration; it is not used to invent a zone. Recent long effort, fatigue, sleep or other recovery measurements can combine to lower the next proposal. Only dated plans already recorded before that day contribute to overrun evidence. Chosen running weekdays and multiple long-run weekday alternatives are respected; insufficient history keeps the existing conservative/hold paths. See [calibration evidence and limits](FIRST-WEEK-CALIBRATION.md).

### v0.4.1: compact view and optional calibration for sparse history

For an opted-in adult with at least six months of running experience, a goal more than seven days away, and no active adverse effort, recovery, injury or recent-race evidence that would stop or reduce the normal decision, a fresh same-day check-in of fatigue 1–2 and no symptoms can unlock a short calibration preview. It offers at most two ten-minute easy sessions at conversational effort, separated by at least one full day, only on eligible days and subject to existing recent-minute caps. It excludes blocked/reduced days, has no target distance, pace, heart rate or quality work, and cannot infer weekly volume from empty data. With missing check-in the main screen shows just the necessary form; an existing hold remains a hold, not seven prescribed rest sessions. The full training and recovery inputs are still available in coach settings, and the same underlying calculations continue to run. No provider data is used, no new imports are allowed, and saved calendar workouts stay untouched. Ten minutes and the selection guard are conservative pilot heuristics, not an individualized dose derived from absent data.

## Distance and priority (v0.4.2)
The optional training priority (balanced, speed, endurance) is stored with the consented coach profile. A target near 5K, 10K, half-marathon or marathon sets a preparation window and emphasis, not evidence that the runner is ready. Custom targets use neutral scheduling. Far from the goal, the calendar date by itself does not trigger quality work or an above-baseline workload. Near the event, the 5K preview uses shorter repetitions, 10K longer repetitions, half marathon sustained controlled blocks, and marathon more easy endurance with controlled aerobic blocks only when observed load supports them. During taper the long share is not boosted, overall duration falls, and quality, if eligible, is briefer. Speed does not override the event or safety checks; endurance shifts a little time to the long run, never above the runner's recent longest duration and weekly ceiling. First-week, sparse history, pain, fatigue and actual post-race protections take priority. No paces inferred from device data.

Evidence and limits: [Haugen et al.](https://doi.org/10.1186/s40798-022-00438-7) describe growing event specificity nearer the race and different elite track vs marathon schedules; their elite volumes are not appropriate defaults. [Fokkema et al.](https://doi.org/10.1111/sms.13725) found associations between volume, long runs and performance in recreational half/full marathon runners; observational associations are not safe dose prescriptions. [Wang et al.](https://pubmed.ncbi.nlm.nih.gov/37163550/) support reducing load before competition, but not one exact taper duration for everyone. Exact phase cutoffs, set counts and shares in this pilot are conservative product choices, not validated dose-response rules. The marathon-specific window includes taper; it is not eight escalating weeks.

## Through-race outline (macrocycle-0.1.0)

The opted-in coach response now includes a private, read-only outline from the decision date through the selected future event and a conditional post-race check. Each phase has calendar dates, a distance-aware emphasis, and a conditional flag. The first actionable review is no later than day seven or race day (next day when in protected recovery). Missing recent load puts the emphasis on building a routine rather than assigning a weekly target. A prior verified race can put today's recovery ahead of the future layout; an upcoming event does not imply a finish or medical clearance. The outline assigns no workouts, paces, distances, targets, device messages, or calendar writes. The rolling seven-day plan remains the sole workout preview and its safety/volume limits take precedence.

The general build windows are 28 days for 5K, 10K and custom targets, 35 for half marathon, 42 for marathon. The later event preparation and taper cutoffs are shared with the existing weekly decision; these are illustrative product defaults, not evidence that a specific duration is optimal. A short timeline omits elapsed blocks rather than compressing them into harder training. Distances outside the recognized bands show general preparation, never invented specificity. Evidence for arriving at greater specificity near racing is descriptive and mainly elite ([Haugen et al.](https://doi.org/10.1186/s40798-022-00438-7)); taper effects are supported across heterogeneous endurance studies ([Wang et al.](https://doi.org/10.1371/journal.pone.0282838)). Neither validates these exact windows, workout doses, performance potential or the benefit for a specific runner.

## Session rhythm (v0.4.7)

[Practical session rhythm and validation](ADAPTIVE-SESSION-RHYTHM.md) documents the new
rules for confirmed repeated work, recovery spacing and windows that cross into taper.
No integration, calendar mutation or stored workout rewrite is added.

## First-plan evidence (v0.4.9)

The existing opt-in coach distinguishes a questionnaire estimate from measured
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
The coach PDF remains a source of general session rhythm only, not athlete inputs.

## Pulse provenance and history coverage

The runner may enter a profile Max HR or explicitly leave it unknown. The source
and confidence are separate from the per-activity peak. A peak above the configured
value is an internal review signal, not a profile update or intensity classification.
An explicit easy HR range takes priority. An independently measured maximum may
provide the same percentage-of-maximum guidance used by RUNN; an unverified
estimate does not prescribe a range. RPE and the talk test stay available.

The private coach counts observed runs in the previous 7, 14, 28 and 42 local days.
Cached consented data informs the live preview, not historical replay, and never
establishes complete calendar coverage. A closed-week change signal is used only
when each day in the comparison is certified by an eligible source. Existing
imports do not certify empty days; an account-level sync date is not coverage.
The coach reads eligible cached Garmin rows with existing first-party consent and
makes no provider calls. Strava sync/display is untouched; the adaptive coach does
not consume its data without confirmed authorization for this use. No weekly time
in HR zones is inferred from run-average or maximum HR.

Only explicitly comparable, continuous, steady measurements qualify for adaptive
drift. The activity view no longer presents drift from arbitrary halves or offers
unverified causes. The planned steps are duration-balanced and do not replace
existing coach-authored calendar entries.

### Actionable easy starts

A complete recent regular-running questionnaire or at least two eligible recorded days
over 14 closed days (including one in the last seven) can support a conservative easy
preview without daily check-in. Missing wellbeing is not a positive observation. Sparse
history never unlocks hard work or inferred HR/pace. Medical holds, reported breaks,
recent races and late-taper safeguards still take priority. Workout steps appear in the
main plan; the weekly mix calculation remains available internally.

### Distance-first prescription

A planned date with too little rolling room does not consume an available slot.
The scheduler can fill it on a later permissible date without raising accepted
load, bypassing safety, or moving a quality workout. The screen identifies a
one-session preview rather than passing it off as a full week.

A steady easy/long run can be prescribed by an established habitual distance,
a consistent declared distance or at least two comparable measured runs on
different days in 28 days. The conservative conversion uses each athlete's
measured speed, rounds down, and never exceeds the longest comparable run.
Its easy segments partition the distance without prescribing a segment pace.
With insufficient evidence use time; a stored easy-HR range or measured
profile Max HR can provide a ceiling, never an exercise minimum or a peak
borrowed from another athlete or workout.
