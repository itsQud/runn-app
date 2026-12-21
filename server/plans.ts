// Training plan catalog. A plan is a training *style* (session mix, intensity, rhythm, progression),
// never a schedule: goal, distance, race date, days and level come from the runner. The Runn trainer
// writes the runner's weeks from the plan they picked + their level + their profile.
//
// Trainers (and admins) create plans; runners only see a plan once an admin approves it. Editing an approved plan
// leaves the approved copy live (`live`) until the new version is approved too.

import { HttpError, isAdmin, randomUUID, type User } from './auth.ts';
import { all, get, run } from './db.ts';
import { daysBetween, todayLocal } from './analytics/dates.ts';
import { t } from './i18n.ts';

export const SESSION_TYPES = ['easy', 'long', 'tempo', 'intervals', 'sprints', 'hills', 'strides'] as const;
export type SessionType = (typeof SESSION_TYPES)[number];

export interface SessionRule {
  priority: 'key' | 'optional';
  ifMissed: 'move' | 'skip';
}

export interface PlanStyle {
  name: string;
  pitch: string;
  description: string;
  tags: string[];
  /** Share of training per session type, in %, adding up to 100. */
  mix: Record<SessionType, number>;
  /** Typical session length per type, minutes [min, max]. */
  lengths: Record<SessionType, [number, number]>;
  intensity: number; // 1–5
  easySharePct: number; // share of time in easy zones
  rhythm: 'steady' | 'polarized';
  maxHardInRow: number; // 1–3
  restDays: 'fixed' | 'flexible';
  progression: 'steady' | 'step' | 'flat';
  recoveryEvery: number; // a lighter week every N weeks, 0 = never
  taperWeeks: number; // 0–3, only with a race
  rules: Record<SessionType, SessionRule>;
  allowHardBackToBack: boolean;
  /** The long run: hard limits, checked on every written plan (server/planLimits.ts). */
  longRun: {
    sharePct: number; // at most this share of the week's distance
    overLongestPct: number; // at most this much longer than the longest recent run
    maxKm: number;
  };
  /** Where the paces come from, and how much slower than marathon pace easy and long runs are. */
  pace: {
    source: 'form' | 'goal';
    easySlowerS: number; // seconds per km
    longSlowerS: number;
  };
  signature: string[];
  aiNotes: string;
}

export type PlanStatus = 'draft' | 'pending' | 'approved' | 'rejected';

export const HARD_TYPES: SessionType[] = ['long', 'tempo', 'intervals', 'sprints', 'hills'];

export const DEFAULT_RULES: Record<SessionType, SessionRule> = {
  easy: { priority: 'optional', ifMissed: 'skip' },
  strides: { priority: 'optional', ifMissed: 'skip' },
  long: { priority: 'key', ifMissed: 'move' },
  tempo: { priority: 'key', ifMissed: 'move' },
  intervals: { priority: 'key', ifMissed: 'move' },
  sprints: { priority: 'key', ifMissed: 'move' },
  hills: { priority: 'key', ifMissed: 'move' },
};

export const DEFAULT_LENGTHS: Record<SessionType, [number, number]> = {
  easy: [30, 50],
  long: [60, 120],
  tempo: [35, 60],
  intervals: [40, 60],
  sprints: [15, 30],
  hills: [30, 50],
  strides: [25, 40],
};

export function defaultStyle(): PlanStyle {
  return {
    name: '',
    pitch: '',
    description: '',
    tags: [],
    mix: { easy: 50, long: 20, tempo: 10, intervals: 10, sprints: 0, hills: 0, strides: 10 },
    lengths: structuredClone(DEFAULT_LENGTHS),
    intensity: 3,
    easySharePct: 80,
    rhythm: 'polarized',
    maxHardInRow: 1,
    restDays: 'flexible',
    progression: 'steady',
    recoveryEvery: 4,
    taperWeeks: 2,
    rules: structuredClone(DEFAULT_RULES),
    allowHardBackToBack: false,
    longRun: { sharePct: 40, overLongestPct: 10, maxKm: 32 },
    pace: { source: 'form', easySlowerS: 45, longSlowerS: 30 },
    signature: [],
    aiNotes: '',
  };
}

