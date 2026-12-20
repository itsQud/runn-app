# Adaptive session rhythm in the existing planner

Session rhythm introduced in `adaptive-0.4.8`; retained by `adaptive-0.4.9`. This is a rule-based calibration, not a trained
statistical model. There is no new coach, schema, integration or user interface.
The private source document, activity records and numeric prescriptions are
not shipped in the repository or included in test fixtures.

## Practical source and scientific boundary

A complete longitudinal coach programme was reviewed: calendar prescriptions,
reported execution, weekly comments, race transitions and a terminology page.
Prescriptions and logged execution were evaluated separately.

| Observation | Resulting rule | Boundary |
|---|---|---|
| Similar work blocks recurred before their dose changed. | Compare recent actual same-type blocks with explicit work intervals and reported effort; do not infer tolerance from a plan, a missing field or average pace. | One case establishes a useful scheduling pattern, not a universal optimal interval structure. |
| Easy/rest days often separated substantial stimuli. Brief strides occurred within easy runs. | Consider explicit tempo/intervals, reported high effort and substantial logged work when spacing hard and long sessions. Keep many short strides distinct from a full quality workout. | Calendar separation and work-duration thresholds are conservative engineering heuristics, not a physiologic test. |
| Some longer runs contained controlled event-relevant work. | Where repeated controlled long work is recorded and there is enough rolling capacity, make it the existing plan's sole quality session in the relevant half/full preparation window. Use controlled effort, not a fabricated HR or pace zone. | The original plan sometimes scheduled two demanding sessions. One replacement, not a second added stimulus, is a conservative product policy. |
| Race-adjacent weeks and subsequent return used different session structures; there were exceptions and skipped sessions. | Keep the event-specific taper and the explicit completed-race recovery gate; taper the portion of a preview that crosses into taper without moving missed work forward. | Do not infer completion from an old goal, causation from a good finish, or motivation from a blank day. |

External reference points: [Haugen et al., distance-running practice and
science](https://doi.org/10.1186/s40798-022-00438-7) supports phase and distance
specificity but is not a novice template; [individual-participant intensity
distribution review](https://pubmed.ncbi.nlm.nih.gov/39888556/) does not establish
a universally superior intensity distribution; [Wang et al., endurance taper
meta-analysis](https://doi.org/10.1371/journal.pone.0282838) supports tapering in
trained groups without validating exact cutoffs for every individual;
[Saw et al., subjective monitoring systematic
review](https://pubmed.ncbi.nlm.nih.gov/26423706/) supports asking about effort
and well-being, not interpreting absence as recovery.

## Decision contract

- Only unique, completed records visible as of the decision enter the model.
  The most recent comparable work must be within 14 days. A repeat requires two
  unambiguous days within 28 days, separated by at least four days, with
  similar reported blocks and effort evidence. These windows are engineering
  choices, not clinical or empirically optimized thresholds.
- A single verified dose caps the current same-kind template. On a stable
  build week two comparable observations can unlock at most two additional
  work minutes, by adding a repetition or extending them, without raising the weekly volume
  ceiling or prescribed effort.
  An already familiar dose can stay unchanged while easy volume grows within the
  existing ceiling. Templates remain distance-, focus- and method-specific.
- Starting, returning, adverse recovery, low-history, and injury safeguards
  still gate quality. An isolated HR reading is not a diagnosis or automatic
  instruction to reduce training. There is no retroactive reclassification of
  workouts or prescription based on calendar history alone.
- The API's current adaptive preview and decision logging use the same generator.
  The next preview uses the new rules; stored workouts, completed records and
  trainer-authored plans are not rewritten. Existing provider connections are
  out of scope. An observed block isn't evidence of adaptation or guaranteed
  performance. Longer-horizon coaching and analytics continue to use their
  existing mechanisms.

## Validation

Tests cover the existing four distance bands, first-week plans, conservative
starts and returning runners, known-at cutoffs, missing observations, pain,
taper, completed-race recovery, duplicate/same-day history, spacing, and the
rolling load budget. These demonstrate decision behavior, not race performance
or clinical benefit. Re-estimation of quantitative personal adaptation and
external outcome validation need independent longitudinal records with dated
work, symptoms/check-ins, and recovery measurements.


## Habitual distance (v0.4.8)

Approximate running distances are outcome-based, not inferred from fast splits
or a coach's prescription. A reference distance requires at least four
unambiguous completed runs of the same kind (recovery, ordinary easy or
ordinary long), across three weeks, with at least two in the last three weeks.
The athlete's recorded distance, duration and derived pace must be comparable.
Use reported easy effort (RPE 1–4 for recovery, 1–5 for other easy work), or an
explicit easy report corroborated by their configured personal easy HR range if
RPE is absent. If HR is absent, clear RPE can suffice. An HR value outside that
range or an adverse next-day report does not establish a cause, but a recent
conflict means the old duration or distance should not be automatically reused.

The displayed distance is approximate and belongs to a feasible session of
similar duration, never a pace the athlete must force. An easy reference cannot
supply long-run distance; a long run with tempo work cannot borrow an ordinary
long distance. Reduced days, taper, injury, completed-race recovery and weekly
limits take precedence. These screening thresholds are product guardrails,
not universal intensity zones or performance claims.

## Weekly purpose display

The private coach shows whole-session time by purpose, on local Monday–Sunday
weeks. Completed activity and the remaining preview are separate denominators.
A long run can be easy by effort and still count as long by purpose. Known work
intervals remain a separate calculation, not added to weekly time. The visible
chart shows one total in hours and minutes per selected view (completed,
saved plan, or remaining preview). No view combines actual and planned time. Planned and completed activity keep
minute precision. Percentages use exact seconds and any rounding of a
sub-minute remainder is marked as approximate. Only questionnaires use
quarter-hour availability tiers. Untyped RUNN
records stay unclassified. Neither average pulse nor pace is converted to
time-in-zone; that would require qualifying samples and personal zones.

A separate zone view remains empty unless it is given authorized first-party
moving HR samples and personal boundaries. The pure calculation rejects
repeated/out-of-order times, unreliable or immobile points, gaps over ten seconds
and weekly coverage below 80%. It never derives zonal time from mean HR. No
eligible stream is wired on this deployment; existing thin GPS aggregates and
provider or split means are not substitutes.
