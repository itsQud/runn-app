// Adding and changing a training plan (docs/PLAN.md, "Switching plans").
//
// A catalog plan is a style; switching to one means the Runn trainer writes the runner's next weeks in
// that style. The weeks are a normal ai_plans draft, so the runner (and their trainer) can look at them
// before anything in the calendar changes.
//
//   - A runner activates a plan themselves. For now that includes runners with a trainer.
//   - With RUNN_PLAN_APPROVAL=1 a runner with a trainer asks them first (plan_requests). The trainer approves, approves with
//     edits, or declines with a reason. After 48 hours without an answer both get a reminder; after
//     7 days the runner may switch anyway ("enforce").
//   - A trainer can apply any catalog plan to any of their runners.
//
// Every applied plan is kept in plan_assignments, which also gives the calendar header its
// "week 3 of 8".

import { HttpError, randomUUID, USER_COLUMNS, type User } from './auth.ts';
import { all, get, getIntegration, run, tx } from './db.ts';
import { addDays, daysBetween, isDate, startOfWeek, todayLocal } from './analytics/dates.ts';
import type { WorkoutKind } from './analytics/compliance.ts';
import { requestAiPlan, shortUpdateEnd, type AiPlan, type AiPlanRequest, type KeptWeeks } from './aiCoach.ts';
import { getProfile, planRequestFromAnswers } from './onboarding.ts';
import { listActivities } from './activities.ts';
import { assessLevel, levelInfo, type RunnerLevel } from './runnerLevel.ts';
import { balancedStyle, getPlan, planFitsGoal } from './plans.ts';
import { getGoal, getWorkouts } from './runnerData.ts';
import { pushToGarmin } from './garmin/workouts.ts';
import { sendNotice } from './email.ts';
import { num, t, withLang } from './i18n.ts';

export const REMIND_AFTER_H = 48;
export const ENFORCE_AFTER_DAYS = 7;
const DAY_MS = 86400_000;
/** Plans one runner can have written in 24 hours; every one is a paid request. */
export const PLANS_PER_DAY = 10;
/** How long after activating a plan the runner can go back to the one before. */
export const UNDO_DAYS = 7;

/** Whether a runner with a personal trainer has to ask them. Off while activating plans is being tried out. */
export const approvalNeeded = () => process.env.RUNN_PLAN_APPROVAL === '1';

export type StartChoice = 'tomorrow' | 'monday';
export type RequestStatus = 'pending' | 'approved' | 'edited' | 'declined' | 'cancelled' | 'enforced';
export type AppliedVia = 'runner' | 'trainer' | 'request' | 'enforced';

// ---------- Storage ----------

interface AiPlanRow {
  id: string;
  runner_id: string;
  status: 'draft' | 'applied' | 'discarded';
  from_date: string;
  to_date: string;
  request: string;
  result: string;
  model: string;
  created_at: string;
  applied_at: string | null;
}

interface RequestRow {
  id: string;
  runner_id: string;
  coach_id: string;
  plan_id: string | null;
  plan_version: number | null;
  ai_plan_id: string;
  start_date: string;
  note: string | null;
  status: RequestStatus;
  decline_reason: string | null;
  created_at: string;
  reminded_at: string | null;
  resolved_at: string | null;
}

interface AssignmentRow {
  id: string;
  runner_id: string;
  plan_id: string | null;
  plan_version: number | null;
  ai_plan_id: string | null;
  start_date: string;
  end_date: string;
  applied_by: string;
  applied_via: AppliedVia;
  created_at: string;
  ended_at: string | null;
  replaced: string | null;
}

/** What the weeks were fitted to, shown next to them. */
export interface PlanBasis {
  level: RunnerLevel;
  /** Short lines: the last 12 months, then the last 12 weeks (weekly distance, longest run, fitness). */
  reasons: string[];
  goal: { name: string; date: string; distanceM: number; fits: boolean } | null;
}

export interface SwitchPreview extends AiPlan {
  id: string;
  from: string;
  to: string;
  planId: string | null;
  planVersion: number | null;
  replacesCount: number;
  basis: PlanBasis;
  /** What the calendar holds for the same dates now, in the same shape, for the side-by-side view. */
  current: { from: string; to: string; weeks: AiPlan['weeks']; workouts: AiPlan['workouts'] };
}

const userById = (id: string) => get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, id) ?? null;

function readDraft(id: string): AiPlanRow | null {
  return get<AiPlanRow>('SELECT * FROM ai_plans WHERE id = ?', id) ?? null;
}

/** Week rows (Monday starts) covering from..to, for showing the current calendar like a plan. */
function weekStarts(from: string, to: string) {
  const out: string[] = [];
  for (let d = startOfWeek(from); d <= to; d = addDays(d, 7)) out.push(d);
  return out;
}