/**
 * Runn's own balanced plan, used when the runner has not picked a catalog plan (plan_id null).
 * Based on Runn's 8-week half-marathon block (sub-2h): 3–4 runs a week with a rest day between
 * runs, mostly capped recovery runs, one quality session (800 m / 400 m repeats, 2–3 km reps at
 * half-marathon effort, threshold or a long tempo), a Z2 long run and strides on easy days.
 */
export function balancedStyle(): PlanStyle {
  return {
    ...defaultStyle(),
    name: 'Balanced (default)',
    pitch: 'Runn’s own plan: easy recovery runs, one quality session and a Z2 long run each week.',
    description:
      '3–4 runs a week with a rest day between runs. Most runs are short recovery runs kept strictly easy; each week has one quality session (800 m or 400 m repeats, 2–3 km reps at half-marathon effort, threshold reps or a long tempo) and a long run in Z2. Hard and easy days alternate.',
    mix: { easy: 45, long: 15, tempo: 15, intervals: 15, sprints: 0, hills: 0, strides: 10 },
    lengths: { ...structuredClone(DEFAULT_LENGTHS), easy: [30, 50], long: [80, 120], tempo: [60, 110], intervals: [50, 75], strides: [30, 45] },
    intensity: 3,
    easySharePct: 75,
    rhythm: 'polarized',
    maxHardInRow: 1,
    restDays: 'flexible',
    progression: 'steady',
    recoveryEvery: 4,
    taperWeeks: 1,
    allowHardBackToBack: false,
    longRun: { sharePct: 45, overLongestPct: 10, maxKm: 32 },
    signature: [
      'Recovery run, strictly easy (Z1–Z2, conversational)',
      'Recovery run with 5–6 × 15 s uphill strides, 60–90 s easy between',
      'Long run in Z2, built from about 15 to 16 km for a half marathon',
      '3 km warm-up + 6–7 × 800 m at Z4 (about 10 km effort), 60 s rest + 3 km cool-down',
      '3 km warm-up + 8 × 400 m at about 5 km pace, 90 s rest + 3 km cool-down',
      '3–4 km warm-up + 3–4 × 3 km or 4 × 2 km at half-marathon effort, 90 s rest + 3–4 km cool-down',
      '3 km warm-up + 3 × 2 km at threshold (Z3–Z4), 90 s rest + 3 km cool-down',
      '2 km warm-up + long tempo (up to about 14 km) at Z3 + 2 km cool-down',
    ],
    aiNotes:
      'This is Runn’s default plan. Keep a rest day between runs: never two runs on consecutive days unless the runner asked for more days than that allows. A typical week is two recovery runs (one of them with strides), one quality session and the long run; a lighter week can drop to three runs. Rotate the quality session through the signature workouts week to week instead of repeating one. Recovery runs stay strictly easy (a hard cap, Z2 at most) and long runs stay in Z2. Progress reps and long-run length gently (e.g. 6 then 7 × 800 m, 3 then 4 × 3 km). Race week: two short recovery runs (one with strides), a short easy shake-out the day before, then the race. Beginners may use run-walk on recovery runs.',
  };
}

// ---------- Input checking ----------

const clampInt = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt;
};
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const longText = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], dflt: T): T => (allowed.includes(v as T) ? (v as T) : dflt);

