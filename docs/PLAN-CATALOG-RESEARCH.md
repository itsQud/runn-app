# Where the proposed catalog plans come from

`server/catalogSeeds.ts` proposes eight plans. Each start of the server adds the ones not offered before to
Admin → Training plans as **pending**, once. Runners see a plan only after an admin approves it, and a deleted
proposal does not come back.

A plan is a style, not a schedule, so each one had to differ from the plans already there (the balanced
default, "Pusmaratonis pažengusiems (8 sav.)" and "Igno planas") in how the week is built, not only in distance.

| Plan | Style | Based on |
|---|---|---|
| Nuo ėjimo iki 5 km | Run-walk, 3 short sessions, no hard work | [NHS Couch to 5K](https://www.nhs.uk/better-health/get-active/get-running-with-couch-to-5k/couch-to-5k-running-plan): 1 min running and 1.5 min walking up to 30 min without a break |
| Trys bėgimai per savaitę | Intervals, tempo and long run, nothing else | [FIRST / Run Less Run Faster](https://coachtherun.com/running-training/guides/run-less-run-faster/): 3 runs plus 2 cross-training sessions, best from 5 km to half marathon |
| Kontroliuojamas slenkstis | 2–3 sub-threshold sessions, the rest very easy | Norwegian singles: [60 s rests, 20–25% of weekly time](https://sites.google.com/view/sub-threshold), [effort 5–6 of 10](https://marathonhandbook.com/norwegian-singles-training/) |
| Greitas 5–10 km | Short reps, then 5 km effort, then race pace | [Daniels 5–10 km phases](https://runningwithrock.com/review-jack-daniels-5k-10k-training-plan/), with fewer hard days than the original three a week |
| Kalvos ir jėga | One hill session a week on an easy base | [Lydiard's hill phase after the aerobic base](https://www.lydiardfoundation.org/about) |
| Maratono ištvermė | Long runs with marathon-pace parts, threshold, intervals last, 3-week taper | [Pfitzinger's marathon plans](https://runningwithrock.com/pfitz-marathon-training-explained/) |
| Maratonas be 30 km bėgimų | Long run capped at 26 km, weekly marathon-pace run, frequent running | Hansons: [why 16 miles](https://lukehumphreyrunning.com/hansons-marathon-method-the-16-miler/), [week structure](https://marathonhandbook.com/hansons-marathon-method/) |
| 10-20-30 | Two short sessions of 5-minute blocks and one easy run | [Copenhagen study, 2012](https://pubmed.ncbi.nlm.nih.gov/22556401/): 5 km 48 s faster in 7 weeks on 54% less running (18 people, so weak evidence) |

Two findings shaped all of them:

- Every plan limits a long run to 10% over the longest recent one. In [5,205 runners](https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110)
  a single run more than 10% longer than the longest of the last 30 days came with 52–128% more overuse injuries (observational).
- No intensity split is best for everyone: a [2024 meta-analysis](https://pmc.ncbi.nlm.nih.gov/articles/PMC11329428)
  found polarized training better only for VO2peak, and only in highly trained athletes. So the catalog offers several styles.

Session shares, rep counts, days needed and week-to-week progression that the sources do not state are our own
choices. There is no plan field for the most hard sessions a week, so each plan says it in the notes for the AI.

## Ideas left out for now

- **Long and easy**: "Igno planas" already covers it.
- **Return after injury or childbirth**: needs a physiotherapist's input, not only training literature.
- **Ultramarathon**: the plan form caps a run at 42 km and has no back-to-back long runs.
- **Double threshold days**: the calendar plans one run a day.
- **Heart-rate-only (MAF) running**: the plan form has paces but no heart-rate cap.