function basisFor(runnerId: string, planId: string | null): PlanBasis {
  const goal = getGoal(runnerId);
  const style = (planId ? getPlan(planId)?.live : null) ?? balancedStyle();
  const year = listActivities(runnerId, { from: addDays(todayLocal(), -365) }).filter((a) => a.isRun && (a.distanceM ?? 0) > 500).map((a) => a.distanceM! / 1000);
  return {
    level: levelInfo(runnerId).level,
    reasons: [...(year.length ? [t('Last 12 months: {n} runs, the longest {km} km', { n: year.length, km: num(Math.max(...year)) })] : []), ...assessLevel(runnerId).reasons],
    goal: goal && goal.raceDate >= todayLocal() ? { name: goal.raceName, date: goal.raceDate, distanceM: goal.distanceM, fits: planFitsGoal(style, goal.distanceM) } : null,
  };
}

function toPreview(row: AiPlanRow): SwitchPreview {
  const plan = JSON.parse(row.result) as AiPlan;
  const req = JSON.parse(row.request) as AiPlanRequest;
  const current = getWorkouts(row.runner_id, row.from_date, row.to_date)
    .filter((w) => w.kind !== 'rest')
    .map(({ id: _id, ...w }) => {
      void _id;
      return w;
    });
  return {
    ...plan,
    id: row.id,
    from: row.from_date,
    to: row.to_date,
    planId: req.planId ?? null,
    planVersion: req.planVersion ?? null,
    // Everything planned from the first day on makes way, also after the block's last day; races stay.
    replacesCount: row.status === 'draft' ? getWorkouts(row.runner_id, row.from_date).filter((w) => w.kind !== 'rest' && w.kind !== 'race').length : 0,
    basis: basisFor(row.runner_id, req.planId ?? null),
    current: {
      from: row.from_date,
      to: row.to_date,
      weeks: weekStarts(row.from_date, row.to_date).map((weekStart) => ({ weekStart, focus: '', targetKm: 0 })),
      workouts: current,
    },
  };
}

// ---------- Who may do what ----------

/** The runner themselves, or their personal trainer. */
function actorFor(actor: User, runnerId: string): { runner: User; asTrainer: boolean } {
  const runner = actor.id === runnerId ? actor : userById(runnerId);
  if (!runner || runner.role !== 'runner') throw new HttpError(404, t('Runner not found.'));
  if (actor.id === runner.id) return { runner, asTrainer: false };
  if (actor.role === 'trainer' && runner.coach_id === actor.id) return { runner, asTrainer: true };
  throw new HttpError(403, t("You don't have access to this runner."));
}

export function startDateFor(choice: StartChoice, today = todayLocal()): string {
  return choice === 'tomorrow' ? addDays(today, 1) : addDays(startOfWeek(today), 7);
}

/** The block's length and days: the wizard answers when there are some, else the last request, else 4 weeks × 4 days. */
function baseRequest(runner: User): AiPlanRequest {
  const profile = getProfile(runner.id);
  if (profile?.completedAt) {
    const r = planRequestFromAnswers(profile.answers, levelInfo(runner.id).level);
    return { ...r, weeks: Math.min(8, Math.max(4, r.weeks)) };
  }
  const last = get<{ request: string }>(`SELECT request FROM ai_plans WHERE runner_id = ? ORDER BY created_at DESC LIMIT 1`, runner.id);
  if (last) {
    const r = JSON.parse(last.request) as AiPlanRequest;
    return { engine: 'ai', quality: r.quality ?? 'mixed', weeks: Math.min(8, Math.max(4, r.weeks ?? 4)), daysPerWeek: r.daysPerWeek ?? 4, longRunDay: r.longRunDay ?? 6, notes: '' };
  }
  return { engine: 'ai', quality: 'mixed', weeks: 4, daysPerWeek: 4, longRunDay: 6, notes: '' };
}

/** Everything besides the runs that decides what the weeks look like. When it changes, all weeks are written again. */
function basisKey(runner: User, planId: string | null, r: AiPlanRequest): string {
  const g = getGoal(runner.id);
  return JSON.stringify([
    planId,
    planId ? (getPlan(planId)?.liveVersion ?? null) : null,
    levelInfo(runner.id).level,
    g ? [g.raceDate, g.distanceM, g.targetTimeS, g.surface ?? null] : null,
    getProfile(runner.id)?.answers.injury ?? null,
    r.daysPerWeek,
    r.daysPerWeekOptions ?? null,
    r.longRunDay,
    r.longRunDays ?? null,
    r.quality,
  ]);
}

/**
 * The later weeks a quick update can leave alone: "Update" then writes only the rest of this week and the next one.
 * Undefined = everything has to be written: another plan, a changed goal, level or wishes, or no weeks left after that.
 */