/** Keeps only valid values; anything missing falls back to the defaults. */
export function cleanStyle(input: unknown): PlanStyle {
  const b = (input ?? {}) as Record<string, unknown>;
  const d = defaultStyle();
  const mixIn = (b.mix ?? {}) as Record<string, unknown>;
  const lenIn = (b.lengths ?? {}) as Record<string, unknown>;
  const rulesIn = (b.rules ?? {}) as Record<string, unknown>;
  const longIn = (b.longRun ?? {}) as Record<string, unknown>;
  const paceIn = (b.pace ?? {}) as Record<string, unknown>;
  const mix = Object.fromEntries(SESSION_TYPES.map((k) => [k, clampInt(mixIn[k], 0, 100, d.mix[k])])) as Record<SessionType, number>;
  const lengths = Object.fromEntries(
    SESSION_TYPES.map((k) => {
      const v = Array.isArray(lenIn[k]) ? (lenIn[k] as unknown[]) : [];
      const lo = clampInt(v[0], 5, 300, d.lengths[k][0]);
      const hi = clampInt(v[1], 5, 300, d.lengths[k][1]);
      return [k, [Math.min(lo, hi), Math.max(lo, hi)]];
    }),
  ) as Record<SessionType, [number, number]>;
  const rules = Object.fromEntries(
    SESSION_TYPES.map((k) => {
      const r = (rulesIn[k] ?? {}) as Record<string, unknown>;
      return [k, { priority: oneOf(r.priority, ['key', 'optional'] as const, d.rules[k].priority), ifMissed: oneOf(r.ifMissed, ['move', 'skip'] as const, d.rules[k].ifMissed) }];
    }),
  ) as Record<SessionType, SessionRule>;
  return {
    name: text(b.name, 60),
    pitch: text(b.pitch, 140),
    description: longText(b.description, 1500),
    tags: (Array.isArray(b.tags) ? b.tags : []).map((x) => text(x, 24)).filter(Boolean).slice(0, 5),
    mix,
    lengths,
    intensity: clampInt(b.intensity, 1, 5, d.intensity),
    easySharePct: clampInt(b.easySharePct, 0, 100, d.easySharePct),
    rhythm: oneOf(b.rhythm, ['steady', 'polarized'] as const, d.rhythm),
    maxHardInRow: clampInt(b.maxHardInRow, 1, 3, d.maxHardInRow),
    restDays: oneOf(b.restDays, ['fixed', 'flexible'] as const, d.restDays),
    progression: oneOf(b.progression, ['steady', 'step', 'flat'] as const, d.progression),
    recoveryEvery: clampInt(b.recoveryEvery, 0, 8, d.recoveryEvery),
    taperWeeks: clampInt(b.taperWeeks, 0, 3, d.taperWeeks),
    rules,
    allowHardBackToBack: b.allowHardBackToBack === true,
    longRun: {
      sharePct: clampInt(longIn.sharePct, 20, 60, d.longRun.sharePct),
      overLongestPct: clampInt(longIn.overLongestPct, 0, 50, d.longRun.overLongestPct),
      maxKm: clampInt(longIn.maxKm, 5, 42, d.longRun.maxKm),
    },
    pace: {
      source: oneOf(paceIn.source, ['form', 'goal'] as const, d.pace.source),
      easySlowerS: clampInt(paceIn.easySlowerS, 0, 150, d.pace.easySlowerS),
      longSlowerS: clampInt(paceIn.longSlowerS, 0, 150, d.pace.longSlowerS),
    },
    signature: (Array.isArray(b.signature) ? b.signature : []).map((x) => text(x, 200)).filter(Boolean).slice(0, 10),
    aiNotes: longText(b.aiNotes, 500),
  };
}

/** What a plan needs before it can be submitted or approved. Returns the problem, or null. */
export function styleProblem(s: PlanStyle): string | null {
  if (s.name.length < 3) return t('Give the plan a name (at least 3 characters).');
  if (!s.pitch) return t('Add a one-line pitch.');
  const total = SESSION_TYPES.reduce((sum, k) => sum + s.mix[k], 0);
  if (total !== 100) return t('The session mix must add up to 100% (now {n}%).', { n: total });
  return null;
}

// ---------- Goal fit ----------

/**
 * Whether a plan's style can get a runner to their goal race. Worked out from the sliders, not
 * declared by the author. No goal (general fitness) always fits.
 */
