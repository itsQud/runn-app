# Plans, plan length and pricing

> **Later on 21 December 2026** Paulius had the RUNN coach and the paid Runn trainer removed from the app. Runners on their own now choose a plan without a preview; only trainers preview and apply weeks. Nothing is sold, so the monthly price below no longer applies.

Status: **phase 1 shipped** (Igno planas in the catalog, switching restored). Phases 2–4 are proposals agreed with Paulius on 21 December 2026 and are not built yet.

## Why

On 21 December 2026 commit `28910a7` ("Unify self-coached RUNN coaching flow") made Ignas's adaptive RUNN coach the only planner for every self-coached runner. It hid **Build plan** in the calendar, turned the Runn trainer card off and made `/ai-coach/plans`, `/runners/:id/plan/preview` and `/plan/apply` answer 409. Self-coached runners lost the plan catalog and any way to get a new plan.

The first decision was to keep the RUNN coach as one plan among the others; see phase 1 for what replaced it.

## Phase 1: Igno planas (shipped, changed the same day)

Paulius decided later on 21 December 2026 that Igno planas must be an ordinary plan, with nothing special about it.

- **Igno planas**, id `igno-planas` (`server/ignoPlan.ts`), uses the same plan form, "try it on", switching and writing by the Runn trainer as every other plan, and runners with a trainer can use it too.
- **Owner.** A trainer or an admin. The row belongs to Ignas's account (`DEFAULT_IGNO_PLAN_AUTHOR`; `RUNN_ADAPTIVE_PLAN_AUTHOR_EMAIL` overrides it) if it is one of those, otherwise to an admin (`RUNN_ADMIN_EMAILS` first). The owner and admins edit it in the plan editor; edits go through admin approval. Runners cannot edit any plan.
- **Who is on it.** Runners who are already on it stay on it. New runners start without a catalog plan and pick one.
- **The RUNN coach** (`server/adaptiveCoach/`) no longer belongs to a plan and is off. `RUNN_ADAPTIVE_COACH=1` turns it on for real runners without a trainer. Saved coach data is kept.

## Phase 2: plan length

Fixed plans get a length setting instead of the current 4–8 (switch) or up to 12 (wizard) weeks. The default comes from the goal and race date:

| Goal | Usual length | Beginner | Taper |
|---|---|---|---|
| 5K | 6–8 weeks | 8–10 | about 7 days |
| 10K | 8–10 | 10–12 | 7–10 days |
| Half marathon | 10–14 | 12–16 | 10–14 days |
| Marathon | 16–20 | 18–20 (at least 12 with a base) | 14–21 days |
| No race | 4-week block (3 build + 1 lighter), renews | | |

- The plan ends on race day. If the race is further away than the longest length, a base or maintenance block comes first. If it is closer than the shortest, the base is shortened, load is never compressed, and the runner is told.
- The RUNN coach already uses matching windows (`goalWindows` in `server/adaptiveCoach/macrocycle.ts`: taper 7/14/21 days, development 28/35/42 days). Igno planas gets a length like the other plans.
- Plans longer than 12 weeks are written in blocks, because one Runn trainer call cannot write 20 weeks reliably.
- **New plan.** The calendar's **New plan** action asks for the goal and length and writes a new plan.

## Phase 3: pricing

- **Any adaptive plan: monthly.** The runner pays while the plan keeps adapting (today's Runn trainer subscription, 8.90 € a month, `server/subscription.ts`).
- **Fixed plans: one-time.** A fixed-length plan is bought once. Price it at about 1.5–2 months of the subscription so the two read as fair next to each other.
- **Trainers set the price** of their own plans within tiers by length (for example 4–8, 10–14 and 16–20 weeks), so prices stay comparable.
- Fixed plans keep RUNN's safety guards (pain, fatigue and post-race reductions). What the subscription adds is re-planning.
- **After the race** a fixed-plan runner is offered the subscription (recovery block + next goal).
- Needs Stripe Checkout `mode: payment` and a per-plan entitlement next to the current subscription.

## Phase 4: trainer revenue share

- Trainers get a share of every one-time sale of their plan.
- Adaptivity as a layer on other plans: a runner can turn adaptivity on for any catalog plan. While they do, the plan's author gets a smaller share of the monthly subscription, so trainers have no reason to keep runners off adaptivity.
- Payouts start manual: sales are recorded in RUNN and paid out once a month. Stripe Connect comes later.

## Open questions

- Share percentages for one-time sales and for the subscription.
- Price tiers and their limits.
