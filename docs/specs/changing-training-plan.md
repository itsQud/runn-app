# Spec: Adding and changing a training plan

> Source: [Claude Doc](https://claude.ai/artifact/1RcCyh7yxbMRCSTTvAz6MA), copied into the repo on 2026-12-19 (doc dated 2026-12-19). The repo copy is the one agents read; keep both in sync or edit here and note it in the PR.

## Problem and goals

Runners can pick a plan style today, but picking one changes nothing they can see. In Settings → Trainer, `choosePlan` only stores `plan_id` (server/plans.ts). The workouts already in the calendar stay as they were. The new style applies only the next time the Runn trainer writes a block. A runner who switches from “Long & easy” to “Sprints” sees the same Tuesday as before.

There is also no shared way for coaches to reuse a plan. A coach writes each runner’s calendar by hand, even after building an approved plan in the catalog.

**Goals**

- A runner can see which plan they are on, browse other plans, preview one on their own calendar, and switch in under a minute.
- A runner with a coach can add any marketplace plan. The coach approves it, edits it or declines it. If the coach does not answer, the runner can enforce the switch.
- A coach can apply any of their approved plans to any of their runners, then edit it per runner.
- One switch flow serves both entry points: the calendar and Settings.

## Users and principles

| Who | What they need from plans |
| --- | --- |
| Self-coached runner | Find a plan that fits their goal and level, try it, switch freely. No approval step. |
| Runner with a coach | Try a marketplace plan without going behind the coach’s back, and not get stuck if the coach is silent. |
| Coach | Apply their own plans to their runners in one step, and always know which plan each runner is on. |
| Plan author (coach) | Publish a plan once, after admin approval, and later sell it. |

**Principles**

1. **The runner can always add a plan.** Having a coach adds an approval step, not a veto that lasts forever.
2. **The coach is never surprised.** Every change to a runner’s plan reaches the coach as a notification, with the runner’s reason when given.
3. **One calendar, one workout a day.** An applied plan writes ordinary workouts into the calendar. Anyone with access can edit them afterwards.
4. **Preview before commit.** Nobody switches without seeing their own next weeks in the new plan.
5. **Two doors, one room.** The calendar button and Settings open the same marketplace and the same switch flow.

## User flows

### 1. See my plan (calendar header)

The top of the Calendar shows the active plan: name, author, “week 3 of 8”, the runner’s star rating if given, and an **Explore plans** button. A runner with no plan sees “Runn trainer’s balanced plan” and the same button. A pending request shows here too (“Waiting for Coach Jonas since Dec 18”).

### 2. Marketplace

Opened from **Explore plans** on the Calendar or from Settings → Trainer. Both open the same screen.

- One card per approved, visible plan: name, author, session mix in one line, days a week, rating for the runner’s level (once 5 ratings exist), and a **Fits your goal** or **Won’t reach your goal** badge from `planFitsGoal`.
- Filters: distance goal, days a week, author. Sort: fits my goal first, then rating.
- The runner’s current plan is marked **Current**.

### 3. Try it on

Tapping a plan opens a preview of the runner’s next 4 weeks in that plan, next to the current 4 weeks. It uses the runner’s level, availability marks and goal race, as `planPreview.ts` does for test runners. Changed days are highlighted.

The runner picks a start date: **Tomorrow** or **Next Monday** (default).

### 4. Switch

- **No coach:** the button reads **Switch plan**. On tap, the new workouts replace planned workouts from the start date. Past days and completed workouts are never touched. Garmin and the calendar feed update as they do today.
- **Has a coach:** the button reads **Ask Coach Jonas**, with an optional note (“I want more speed work before spring”). This creates a plan request (flow 5).

### 5. Coach approval

The coach gets an in-app and email notification. The request opens the same side-by-side preview, plus the runner’s note. The coach chooses one of three answers:

- **Approve:** the plan is applied from the start date as in flow 4.
- **Approve with edits:** the coach adjusts days in the preview, then approves. The edited version is applied.
- **Decline:** the coach writes a reason, which is required. The runner keeps the current plan and sees the reason.

The runner can cancel a pending request at any time. Only one request can be pending per runner; a new one replaces the old.

### 6. Enforce

If the coach has not answered after **48 hours**, both get a reminder. After **7 days** with no answer, the runner sees **Switch anyway**. Tapping it applies the plan as in flow 4 and tells the coach: “Ana switched to Sub-3:30 Marathon after 7 days without an answer.” The coach can still edit the applied workouts afterwards.

Enforce is not offered after a decline. A declined runner can send a new request with a new note.

### 7. Coach applies a plan

On a runner’s page, a coach taps **Apply plan**, picks one of their own approved plans (or any marketplace plan), sees the same preview and picks a start date. No runner approval is needed: the coach already writes this runner’s calendar. The runner is notified and sees the plan in the calendar header.

A coach can apply the same plan to several runners at once from the roster.

```mermaid
flowchart LR
  A[Runner taps Ask coach] --> B{Coach answers?}
  B -- Approve --> P[Plan applied from start date]
  B -- Approve with edits --> P
  B -- Decline + reason --> K[Runner keeps current plan; may send a new request]
  B -- No answer 48 h --> R[Reminder to both]
  R -- 7 days, no answer --> E[Runner sees Switch anyway] --> P
  N[Runner without a coach] --> P
```

Runners without a coach skip straight to “Plan applied”. After a decline, the runner can send a new request with a new note; enforce is not offered.

## Rules and edge cases

| Case | Rule |
| --- | --- |
| What gets replaced | Planned, not completed workouts from the start date to the end of the new block. Past days, completed and partial workouts stay. |
| Availability marks | “Can’t train” and “low” days are respected in the preview and when applied, as the plan writer does today. |
| Goal race | The new block ends with the plan’s taper on race day when a goal race is set. A plan that can’t reach the goal shows “Won’t reach your goal” and asks for a second tap to confirm. |
| Coach edits after apply | Allowed on any day, at any time. Edits do not change the plan in the marketplace. |
| Runner edits after apply | Same as today: availability marks and day edits the runner already has. |
| Runner has two coaches | Out of scope; Runn allows one personal coach today. |
| Runner with coach and Runn trainer | The request goes to the personal coach. The Runn trainer then writes future blocks in the new plan’s style. |
| Plan edited by its author after apply | Runners keep the version they applied. A new approved version shows “Update available” in the calendar header, through the same switch flow. |
| Plan hidden or removed from the marketplace | Runners already on it keep their workouts. The header shows “No longer in the marketplace”. |
| Coach leaves or is removed | A pending request is cancelled, and the runner switches directly from then on. |
| Second request while one is pending | The new request replaces the old one; the coach sees only the latest. |
| Garmin | Changed days are re-sent through the existing “send what changed” logic. |
| Ratings | The 14-day rating clock (`RATING_AFTER_DAYS`) starts on the day the plan is applied, not the day it is requested. |

## Data and API changes

Today `users.plan_id` and `plan_since` hold the chosen style and nothing else. The changes below make an applied plan a dated block with a history.

**New table `plan_assignments`:** one row per plan applied to a runner.

| Column | Meaning |
| --- | --- |
| `id`, `runner_id`, `plan_id`, `plan_version` | Which approved version was applied |
| `start_date`, `end_date` | The block’s dates |
| `applied_by` | Runner, coach or Runn trainer (user id) |
| `ended_at` | Set when another assignment replaces it |

`users.plan_id` stays as a pointer to the active assignment’s plan, so the Runn trainer prompt keeps working.

**New table `plan_requests`:** `id`, `runner_id`, `coach_id`, `plan_id`, `plan_version`, `start_date`, `note`, `status` (pending, approved, edited, declined, cancelled, enforced), `decline_reason`, `created_at`, `reminded_at`, `resolved_at`.

**Workouts:** add `assignment_id` to planned workouts, so the app knows which days came from which plan and what to replace on the next switch.

**Endpoints**

- `GET /api/runners/:id/plan`: active assignment, pending request, “update available”.
- `POST /api/runners/:id/plan/preview`: next 4 weeks for a plan and start date (reuses `planPreview.ts`).
- `POST /api/runners/:id/plan/apply`: runner without coach, or coach for their runner.
- `POST /api/runners/:id/plan/requests`, then `POST /api/plan-requests/:id/approve | decline | cancel | enforce`. `approve` takes optional edited workouts.
- `POST /api/coach/plans/:planId/apply` with a list of runner ids and a start date.

**Jobs:** the existing daily job sends the 48-hour reminder and opens **Switch anyway** at 7 days.

## Phasing

1. **Phase 1: switching that works.** Calendar header, shared marketplace screen, try-it-on preview, switch for runners without a coach, `plan_assignments`. This alone fixes the “switching does nothing” bug.
2. **Phase 2: coach in the loop.** Plan requests, approve / approve with edits / decline, reminders, enforce after 7 days, coach notifications.
3. **Phase 3: coach applies plans.** Apply plan on a runner’s page and in bulk from the roster.

## Non-goals

- Plan pricing and payments to authors. Coaches will sell plans later; that needs its own spec.
- “Hire this plan’s author as your coach” upsell. Worth testing after Phase 2.
- Renaming Calendar to Plan. Decide separately; the page also shows completed runs.
- Mixing two plans at once.

## Success metrics

| Metric | Why it matters |
| --- | --- |
| Share of runners who open the marketplace in their first 30 days | The entry point is found |
| Preview-to-switch rate | The preview convinces |
| Median time from request to coach answer | Approval does not stall runners |
| Share of requests that end in enforce | High numbers mean coaches ignore requests |
| Plan adherence in the 4 weeks after a switch vs. the 4 weeks before | Switching helps runners train, not just browse |
| Plans applied by coaches per coach per month | Coaches reuse their plans |

## Open questions

- [ ] Is 7 days the right wait before enforce, or should it be shorter close to a goal race?
- [ ] Should a coach be able to turn off enforce for a specific runner (for example, one in the last 6 weeks before a marathon)?
- [ ] Can a coach apply another coach’s marketplace plan to their runners once pricing exists?
- [ ] Does “approve with edits” save the coach’s version as a new private plan they can reuse?