export function planFitsGoal(s: PlanStyle, goalDistanceM: number | null | undefined): boolean {
  if (!goalDistanceM) return true;
  const aerobic = s.mix.easy + s.mix.long + s.mix.strides;
  if (goalDistanceM >= 40000) return s.mix.long >= 15 && aerobic >= 55 && s.lengths.long[1] >= 100;
  if (goalDistanceM >= 20000) return s.mix.long >= 10 && aerobic >= 45 && s.lengths.long[1] >= 75;
  if (goalDistanceM >= 9000) return aerobic >= 25 && s.lengths.long[1] >= 45;
  return true;
}

// ---------- Storage ----------

interface PlanRow {
  id: string;
  author_id: string;
  status: PlanStatus;
  data: string;
  live: string | null;
  version: number;
  live_version: number | null;
  hidden: number;
  review_note: string | null;
  created_at: string;
  updated_at: string;
  submitted_at: string | null;
  approved_at: string | null;
}

export interface Plan {
  id: string;
  authorId: string;
  authorName: string | null;
  status: PlanStatus;
  style: PlanStyle;
  /** The approved copy runners see (null until first approved). */
  live: PlanStyle | null;
  version: number;
  liveVersion: number | null;
  hidden: boolean;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
}

const toPlan = (r: PlanRow & { author_name?: string | null }): Plan => ({
  id: r.id,
  authorId: r.author_id,
  authorName: r.author_name ?? null,
  status: r.status,
  style: cleanStyle(JSON.parse(r.data)),
  live: r.live ? cleanStyle(JSON.parse(r.live)) : null,
  version: r.version,
  liveVersion: r.live_version,
  hidden: Boolean(r.hidden),
  reviewNote: r.review_note,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  submittedAt: r.submitted_at,
  approvedAt: r.approved_at,
});

const SELECT = 'SELECT p.*, u.name AS author_name FROM plans p LEFT JOIN users u ON u.id = p.author_id';

export function getPlan(id: string): Plan | null {
  const r = get<PlanRow & { author_name: string | null }>(`${SELECT} WHERE p.id = ?`, id);
  return r ? toPlan(r) : null;
}

function mustGet(id: string): Plan {
  const p = getPlan(id);
  if (!p) throw new HttpError(404, t('That plan no longer exists.'));
  return p;
}

/** Only trainers (and admins) write plans; runners pick from the catalog. */
export function canAuthorPlans(user: Pick<User, 'role' | 'email' | 'is_admin'>) {
  return user.role === 'trainer' || isAdmin(user);
}

function mustAuthor(user: User) {
  if (!canAuthorPlans(user)) throw new HttpError(403, t('Only trainers can create plans.'));
}

function canEdit(user: User, p: Plan) {
  return p.authorId === user.id || isAdmin(user);
}

export function createPlan(author: User, input: unknown): Plan {
  mustAuthor(author);
  const style = cleanStyle(input);
  if (style.name.length < 3) throw new HttpError(400, t('Give the plan a name (at least 3 characters).'));
  const id = randomUUID();
  const now = new Date().toISOString();
  run(
    `INSERT INTO plans (id, author_id, status, data, version, created_at, updated_at) VALUES (?, ?, 'draft', ?, 1, ?, ?)`,
    id,
    author.id,
    JSON.stringify(style),
    now,
    now,
  );
  return mustGet(id);
}

/** Saves the working copy. An approved plan becomes a new draft version; the approved copy stays live. */
export function updatePlan(user: User, id: string, input: unknown): Plan {
  mustAuthor(user);
  const p = mustGet(id);
  if (!canEdit(user, p)) throw new HttpError(403, t('You can only edit your own plans.'));
  const style = cleanStyle(input);
  if (style.name.length < 3) throw new HttpError(400, t('Give the plan a name (at least 3 characters).'));
  const changed = JSON.stringify(style) !== JSON.stringify(p.style);
  if (!changed) return p;
  const newVersion = p.status === 'approved' || p.status === 'rejected' ? p.version + 1 : p.version;
  run(
    `UPDATE plans SET data = ?, status = 'draft', version = ?, updated_at = ? WHERE id = ?`,
    JSON.stringify(style),
    newVersion,
    new Date().toISOString(),
    id,
  );
  return mustGet(id);
}

