---
name: runn-training-plans
description: Use when working on Runn's training plan catalog, choosing or switching a plan, coach approval of plan changes, plan preview, ratings, levels, missed-session rules or how the Runn trainer writes plans.
---

# Training plans in Runn

## Read first

- `docs/specs/training-plan-catalog.md`: what a plan is, the plan form, approval flow, levels as global modifiers, missed sessions, goal-fit warning, ratings. **Shipped in v0.2.0.**
- `docs/specs/changing-training-plan.md`: seeing the current plan, marketplace, try-it-on preview, switching, coach approval, enforce after 7 days, coach applies a plan. **Not started** at the time of writing; check `docs/README.md` for the current status.

## Model to keep in your head

- Schedule = **plan** (style: mix, lengths, intensity, rhythm, progression, signature workouts) + **level** (how much) + **runner profile** (when, towards what).
- A plan never holds a goal, distance, race date or plan length. Do not add such fields.
- Levels live in one global admin grid (`server/trainerSettings.ts`). A plan never overrides them.
- Targets are zones (Z1–Z5), race effort or pace ranges, never fixed heart rates.
- Goal fit is computed from the plan's sliders (`planFitsGoal`), not declared by the author. The warning is one line: "This plan doesn't fit your goal."
- Approved plans are versioned: edits stay off the catalog (`live` copy stays) until approved again.

## Code

| What | Where |
|---|---|
| Plan types, validation, approval, ratings, `choosePlan`, `planFitsGoal` | `server/plans.ts` (+ `server/plans.test.ts`) |
| Routes | `server/routes/plans.ts` |
| 4-week sample preview | `server/planPreview.ts` |
| Tables `plans`, `plan_ratings`; `users.plan_id`, `plan_since`; `ai_plans` | `server/db.ts` |
| Prompt that writes the runner's weeks | `server/aiCoach.ts` (uses `levelForPlan` from `server/runnerLevel.ts`) |
| Free built-in generator | `server/analytics/simpleCoach.ts` |
| Plan matching and adherence | `server/analytics/compliance.ts` |
| Goal outlook ("at risk") | `server/analytics/fitness.ts` |
| Pages | `src/pages/plans/` (catalog, editor, my plans, admin plans), `src/pages/runner/PlanBuild.tsx` |

## Rules for changes here

- Never touch past days or completed workouts when applying or switching a plan. Replace only planned workouts from the start date.
- Respect availability marks ("can't train", "low") in previews and when applying.
- One workout per day; never stack sessions; never two hard days in a row unless the plan allows it.
- Every change to a runner's plan made by someone else must be visible to the runner and their coach.
- New tables from the switching spec (`plan_assignments`, `plan_requests`, `assignment_id` on workouts) must be additive migrations in `server/db.ts`.
- Add tests next to the existing ones (`server/plans.test.ts`, `server/aiCoach.test.ts`, `server/analytics/planChronology.test.ts`) and list any new test file in `package.json` `test:server`.