export function keptWeeks(runner: User, planId: string | null, request: AiPlanRequest, from: string): KeptWeeks | undefined {
  const block = get<AssignmentRow>('SELECT * FROM plan_assignments WHERE runner_id = ? AND ended_at IS NULL ORDER BY created_at DESC LIMIT 1', runner.id);
  const after = shortUpdateEnd(from);
  const draft = block?.ai_plan_id ? readDraft(block.ai_plan_id) : null;
  if (!block || !draft || (block.plan_id ?? null) !== planId || block.end_date <= after) return undefined;
  const old = JSON.parse(draft.request) as AiPlanRequest;
  if (old.basis !== undefined) {
    if (old.basis !== request.basis) return undefined;
  } else {
    // Weeks from before the basis was noted: compare what is known about them.
    const goalAt = get<{ updated_at: string }>('SELECT updated_at FROM goals WHERE runner_id = ?', runner.id)?.updated_at;
    const same = old.daysPerWeek === request.daysPerWeek && old.longRunDay === request.longRunDay && old.quality === request.quality && (old.planVersion ?? null) === (planId ? (getPlan(planId)?.liveVersion ?? null) : null);
    if (!same || (goalAt && goalAt > draft.created_at)) return undefined;
  }
  const race = getGoal(runner.id)?.raceDate;
  if (race && race >= from && race <= after) return undefined;
  const workouts = getWorkouts(runner.id, addDays(after, 1), block.end_date)
    .filter((w) => w.kind !== 'rest')
    .map((w) => ({ date: w.date, kind: w.kind, title: w.title, distanceM: w.distanceM, durationS: w.durationS, paceSPerKm: w.paceSPerKm, notes: w.notes }));
  if (!workouts.length) return undefined;
  return { after, to: block.end_date, workouts, weeks: (JSON.parse(draft.result) as AiPlan).weeks };
}

// ---------- Try it on ----------

const writing = new Set<string>();
export const isWriting = (runnerId: string) => writing.has(runnerId);

/**
 * Writes the runner's next weeks in another plan (a draft: nothing in the calendar changes yet).
 * With `update` (the plan they already have) only the nearest two weeks are written when the later ones still hold.
 */
export async function previewSwitch(actor: User, runnerId: string, planId: string | null, start: StartChoice, update = false): Promise<SwitchPreview> {
  const { runner } = actorFor(actor, runnerId);
  if (planId) {
    const p = getPlan(planId);
    if (!p?.live || p.hidden) throw new HttpError(404, t('That plan is not in the catalog.'));
  }
  const recent = get<{ n: number }>('SELECT COUNT(*) AS n FROM ai_plans WHERE runner_id = ? AND created_at >= ?', runner.id, new Date(Date.now() - DAY_MS).toISOString())?.n ?? 0;
  if (recent >= PLANS_PER_DAY) throw new HttpError(429, t('You can try {n} plans a day. Come back tomorrow.', { n: PLANS_PER_DAY }));
  if (writing.has(runner.id)) throw new HttpError(409, t('The plan is already being written.'));
  writing.add(runner.id);
  try {
    const request: AiPlanRequest = { ...baseRequest(runner), usePlanId: planId, startDate: startDateFor(start) };
    request.basis = basisKey(runner, planId, request);
    const { plan, from, to, model } = await requestAiPlan(runner, request, update ? keptWeeks(runner, planId, request, request.startDate!) : undefined);
    delete request.usePlanId;
    const id = randomUUID();
    tx(() => {
      // Drafts that a pending request still points at stay; other drafts are replaced.
      run(
        `UPDATE ai_plans SET status = 'discarded' WHERE runner_id = ? AND status = 'draft' AND id NOT IN (SELECT ai_plan_id FROM plan_requests WHERE status = 'pending')`,
        runner.id,
      );
      run(
        `INSERT INTO ai_plans (id, runner_id, status, from_date, to_date, request, result, model, created_at) VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?)`,
        id,
        runner.id,
        from,
        to,
        JSON.stringify(request),
        JSON.stringify(plan),
        model,
        new Date().toISOString(),
      );
    });
    return toPreview(readDraft(id)!);
  } finally {
    writing.delete(runner.id);
  }
}

export function getPreview(actor: User, runnerId: string, draftId: string): SwitchPreview {
  const { runner } = actorFor(actor, runnerId);
  const row = readDraft(draftId);
  if (!row || row.runner_id !== runner.id) throw new HttpError(404, t('That plan no longer exists.'));
  return toPreview(row);
}

// ---------- Applying ----------

const KINDS: WorkoutKind[] = ['easy', 'long', 'tempo', 'intervals', 'recovery', 'race'];