export function submitPlan(user: User, id: string): Plan {
  mustAuthor(user);
  const p = mustGet(id);
  if (!canEdit(user, p)) throw new HttpError(403, t('You can only edit your own plans.'));
  if (p.status === 'approved') return p;
  const problem = styleProblem(p.style);
  if (problem) throw new HttpError(400, problem);
  const now = new Date().toISOString();
  run(`UPDATE plans SET status = 'pending', submitted_at = ?, updated_at = ?, review_note = NULL WHERE id = ?`, now, now, id);
  return mustGet(id);
}

export function deletePlan(user: User, id: string) {
  const p = mustGet(id);
  if (!canEdit(user, p)) throw new HttpError(403, t('You can only edit your own plans.'));
  if (p.live && !isAdmin(user)) throw new HttpError(409, t('This plan is live in the catalog. Ask an admin to hide it.'));
  run('UPDATE users SET plan_id = NULL WHERE plan_id = ?', id);
  run('DELETE FROM plans WHERE id = ?', id);
}

// ---------- Admin review ----------

export function approvePlan(id: string): Plan {
  const p = mustGet(id);
  const problem = styleProblem(p.style);
  if (problem) throw new HttpError(400, problem);
  const now = new Date().toISOString();
  run(
    `UPDATE plans SET status = 'approved', live = data, live_version = version, approved_at = ?, updated_at = ?, review_note = NULL WHERE id = ?`,
    now,
    now,
    id,
  );
  return mustGet(id);
}

export function rejectPlan(id: string, note: string): Plan {
  mustGet(id);
  run(`UPDATE plans SET status = 'rejected', review_note = ?, updated_at = ? WHERE id = ?`, note.slice(0, 500) || null, new Date().toISOString(), id);
  return mustGet(id);
}

export function setPlanHidden(id: string, hidden: boolean): Plan {
  mustGet(id);
  run('UPDATE plans SET hidden = ? WHERE id = ?', hidden ? 1 : 0, id);
  return mustGet(id);
}

/** Every plan, for the admin: waiting for review first. */
export function listAllPlans(): Plan[] {
  const order = `CASE p.status WHEN 'pending' THEN 0 WHEN 'draft' THEN 2 ELSE 1 END, p.updated_at DESC`;
  return all<PlanRow & { author_name: string | null }>(`${SELECT} ORDER BY ${order}`).map(toPlan);
}

export function listMyPlans(user: User): Plan[] {
  return all<PlanRow & { author_name: string | null }>(`${SELECT} WHERE p.author_id = ? ORDER BY p.updated_at DESC`, user.id).map(toPlan);
}

// ---------- Ratings ----------

export const RATING_AFTER_DAYS = 14;
/** A level's own average is shown once it has this many ratings. */
export const MIN_RATINGS_PER_LEVEL = 5;

export interface RatingSummary {
  average: number | null;
  count: number;
  byLevel: { level: string; average: number; count: number }[];
}

export function ratingSummary(planId: string): RatingSummary {
  const total = get<{ avg: number | null; n: number }>('SELECT AVG(stars) AS avg, COUNT(*) AS n FROM plan_ratings WHERE plan_id = ?', planId)!;
  const levels = all<{ level: string; avg: number; n: number }>(
    'SELECT level, AVG(stars) AS avg, COUNT(*) AS n FROM plan_ratings WHERE plan_id = ? GROUP BY level',
    planId,
  );
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return {
    average: total.avg != null ? r1(total.avg) : null,
    count: total.n,
    byLevel: levels.filter((l) => l.n >= MIN_RATINGS_PER_LEVEL).map((l) => ({ level: l.level, average: r1(l.avg), count: l.n })),
  };
}

