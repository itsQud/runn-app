# Plans, plan length and pricing

Status: **phase 1 shipped** (Igno planas in the catalog, switching restored). Phases 2–4 are proposals agreed with Paulius on 21 December 2026 and are not built yet.

## Why

On 21 December 2026 commit `28910a7` ("Unify self-coached RUNN coaching flow") made Ignas's adaptive RUNN coach the only planner for every self-coached runner. It hid **Build plan** in the calendar, turned the Runn trainer card off and made `/ai-coach/plans`, `/runners/:id/plan/preview` and `/plan/apply` answer 409. Self-coached runners lost the plan catalog and any way to get a new plan.

The decision: the RUNN coach stays, but as **one plan among the others**.

## Phase 1: Igno planas (shipped)

- The RUNN coach is the catalog plan **Igno planas**, id `igno-planas` (`server/adaptivePlan.ts`, `ADAPTIVE_PLAN_ID` in `server/adaptiveCoach/access.ts` and `src/lib/adaptiveCoachEntry.ts`).
- `runnCoachAvailable(user)` is true only for a real runner without a trainer whose `users.plan_id` is `igno-planas`. Everything that was gated on it (calendar button, home card, coach routes, onboarding) now follows the runner's plan choice.
- **Author.** The catalog row is created at startup and belongs to Ignas's account (`DEFAULT_ADAPTIVE_PLAN_AUTHOR` in `server/adaptivePlan.ts`; `RUNN_ADAPTIVE_PLAN_AUTHOR_EMAIL` overrides it). The owner must be a trainer or an admin. If Ignas's account does not exist or is only a runner, the plan goes to an admin (`RUNN_ADMIN_EMAILS` first), and the next start after he becomes a trainer moves it to him. Runners cannot change the plan settings after the first setup (`PUT /adaptive-coach/profile` answers 403). The author edits the text like any other plan; edits go through admin approval.
- **Who is on it.** A one-time migration (`migration.adaptive-plan.v1` in `app_settings`) puts every self-coached runner with no catalog plan on Igno planas, so nothing changes for them. Runners who had picked another catalog plan go back to it. New self-coached runners start on it.
- **Switching.** In Explore plans, Igno planas has no "try it on": the runner switches directly (`PUT /api/me/plan`) and lands in the RUNN coach. Saved calendar workouts stay; each new week is added from the RUNN coach. Switching away uses the normal try-on and switch flow, which writes weeks with the Runn trainer.
- Igno planas is never written ahead: `catalogPlanForWriting('igno-planas')` answers 409, and a runner who keeps it after joining a human trainer gets the balanced default style. Runners with a trainer or demo accounts cannot pick it.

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
- The RUNN coach already uses matching windows (`goalWindows` in `server/adaptiveCoach/macrocycle.ts`: taper 7/14/21 days, development 28/35/42 days). Igno planas stays rolling: its length is "until the goal", shown as the through-race outline.
- Plans longer than 12 weeks are written in blocks, because one Runn trainer call cannot write 20 weeks reliably.
- **New plan.** The calendar's **New plan** action asks for the goal and length and writes a new plan.

## Phase 3: pricing

- **Igno planas and any adaptive plan: monthly.** The runner pays while the plan keeps adapting (today's Runn trainer subscription, 8.90 € a month, `server/subscription.ts`).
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
- Whether runners already on Igno planas keep it free until pricing ships, or get a trial.