/** A trainer's edits to the draft: only days inside the block, one per day, sane numbers. */
export function cleanEditedWorkouts(input: unknown, from: string, to: string): AiPlan['workouts'] {
  if (!Array.isArray(input)) throw new HttpError(400, t('The edited plan is not valid.'));
  const seen = new Set<string>();
  const out: AiPlan['workouts'] = [];
  for (const raw of input.slice(0, 200)) {
    const w = (raw ?? {}) as Record<string, unknown>;
    if (!isDate(w.date) || w.date < from || w.date > to || seen.has(w.date)) continue;
    const kind = KINDS.includes(w.kind as WorkoutKind) ? (w.kind as WorkoutKind) : 'easy';
    const dist = Number(w.distanceM);
    const pace = Number(w.paceSPerKm);
    const dur = Number(w.durationS);
    seen.add(w.date);
    out.push({
      date: w.date,
      kind,
      title: (typeof w.title === 'string' ? w.title.replace(/\s+/g, ' ').trim().slice(0, 80) : '') || t('Run'),
      distanceM: Number.isFinite(dist) && dist > 0 ? Math.min(Math.round(dist), 45000) : undefined,
      durationS: Number.isFinite(dur) && dur > 0 ? Math.min(Math.round(dur), 6 * 3600) : undefined,
      paceSPerKm: Number.isFinite(pace) && pace >= 150 && pace <= 900 ? Math.round(pace) : undefined,
      notes: typeof w.notes === 'string' && w.notes.trim() ? w.notes.trim().slice(0, 1000) : undefined,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

type WorkoutRow = { id: string; runner_id: string; date: string; kind: WorkoutKind; title: string; distance_m: number | null; duration_s: number | null; pace_s_per_km: number | null; notes: string | null; updated_at: string };
interface Replaced {
  planId: string | null;
  workouts: WorkoutRow[];
}

/** The watch gets the changed days; a failure here never undoes the switch. */
function updateWatch(runnerId: string) {
  if (getIntegration(runnerId, 'garmin')) pushToGarmin(runnerId).catch((err) => console.warn('[plan-switch] garmin', err instanceof Error ? err.message : err));
}

/**
 * Puts a draft in the calendar: planned workouts from its first day on are replaced, also those after
 * its last day, so no weeks of an older plan are left behind it (the block starts tomorrow at the
 * earliest, so nothing already run is touched; races stay). The runner's plan becomes the draft's
 * plan, and the switch is recorded with what it replaced.
 */
function applyDraft(row: AiPlanRow, by: User, via: AppliedVia, edited?: AiPlan['workouts']) {
  if (row.status !== 'draft') throw new HttpError(409, t('That plan was already applied or discarded.'));
  const plan = JSON.parse(row.result) as AiPlan;
  const req = JSON.parse(row.request) as AiPlanRequest;
  const workouts = edited ?? plan.workouts;
  const today = todayLocal();
  const from = row.from_date > today ? row.from_date : addDays(today, 1);
  const now = new Date().toISOString();
  const planId = req.planId ?? null;
  tx(() => {
    const current = get<{ plan_id: string | null }>('SELECT plan_id FROM users WHERE id = ?', row.runner_id)?.plan_id ?? null;
    const before = all<WorkoutRow>('SELECT * FROM workouts WHERE runner_id = ? AND date >= ?', row.runner_id, from);
    const raceDays = new Set(before.filter((w) => w.kind === 'race').map((w) => w.date));
    const replaced = JSON.stringify({ planId: current, workouts: before.filter((w) => w.kind !== 'race') } satisfies Replaced);
    run("DELETE FROM workouts WHERE runner_id = ? AND date >= ? AND kind <> 'race'", row.runner_id, from);
    for (const w of workouts) {
      if (w.date < from || raceDays.has(w.date)) continue;
      run(
        `INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        randomUUID(),
        row.runner_id,
        w.date,
        w.kind,
        w.title,
        w.distanceM ?? null,
        w.durationS ?? null,
        w.paceSPerKm ?? null,
        w.notes ?? null,
        now,
      );
    }
    if (edited) run('UPDATE ai_plans SET result = ? WHERE id = ?', JSON.stringify({ ...plan, workouts: edited }), row.id);
    run(`UPDATE ai_plans SET status = 'discarded' WHERE runner_id = ? AND status = 'applied'`, row.runner_id);
    run(`UPDATE ai_plans SET status = 'applied', applied_at = ? WHERE id = ?`, now, row.id);
    if (current !== planId) run('UPDATE users SET plan_id = ?, plan_since = ? WHERE id = ?', planId, planId ? now : null, row.runner_id);
    run('UPDATE plan_assignments SET ended_at = ? WHERE runner_id = ? AND ended_at IS NULL', now, row.runner_id);
    run(
      `INSERT INTO plan_assignments (id, runner_id, plan_id, plan_version, ai_plan_id, start_date, end_date, applied_by, applied_via, created_at, replaced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      randomUUID(),
      row.runner_id,
      planId,
      req.planVersion ?? null,
      row.id,
      row.from_date,
      row.to_date,
      by.id,
      via,
      now,
      replaced,
    );
  });
  updateWatch(row.runner_id);
  return { applied: workouts.filter((w) => w.date >= from).length, from, to: row.to_date };
}

/** "Activate" (the runner) and "Apply plan" (the runner's trainer). */
export function applySwitch(actor: User, runnerId: string, draftId: string) {
  const { runner, asTrainer } = actorFor(actor, runnerId);
  if (!asTrainer && runner.coach_id && approvalNeeded()) throw new HttpError(409, t('Ask your trainer first: they approve plan changes.'));
  const row = readDraft(draftId);
  if (!row || row.runner_id !== runner.id) throw new HttpError(404, t('That plan no longer exists.'));
  const pending = get<RequestRow>(`SELECT * FROM plan_requests WHERE ai_plan_id = ? AND status = 'pending'`, row.id);
  const result = applyDraft(row, actor, asTrainer ? 'trainer' : 'runner');
  if (pending) resolve(pending.id, asTrainer ? 'approved' : 'cancelled');
  // The runner chose for themselves: an older question to the trainer is moot.
  if (!asTrainer) cancelRequestsForRunner(runner.id);
  if (asTrainer) void notify(runner, 'applied', { trainer: actor.name, plan: planName(JSON.parse(row.request).planId ?? null) });
  return result;
}

/** The open block the runner activated themselves in the last days, if they can still go back from it. */
function undoable(runnerId: string): (AssignmentRow & { replaced: string }) | undefined {
  const a = get<AssignmentRow>('SELECT * FROM plan_assignments WHERE runner_id = ? AND ended_at IS NULL ORDER BY created_at DESC LIMIT 1', runnerId);
  const since = new Date(Date.now() - UNDO_DAYS * DAY_MS).toISOString();
  return a?.replaced && a.applied_via === 'runner' && a.created_at >= since ? (a as AssignmentRow & { replaced: string }) : undefined;
}

/** "Go back to the previous plan": the coming days get their old sessions back; today, the past and races stay. */
export function undoSwitch(actor: User, runnerId: string, today = todayLocal()) {
  const { runner, asTrainer } = actorFor(actor, runnerId);
  const a = asTrainer ? undefined : undoable(runner.id);
  if (!a) throw new HttpError(409, t('There is no earlier plan to go back to.'));
  const old = JSON.parse(a.replaced) as Replaced;
  const from = a.start_date > today ? a.start_date : addDays(today, 1);
  const now = new Date().toISOString();
  let restored = 0;
  tx(() => {
    // After the block's last day only what was added since is there; it stays, and the old sessions fill the other days.
    run("DELETE FROM workouts WHERE runner_id = ? AND date >= ? AND date <= ? AND kind <> 'race'", runner.id, from, a.end_date);
    for (const w of old.workouts) {
      if (w.date < from) continue;
      restored += Number(
        run(
          'INSERT OR IGNORE INTO workouts (id, runner_id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          w.id, runner.id, w.date, w.kind, w.title, w.distance_m, w.duration_s, w.pace_s_per_km, w.notes, now,
        ).changes,
      );
    }
    run('UPDATE users SET plan_id = ?, plan_since = ? WHERE id = ?', old.planId, old.planId ? now : null, runner.id);
    run('UPDATE plan_assignments SET ended_at = ? WHERE id = ?', now, a.id);
    if (a.ai_plan_id) run("UPDATE ai_plans SET status = 'discarded' WHERE id = ?", a.ai_plan_id);
    // The block that ended when this one began runs on.
    run('UPDATE plan_assignments SET ended_at = NULL WHERE id = (SELECT id FROM plan_assignments WHERE runner_id = ? AND ended_at = ? AND id <> ? ORDER BY created_at DESC LIMIT 1)', runner.id, a.created_at, a.id);
  });
  updateWatch(runner.id);
  return { restored };
}

/** Throws the draft away (the calendar stays as it is). */
export function discardPreview(actor: User, runnerId: string, draftId: string) {
  const { runner } = actorFor(actor, runnerId);
  const row = readDraft(draftId);
  if (!row || row.runner_id !== runner.id) throw new HttpError(404, t('That plan no longer exists.'));
  if (get(`SELECT 1 FROM plan_requests WHERE ai_plan_id = ? AND status = 'pending'`, row.id)) throw new HttpError(409, t('This plan is waiting for your trainer. Cancel the request instead.'));
  if (row.status === 'draft') run(`UPDATE ai_plans SET status = 'discarded' WHERE id = ?`, row.id);
}

// ---------- Requests to the trainer ----------

export interface PlanRequest {
  id: string;
  runnerId: string;
  runnerName: string;
  coachId: string;
  coachName: string;
  planId: string | null;
  planName: string;
  draftId: string;
  startDate: string;
  note: string | null;
  status: RequestStatus;
  declineReason: string | null;
  createdAt: string;
  resolvedAt: string | null;
  /** When the runner may switch anyway (pending requests only). */
  enforceFrom: string | null;
  canEnforce: boolean;
}

export function planName(planId: string | null): string {
  if (!planId) return t('Balanced (default)');
  return getPlan(planId)?.live?.name ?? t('A training plan');
}

function toRequest(r: RequestRow, now = Date.now()): PlanRequest {
  const enforceAt = Date.parse(r.created_at) + ENFORCE_AFTER_DAYS * DAY_MS;
  return {
    id: r.id,
    runnerId: r.runner_id,
    runnerName: userById(r.runner_id)?.name ?? '',
    coachId: r.coach_id,
    coachName: userById(r.coach_id)?.name ?? '',
    planId: r.plan_id,
    planName: planName(r.plan_id),
    draftId: r.ai_plan_id,
    startDate: r.start_date,
    note: r.note,
    status: r.status,
    declineReason: r.decline_reason,
    createdAt: r.created_at,
    resolvedAt: r.resolved_at,
    enforceFrom: r.status === 'pending' ? new Date(enforceAt).toISOString() : null,
    canEnforce: r.status === 'pending' && now >= enforceAt,
  };
}

function mustRequest(id: string): RequestRow {
  const r = get<RequestRow>('SELECT * FROM plan_requests WHERE id = ?', id);
  if (!r) throw new HttpError(404, t('That request no longer exists.'));
  return r;
}

function resolve(id: string, status: RequestStatus, reason: string | null = null) {
  run('UPDATE plan_requests SET status = ?, decline_reason = ?, resolved_at = ? WHERE id = ?', status, reason, new Date().toISOString(), id);
}

/** "Ask my trainer": the runner sends a draft to their trainer, with an optional note. */
export function createRequest(runner: User, draftId: string, note: string): PlanRequest {
  if (runner.role !== 'runner') throw new HttpError(403, t('Only runners can do this.'));
  if (!runner.coach_id) throw new HttpError(409, t('You don’t have a personal trainer: switch the plan yourself.'));
  const row = readDraft(draftId);
  if (!row || row.runner_id !== runner.id) throw new HttpError(404, t('That plan no longer exists.'));
  if (row.status !== 'draft') throw new HttpError(409, t('That plan was already applied or discarded.'));
  const req = JSON.parse(row.request) as AiPlanRequest;
  const id = randomUUID();
  const now = new Date().toISOString();
  tx(() => {
    // One pending request per runner: a new one replaces the old.
    for (const old of all<RequestRow>(`SELECT * FROM plan_requests WHERE runner_id = ? AND status = 'pending'`, runner.id)) {
      resolve(old.id, 'cancelled');
      if (old.ai_plan_id !== row.id) run(`UPDATE ai_plans SET status = 'discarded' WHERE id = ? AND status = 'draft'`, old.ai_plan_id);
    }
    run(
      `INSERT INTO plan_requests (id, runner_id, coach_id, plan_id, plan_version, ai_plan_id, start_date, note, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      id,
      runner.id,
      runner.coach_id,
      req.planId ?? null,
      req.planVersion ?? null,
      row.id,
      row.from_date,
      note.trim().slice(0, 500) || null,
      now,
    );
  });
  const coach = userById(runner.coach_id);
  if (coach) void notify(coach, 'request', { runner: runner.name, plan: planName(req.planId ?? null), note: note.trim(), runnerId: runner.id });
  return toRequest(mustRequest(id));
}

function trainerRequest(trainer: User, id: string): RequestRow {
  const r = mustRequest(id);
  const runner = userById(r.runner_id);
  if (trainer.role !== 'trainer' || !runner || runner.coach_id !== trainer.id) throw new HttpError(403, t("You don't have access to this runner."));
  if (r.status !== 'pending') throw new HttpError(409, t('This request was already answered.'));
  return r;
}

/** The trainer's answer: approve (optionally with their edits to the days) or decline with a reason. */
export function answerRequest(trainer: User, id: string, answer: { approve: true; workouts?: unknown } | { approve: false; reason: string }) {
  const r = trainerRequest(trainer, id);
  const runner = userById(r.runner_id)!;
  const row = readDraft(r.ai_plan_id);
  if (!answer.approve) {
    const reason = answer.reason.trim().slice(0, 500);
    if (!reason) throw new HttpError(400, t('Tell the runner why (a sentence is enough).'));
    resolve(r.id, 'declined', reason);
    if (row?.status === 'draft') run(`UPDATE ai_plans SET status = 'discarded' WHERE id = ?`, row.id);
    void notify(runner, 'declined', { trainer: trainer.name, plan: planName(r.plan_id), reason });
    return { request: toRequest(mustRequest(r.id)) };
  }
  if (!row) throw new HttpError(404, t('That plan no longer exists.'));
  const edited = answer.workouts !== undefined ? cleanEditedWorkouts(answer.workouts, row.from_date, row.to_date) : undefined;
  const result = applyDraft(row, trainer, 'request', edited);
  resolve(r.id, edited ? 'edited' : 'approved');
  void notify(runner, edited ? 'edited' : 'approved', { trainer: trainer.name, plan: planName(r.plan_id) });
  return { request: toRequest(mustRequest(r.id)), ...result };
}

export function cancelRequest(runner: User, id: string) {
  const r = mustRequest(id);
  if (r.runner_id !== runner.id) throw new HttpError(403, t("You don't have access to this runner."));
  if (r.status !== 'pending') throw new HttpError(409, t('This request was already answered.'));
  resolve(r.id, 'cancelled');
  run(`UPDATE ai_plans SET status = 'discarded' WHERE id = ? AND status = 'draft'`, r.ai_plan_id);
  return toRequest(mustRequest(r.id));
}

/** "Switch anyway": after 7 days without an answer the runner applies the plan themselves. */
export function enforceRequest(runner: User, id: string, now = Date.now()) {
  const r = mustRequest(id);
  if (r.runner_id !== runner.id) throw new HttpError(403, t("You don't have access to this runner."));
  if (r.status !== 'pending') throw new HttpError(409, t('This request was already answered.'));
  if (!toRequest(r, now).canEnforce) throw new HttpError(409, t('Your trainer has {n} days to answer first.', { n: ENFORCE_AFTER_DAYS }));
  const row = readDraft(r.ai_plan_id);
  if (!row) throw new HttpError(404, t('That plan no longer exists.'));
  const result = applyDraft(row, runner, 'enforced');
  resolve(r.id, 'enforced');
  const coach = userById(r.coach_id);
  if (coach) void notify(coach, 'enforced', { runner: runner.name, plan: planName(r.plan_id), runnerId: runner.id, days: ENFORCE_AFTER_DAYS });
  return { request: toRequest(mustRequest(r.id)), ...result };
}

/** Pending requests from a trainer's runners, oldest first. */
export function trainerRequests(trainer: User): PlanRequest[] {
  return all<RequestRow>(
    `SELECT r.* FROM plan_requests r JOIN users u ON u.id = r.runner_id WHERE r.status = 'pending' AND u.coach_id = ? ORDER BY r.created_at`,
    trainer.id,
  ).map((r) => toRequest(r));
}

// ---------- The calendar header ----------

export interface PlanStatus {
  plan: { id: string | null; name: string; authorName: string | null; version: number | null } ;
  block: { from: string; to: string; week: number; weeks: number; appliedVia: AppliedVia; appliedByName: string } | null;
  pending: PlanRequest | null;
  /** The last answer from the trainer in the past 14 days, so the runner sees it once it arrives. */
  lastAnswer: PlanRequest | null;
  /** A newer approved version of the plan exists. */
  updateAvailable: boolean;
  /** The plan was hidden or removed from the marketplace. */
  retired: boolean;
  hasTrainer: boolean;
  /** The runner has to ask their trainer before a plan changes. */
  needsApproval: boolean;
  /** The runner can still go back to the plan they had before this one. */
  canUndo: boolean;
  trainerName: string | null;
  writing: boolean;
  /** A recent run went well past the plan, and the coming weeks were written without knowing about it. */
  ranMore: RanMore | null;
}

export interface RanMore { date: string; plannedM: number; ranM: number }
/** Well past the plan: a fifth more than planned, and at least this much. */
const RAN_MORE_SHARE = 1.2;
const RAN_MORE_M = 2000;
const RAN_MORE_DAYS = 7;

/** The latest day of the past week on which the runner ran well past the plan after its weeks were written. */
function ranMoreThanPlanned(runnerId: string, block: AssignmentRow, today: string): RanMore | null {
  const draft = block.ai_plan_id ? readDraft(block.ai_plan_id) : null;
  const seen = draft ? (JSON.parse(draft.request) as AiPlanRequest).lastRunAt : undefined;
  // Older plans did not note what they knew: a run on the day the plan was written may have arrived after it.
  const isNew = (a: { start: string; date: string }) => (seen === undefined ? a.date >= todayLocal(new Date(draft?.created_at ?? block.created_at)) : seen === null || a.start > seen);
  const from = addDays(today, -RAN_MORE_DAYS + 1);
  const runs = listActivities(runnerId, { from, to: today }).filter((a) => a.isRun);
  for (const w of getWorkouts(runnerId, from, today).reverse()) {
    if (w.kind === 'rest' || w.kind === 'race' || !w.distanceM) continue;
    const day = runs.filter((a) => a.date === w.date);
    const ranM = day.reduce((s, a) => s + (a.distanceM ?? 0), 0);
    if (ranM >= w.distanceM * RAN_MORE_SHARE && ranM - w.distanceM >= RAN_MORE_M && day.some(isNew)) return { date: w.date, plannedM: w.distanceM, ranM };
  }
  return null;
}

export function planStatus(actor: User, runnerId: string, today = todayLocal()): PlanStatus {
  const { runner } = actorFor(actor, runnerId);
  const planId = get<{ plan_id: string | null }>('SELECT plan_id FROM users WHERE id = ?', runner.id)?.plan_id ?? null;
  const p = planId ? getPlan(planId) : null;
  // Only a block written in the runner's current plan counts; an older plan's block is history.
  const open = get<AssignmentRow>(`SELECT * FROM plan_assignments WHERE runner_id = ? AND ended_at IS NULL ORDER BY created_at DESC LIMIT 1`, runner.id);
  const a = open && (open.plan_id ?? null) === planId ? open : undefined;
  const pendingRow = get<RequestRow>(`SELECT * FROM plan_requests WHERE runner_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1`, runner.id);
  const since = new Date(Date.now() - 14 * DAY_MS).toISOString();
  const answered = get<RequestRow>(
    `SELECT * FROM plan_requests WHERE runner_id = ? AND status IN ('approved', 'edited', 'declined') AND resolved_at >= ? ORDER BY resolved_at DESC LIMIT 1`,
    runner.id,
    since,
  );
  const weeks = a ? Math.max(1, Math.ceil((daysBetween(a.start_date, a.end_date) + 1) / 7)) : 0;
  const week = a ? Math.min(weeks, Math.max(1, Math.floor(daysBetween(a.start_date, today) / 7) + 1)) : 0;
  const coach = runner.coach_id ? userById(runner.coach_id) : null;
  return {
    plan: { id: planId, name: p?.live?.name ?? (planId ? t('A training plan') : t('Balanced (default)')), authorName: p?.authorName ?? null, version: a?.plan_version ?? p?.liveVersion ?? null },
    block:
      a && a.end_date >= today
        ? { from: a.start_date, to: a.end_date, week, weeks, appliedVia: a.applied_via, appliedByName: userById(a.applied_by)?.name ?? '' }
        : null,
    pending: pendingRow ? toRequest(pendingRow) : null,
    // A trainer's answer about a plan the runner has since left is no longer news.
    lastAnswer: answered && !pendingRow && (answered.status === 'declined' || (answered.plan_id ?? null) === planId) ? toRequest(answered) : null,
    updateAvailable: Boolean(p?.live && a?.plan_id === p.id && a.plan_version != null && p.liveVersion != null && p.liveVersion > a.plan_version && !p.hidden),
    retired: Boolean(planId && (!p?.live || p.hidden)),
    hasTrainer: Boolean(runner.coach_id),
    needsApproval: Boolean(runner.coach_id) && approvalNeeded(),
    canUndo: actor.id === runner.id && Boolean(a && undoable(runner.id)),
    trainerName: coach?.name ?? null,
    writing: writing.has(runner.id),
    ranMore: a && a.end_date > today ? ranMoreThanPlanned(runner.id, a, today) : null,
  };
}

// ---------- Notifications ----------

type NoticeKind = 'request' | 'reminder-trainer' | 'reminder-runner' | 'enforced' | 'approved' | 'edited' | 'declined' | 'applied';
type Vars = { runner?: string; trainer?: string; plan: string; note?: string; reason?: string; runnerId?: string; days?: number };

/** Emails the person in their own language. Never throws: email is a nice-to-have here. */
async function notify(to: User, kind: NoticeKind, v: Vars): Promise<void> {
  try {
    await withLang(to.language, async () => {
      const runnerPath = v.runnerId ? `/#/runners/${encodeURIComponent(v.runnerId)}/calendar` : '/#/calendar';
      const mail = (() => {
        switch (kind) {
          case 'request':
            return { subject: t('{runner} asks to switch plans', v), headline: t('{runner} would like to train with “{plan}”.', v), lines: v.note ? [`“${v.note}”`, t('Review the next weeks and approve, edit or decline.')] : [t('Review the next weeks and approve, edit or decline.')], path: runnerPath };
          case 'reminder-trainer':
            return { subject: t('{runner} is still waiting for your answer', v), headline: t('{runner} asked to train with “{plan}” two days ago.', v), lines: [t('If there is no answer within {n} days, they can switch anyway.', { n: ENFORCE_AFTER_DAYS })], path: runnerPath };
          case 'reminder-runner':
            return { subject: t('Your plan request is still open'), headline: t('Your trainer hasn’t answered about “{plan}” yet.', v), lines: [t('If there is no answer within {n} days, you can switch anyway.', { n: ENFORCE_AFTER_DAYS })], path: '/#/calendar' };
          case 'enforced':
            return { subject: t('{runner} switched plans', v), headline: t('{runner} switched to “{plan}” after {days} days without an answer.', { ...v, days: v.days ?? ENFORCE_AFTER_DAYS }), lines: [t('You can still edit any day of the new plan.')], path: runnerPath };
          case 'approved':
            return { subject: t('Your new plan is approved'), headline: t('{trainer} approved “{plan}”. It is in your calendar now.', v), lines: [], path: '/#/calendar' };
          case 'edited':
            return { subject: t('Your new plan is approved'), headline: t('{trainer} approved “{plan}” with a few changes. It is in your calendar now.', v), lines: [], path: '/#/calendar' };
          case 'declined':
            return { subject: t('Your trainer kept your current plan'), headline: t('{trainer} declined “{plan}”.', v), lines: v.reason ? [`“${v.reason}”`] : [], path: '/#/calendar' };
          case 'applied':
            return { subject: t('Your trainer changed your plan'), headline: t('{trainer} put “{plan}” in your calendar.', v), lines: [], path: '/#/calendar' };
        }
      })();
      await sendNotice(to, mail);
    });
  } catch (err) {
    console.warn('[plan-switch] email', err instanceof Error ? err.message : err);
  }
}

/** Reminders 48 hours after a request that nobody has answered (once per request). */
export async function remindOpenRequests(now = Date.now()) {
  const before = new Date(now - REMIND_AFTER_H * 3600_000).toISOString();
  const rows = all<RequestRow>(`SELECT * FROM plan_requests WHERE status = 'pending' AND reminded_at IS NULL AND created_at <= ?`, before);
  for (const r of rows) {
    run('UPDATE plan_requests SET reminded_at = ? WHERE id = ?', new Date(now).toISOString(), r.id);
    const runner = userById(r.runner_id);
    const coach = userById(r.coach_id);
    if (!runner) continue;
    const plan = withLang(runner.language, () => planName(r.plan_id));
    if (coach) await notify(coach, 'reminder-trainer', { runner: runner.name, plan, runnerId: runner.id });
    await notify(runner, 'reminder-runner', { plan });
  }
  return rows.length;
}

export function startPlanRequestJobs() {
  const tick = () => void remindOpenRequests().catch((err) => console.error('[plan-switch]', err));
  setInterval(tick, 30 * 60 * 1000).unref();
  setTimeout(tick, 60_000).unref();
}

/** When a runner leaves their trainer, an open request has nobody left to answer it. */
export function cancelRequestsForRunner(runnerId: string) {
  for (const r of all<RequestRow>(`SELECT * FROM plan_requests WHERE runner_id = ? AND status = 'pending'`, runnerId)) {
    resolve(r.id, 'cancelled');
    run(`UPDATE ai_plans SET status = 'discarded' WHERE id = ? AND status = 'draft'`, r.ai_plan_id);
  }
}