export function myRating(runnerId: string, planId: string): number | null {
  return get<{ stars: number }>('SELECT stars FROM plan_ratings WHERE plan_id = ? AND runner_id = ?', planId, runnerId)?.stars ?? null;
}

/** Days the runner has been on their current plan (null when they have none). */
export function daysOnPlan(runnerId: string, today = todayLocal()): number | null {
  const r = get<{ plan_since: string | null }>('SELECT plan_since FROM users WHERE id = ?', runnerId);
  return r?.plan_since ? daysBetween(r.plan_since.slice(0, 10), today) : null;
}

export function ratePlan(runner: User, planId: string, stars: number, level: string, today = todayLocal()) {
  const current = get<{ plan_id: string | null }>('SELECT plan_id FROM users WHERE id = ?', runner.id)?.plan_id;
  if (current !== planId) throw new HttpError(403, t('You can rate a plan while you train with it.'));
  const days = daysOnPlan(runner.id, today) ?? 0;
  if (days < RATING_AFTER_DAYS) throw new HttpError(409, t('You can rate this plan after 2 weeks on it.'));
  const n = Math.round(stars);
  if (!(n >= 1 && n <= 5)) throw new HttpError(400, t('Pick 1 to 5 stars.'));
  run(
    `INSERT INTO plan_ratings (plan_id, runner_id, stars, level, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(plan_id, runner_id) DO UPDATE SET stars = excluded.stars, level = excluded.level, created_at = excluded.created_at`,
    planId,
    runner.id,
    n,
    level,
    new Date().toISOString(),
  );
  return ratingSummary(planId);
}

// ---------- The runner's choice ----------

/** The approved copy of the runner's plan, or null (no plan = the Runn trainer's balanced default). */
export function runnerPlan(runnerId: string): { id: string; version: number; style: PlanStyle } | null {
  const r = get<{ plan_id: string | null }>('SELECT plan_id FROM users WHERE id = ?', runnerId);
  if (!r?.plan_id) return null;
  const p = getPlan(r.plan_id);
  if (!p?.live) return null;
  return { id: p.id, version: p.liveVersion ?? p.version, style: p.live };
}

/** An approved plan by id, in the shape runnerPlan() returns (null id = the balanced default). */
export function catalogPlanForWriting(planId: string | null): { id: string; version: number; style: PlanStyle } | null {
  if (!planId) return null;
  const p = getPlan(planId);
  if (!p?.live) throw new HttpError(404, t('That plan is not in the catalog.'));
  return { id: p.id, version: p.liveVersion ?? p.version, style: p.live };
}

export function choosePlan(runner: User, planId: string | null) {
  if (planId) {
    const p = getPlan(planId);
    if (!p?.live || p.hidden) throw new HttpError(404, t('That plan is not in the catalog.'));
  }
  const current = get<{ plan_id: string | null }>('SELECT plan_id FROM users WHERE id = ?', runner.id)?.plan_id ?? null;
  if (current === planId) return;
  const now = new Date().toISOString();
  run('UPDATE users SET plan_id = ?, plan_since = ? WHERE id = ?', planId, planId ? now : null, runner.id);
  // The block written in the old plan ends with it.
  run('UPDATE plan_assignments SET ended_at = ? WHERE runner_id = ? AND ended_at IS NULL', now, runner.id);
}

/** Approved, visible plans for the catalog. */
export function catalog(runner: User | null, goalDistanceM: number | null) {
  const rows = all<PlanRow & { author_name: string | null }>(`${SELECT} WHERE p.live IS NOT NULL AND p.hidden = 0 ORDER BY p.approved_at`).map(toPlan);
  return rows.map((p) => ({
    id: p.id,
    authorName: p.authorName,
    style: p.live!,
    version: p.liveVersion,
    rating: ratingSummary(p.id),
    fitsGoal: planFitsGoal(p.live!, goalDistanceM),
    myRating: runner ? myRating(runner.id, p.id) : null,
  }));
}

// ---------- For the plan writer ----------

const TYPE_WORDS: Record<SessionType, string> = {
  easy: 'easy / recovery runs',
  long: 'long runs',
  tempo: 'tempo / threshold runs',
  intervals: 'intervals',
  sprints: 'short sprints',
  hills: 'hill repeats',
  strides: 'easy runs with strides',
};

/** The plan's style in words for the Runn trainer's prompt. */
export function planForPrompt(s: PlanStyle, hasRace: boolean) {
  const mix = SESSION_TYPES.filter((k) => s.mix[k] > 0).map((k) => ({
    type: TYPE_WORDS[k],
    sharePct: s.mix[k],
    typicalMinutes: `${s.lengths[k][0]}-${s.lengths[k][1]}`,
    priority: s.rules[k].priority,
  }));
  return {
    name: s.name,
    description: s.description || s.pitch,
    sessionMix: mix,
    overallIntensity: `${s.intensity} of 5`,
    easyZoneSharePct: s.easySharePct,
    rhythm:
      s.rhythm === 'steady'
        ? 'Steady: days feel alike, no big jumps between hard and easy days.'
        : `Polarized: hard and easy days alternate; at most ${s.maxHardInRow} hard day(s) in a row${s.allowHardBackToBack ? '' : ', and never two hard days back to back unless that limit allows it'}.`,
    restDays: s.restDays === 'fixed' ? 'Keep rest days on the same weekdays every week.' : 'Rest days can move around the runner’s availability.',
    progression: {
      steady: 'Build volume a little every week.',
      step: 'Build for a few weeks, then hold.',
      flat: 'Keep volume about flat; vary the sessions instead.',
    }[s.progression],
    recoveryWeek: s.recoveryEvery ? `A lighter week every ${s.recoveryEvery} weeks.` : 'No planned recovery weeks.',
    taper: hasRace && s.taperWeeks ? `Taper for ${s.taperWeeks} week(s) before race day.` : hasRace ? 'No taper beyond an easy last few days.' : 'No race: no taper, keep cycling the plan.',
    longRun: `At most ${s.longRun.sharePct}% of the week's distance, at most ${s.longRun.overLongestPct}% longer than the longest run so far, never over ${s.longRun.maxKm} km.`,
    pace: `${s.pace.source === 'goal' ? "Paces come from the runner's goal time." : "Paces come from the runner's current form, not the goal time."} Easy runs are at least ${s.pace.easySlowerS} s/km and long runs at least ${s.pace.longSlowerS} s/km slower than marathon pace; trainingPacesPerKm already includes this.`,
    signatureWorkouts: s.signature,
    authorNotes: s.aiNotes || undefined,
  };
}

export const PLAN_RULES_FOR_PROMPT = `When "trainingPlan" is in the data, the runner chose that training style. It replaces the default style rules above: follow its session mix, typical session lengths, easy share, rhythm, rest days, progression and taper, even if that means more or fewer quality sessions than usual.
- The runner's level still decides how much: training days per week, volume, number of reps, long-run length and weekly increase (runnerLevel.limits). The level never changes the style: a beginner on an intense plan gets the same kind of sessions, straight running with no walk breaks unless the plan says so, on fewer days and with fewer reps.
- When the level or the available days allow fewer sessions than the plan's mix, drop sessions with priority "optional" first and keep "key" sessions.
- trainingPlan.longRun and trainingPlan.pace are hard limits. Never write a run longer than they or the runner's level allow, and never an easy, recovery or long run faster than its pace in trainingPacesPerKm. If the long run has to be short, let it be short, and grow it week by week.
- Write sprints and hill repeats with kind "intervals" and the word "Sprints" or "Hills" in the title. Strides go on an easy run with "strides" in the title.
- Use the plan's signature workouts where they fit, scaled to the level. Describe effort with zones (Z1-Z5), race effort or the training paces given; a heart rate only from the runner's own max heart rate.`;
