import { adaptiveCoachAllowed } from './adaptiveCoach/access.ts';
// Runn trainer (subscription): Claude as a coach that works next to the plan, whoever writes it.
//  1. Activity insights: every recorded sample of a run, summarised, read like a coach would.
//  2. Daily recommendation: last night's sleep and recovery vs today's session. In Auto mode the
//     change is applied straight away (and can be undone by the runner or their trainer).
//  3. Calendar insights: past months, last week, recent days, the coming two weeks, sleep.
// The model only proposes; the code below checks dates and values before anything is saved.

import { z } from 'zod';
import { HttpError, randomUUID, USER_COLUMNS, type User } from './auth.ts';
import { all, get, run, tx } from './db.ts';
import { listActivities, type Activity } from './activities.ts';
import { getActivityDetails, type ActivityDetails } from './activityDetails.ts';
import { evaluateRange, type Workout, type WorkoutKind } from './analytics/compliance.ts';
import { addDays, eachDay, startOfWeek, todayLocal, weekdayMon0 } from './analytics/dates.ts';
import { paceAtFraction } from './analytics/fitness.ts';
import { buildInsights, getAvailability, getWorkouts } from './runnerData.ts';
import { fmtSleep, readiness, wellnessDays, type WellnessDay } from './wellness.ts';
import { askClaude } from './claude.ts';
import { currentLang, t } from './i18n.ts';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const r1 = (n: number) => Math.round(n * 10) / 10;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fmtPace = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return sec === 60 ? `${m + 1}:00` : `${m}:${String(sec).padStart(2, '0')}`;
};
const fmtDur = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.round(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};
const busy = new Set<string>();
async function once<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (busy.has(key)) throw new HttpError(409, t('The Runn trainer is already working on this. Give it a moment.'));
  busy.add(key);
  try {
    return await fn();
  } finally {
    busy.delete(key);
  }
}

// ---------- Recording summary (pure: every sample counts) ----------

const UNITS: Record<string, string> = {
  heartRate: 'bpm',
  power: 'W',
  cadence: 'spm',
  elevation: 'm',
  groundContactTime: 'ms',
  verticalOscillation: 'cm',
  verticalRatio: '%',
  strideLength: 'cm',
  respirationRate: 'breaths/min',
  temperature: '°C',
  groundContactBalance: '% left',
};

function stats(values: (number | null)[], from = 0, to = values.length) {
  const xs = values.slice(from, to).filter(isNum);
  if (!xs.length) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  return { avg: xs.reduce((s, x) => s + x, 0) / xs.length, min: sorted[0], max: sorted[sorted.length - 1], p10: q(0.1), p90: q(0.9), n: xs.length };
}

/** Compact, model-friendly digest of a whole recording, computed from every sample. */
export function summarizeRecording(d: ActivityDetails, maxHr: number | null) {
  const n = d.time.length;
  const half = Math.floor(n / 2);
  const speed = d.series.speed ?? d.series.gradeAdjustedSpeed;
  const metrics: Record<string, unknown> = {};
  for (const [key, values] of Object.entries(d.series)) {
    if (key === 'speed' || key === 'gradeAdjustedSpeed') continue;
    const all = stats(values);
    if (!all) continue;
    const a = stats(values, 0, half);
    const b = stats(values, half);
    metrics[key] = {
      unit: UNITS[key] ?? null,
      avg: r1(all.avg),
      min: r1(all.min),
      max: r1(all.max),
      typicalRange: [r1(all.p10), r1(all.p90)],
      firstHalfAvg: a ? r1(a.avg) : null,
      secondHalfAvg: b ? r1(b.avg) : null,
      samples: all.n,
    };
  }
  if (speed) {
    const all = stats(speed.map((v) => (isNum(v) && v > 0.5 ? 1000 / v : null)));
    const a = stats(speed.map((v, i) => (i < half && isNum(v) && v > 0.5 ? 1000 / v : null)));
    const b = stats(speed.map((v, i) => (i >= half && isNum(v) && v > 0.5 ? 1000 / v : null)));
    if (all) metrics.pace = { unit: 'min/km', avg: fmtPace(all.avg), fastest: fmtPace(all.p10), slowest: fmtPace(all.p90), firstHalf: a ? fmtPace(a.avg) : null, secondHalf: b ? fmtPace(b.avg) : null };
  }

  // Aerobic decoupling: how much heart rate drifted relative to speed from the first to the second half.
  let decouplingPct: number | null = null;
  const hr = d.series.heartRate;
  if (speed && hr && n > 120) {
    const eff = (from: number, to: number) => {
      const s = stats(speed, from, to);
      const h = stats(hr, from, to);
      return s && h && h.avg > 0 ? s.avg / h.avg : null;
    };
    const e1 = eff(0, half);
    const e2 = eff(half, n);
    if (e1 && e2) decouplingPct = r1(((e1 - e2) / e1) * 100);
  }

  // Time in heart-rate zones (share of samples), zones as % of max heart rate.
  let hrZones: Record<string, number> | null = null;
  if (hr && maxHr) {
    const edges = [0.6, 0.7, 0.8, 0.9];
    const counts = [0, 0, 0, 0, 0];
    let total = 0;
    for (const v of hr) {
      if (!isNum(v)) continue;
      const z = edges.filter((e) => v >= e * maxHr).length;
      counts[z]++;
      total++;
    }
    if (total) hrZones = Object.fromEntries(counts.map((c, i) => [`Z${i + 1}`, Math.round((c / total) * 100)]));
  }

  // A 20-point profile through the run (each point averages its slice of samples).
  const profile = [];
  if (n > 40) {
    for (let k = 0; k < 20; k++) {
      const from = Math.floor((k * n) / 20);
      const to = Math.floor(((k + 1) * n) / 20);
      const sp = speed ? stats(speed, from, to) : null;
      const mean = (key: string) => {
        const st = d.series[key] ? stats(d.series[key], from, to) : null;
        return st ? Math.round(st.avg) : null;
      };
      profile.push({
        atMin: Math.round(d.time[from] / 60),
        km: isNum(d.distance[from]) ? r1(d.distance[from]! / 1000) : null,
        pace: sp && sp.avg > 0.5 ? fmtPace(1000 / sp.avg) : null,
        hr: mean('heartRate'),
        power: mean('power'),
        elevation: mean('elevation'),
      });
    }
  }
  const lap = (l: ActivityDetails['splits'][number]) => ({
    n: l.index,
    km: r1(l.distanceM / 1000),
    time: fmtDur(l.durationS),
    pace: l.distanceM > 50 ? fmtPace(l.durationS / (l.distanceM / 1000)) : null,
    hr: l.avgHr ? Math.round(l.avgHr) : null,
    power: l.avgPower ? Math.round(l.avgPower) : null,
    cadence: l.avgCadence ? Math.round(l.avgCadence) : null,
    climbM: l.elevationGainM != null ? Math.round(l.elevationGainM) : null,
  });
  return {
    samples: n,
    source: d.source,
    metrics,
    aerobicDecouplingPct: decouplingPct,
    hrZonesPctOfTime: hrZones,
    profile,
    kmSplits: d.splits.map(lap),
    deviceLaps: d.laps.length > 1 ? d.laps.map(lap) : [],
  };
}

export function trainingContext(runner: User, today: string) {
  const insights = buildInsights(runner, today);
  const vdot = insights.fitness?.vdot;
  return {
    fitness: vdot ? { score: r1(vdot), easyPace: fmtPace(paceAtFraction(vdot, 0.68)), thresholdPace: fmtPace(paceAtFraction(vdot, 0.88)) } : null,
    maxHr: insights.maxHr,
    avgWeeklyKm6w: r1(insights.avgWeeklyKm),
    longestRunKm6w: r1(insights.longestRunKm),
    planAdherence6w: insights.adherence6w.rate != null ? `${Math.round(insights.adherence6w.rate * 100)}%` : null,
    goal: insights.goal
      ? {
          race: insights.goal.raceName,
          date: insights.goal.raceDate,
          distanceKm: r1(insights.goal.distanceM / 1000),
          target: fmtDur(insights.goal.targetTimeS),
          predicted: insights.prediction?.predictedTimeS ? fmtDur(insights.prediction.predictedTimeS) : null,
          outlook: insights.prediction?.outlook ?? null,
        }
      : null,
    insights,
  };
}

const sleepLine = (d?: WellnessDay) =>
  d ? { sleep: d.sleepS ? fmtSleep(d.sleepS) : null, sleepScore: d.sleepScore, restingHr: d.restingHr, hrvMs: d.hrvMs, bodyBattery: d.bodyBattery } : null;

// ---------- 1. Activity insights ----------

// Short on purpose: shown at the top of the activity drawer, often on a phone. The version in the cache
// key makes older, longer analyses regenerate.
const ACT_KEY = () => `${currentLang()}:v2`;
const ActivityInsightSchema = z.object({
  headline: z.string().describe('What this run was and how it went, at most 12 words.'),
  verdict: z.enum(['great', 'good', 'ok', 'tough', 'concern']),
  summary: z.string().describe('One short sentence (max 20 words): the run against the plan and recent running.'),
  insights: z
    .array(
      z.object({
        title: z.string().describe('2-4 words'),
        detail: z.string().describe('One short sentence (max 15 words) with the key number'),
        metric: z.string().nullable().describe('Which data it is about, e.g. "heart rate", "cadence", "pace", "power", or null'),
        tone: z.enum(['positive', 'neutral', 'watch']),
      }),
    )
    .describe('2 to 4 observations from the data, most important first'),
  recommendations: z.array(z.string()).describe('1 or 2 concrete next steps, each at most 12 words'),
  effort: z.enum(['easy', 'moderate', 'hard', 'very_hard']),
  recovery: z.string().describe('Recovery needed before the next hard session, at most 12 words.'),
});
export type ActivityInsight = z.infer<typeof ActivityInsightSchema> & { createdAt: string; activityId: string };

const ACTIVITY_SYSTEM = `You are the Runn trainer, an experienced running coach inside a training app. You get one run: its summary, a digest computed from every recorded sample (heart rate, pace, power, cadence, running dynamics, splits, laps, heart-rate zones, aerobic decoupling), what was planned that day, how the runner slept the night before, and their recent training.

Explain what the data says, like a good coach after a session:
- Compare with the plan (was it the right effort for that kind of session?) and with the runner's own recent running, not with elite norms.
- Use the numbers: pacing (even, positive or negative split), heart-rate drift and decoupling (under ~5% on steady runs is good aerobic fitness), time in zones vs the purpose of the session, cadence and running dynamics if present, power if present, effect of hills.
- If sleep or recovery was poor that morning, connect it to how the run felt (higher heart rate for the pace, etc.).
- Be honest and specific, never generic. Don't invent data that isn't there; skip metrics that are missing.
- Recommendations must be practical for the next days.
- Be brief: short, plain sentences with the key numbers, readable on a phone in seconds. No filler, no repeating the same point.`;

export function cachedActivityInsight(activityId: string): ActivityInsight | null {
  const row = get<{ data: string; created_at: string }>('SELECT data, created_at FROM activity_insights WHERE activity_id = ? AND language = ?', activityId, ACT_KEY());
  return row ? { ...(JSON.parse(row.data) as z.infer<typeof ActivityInsightSchema>), createdAt: row.created_at, activityId } : null;
}

export async function activityInsight(runner: User, activityId: string, force = false): Promise<ActivityInsight> {
  if (!force) {
    const cached = cachedActivityInsight(activityId);
    if (cached) return cached;
  }
  return once(`activity:${activityId}`, async () => {
    const activity = listActivities(runner.id).find((a) => a.id === activityId);
    if (!activity) throw new HttpError(404, t('Activity not found.'));
    const ctx = trainingContext(runner, todayLocal());
    const details = await getActivityDetails(runner.id, activityId, Boolean(runner.is_demo));
    const planned = getWorkouts(runner.id, activity.date, activity.date)[0];
    const morning = wellnessDays(runner).find((d) => d.date === activity.date);
    const before = listActivities(runner.id, { from: addDays(activity.date, -28), to: activity.date }).filter((a) => a.isRun && a.id !== activity.id);
    const data = {
      run: {
        date: `${activity.date} (${WEEKDAYS[weekdayMon0(activity.date)]})`,
        name: activity.name,
        type: activity.type,
        distanceKm: activity.distanceM ? r1(activity.distanceM / 1000) : null,
        time: activity.durationS ? fmtDur(activity.durationS) : null,
        avgPace: activity.paceSPerKm ? fmtPace(activity.paceSPerKm) : null,
        avgHr: activity.avgHr ?? null,
        maxHr: activity.maxHr ?? null,
        climbM: activity.elevationM ?? null,
      },
      recording: details ? summarizeRecording(details, ctx.maxHr) : 'No detailed recording available.',
      plannedThatDay: planned && planned.kind !== 'rest' ? { kind: planned.kind, title: planned.title, distanceKm: planned.distanceM ? r1(planned.distanceM / 1000) : null, pace: planned.paceSPerKm ? fmtPace(planned.paceSPerKm) : null, notes: planned.notes ?? null } : 'Nothing planned (extra run)',
      sleepAndRecoveryThatMorning: sleepLine(morning),
      last4Weeks: { runs: before.length, km: r1(before.reduce((s, a) => s + (a.distanceM ?? 0), 0) / 1000), similarRuns: before.slice(0, 6).map((a) => ({ date: a.date, name: a.name, km: a.distanceM ? r1(a.distanceM / 1000) : null, pace: a.paceSPerKm ? fmtPace(a.paceSPerKm) : null, avgHr: a.avgHr ?? null })) },
      runner: { fitness: ctx.fitness, maxHr: ctx.maxHr, goal: ctx.goal },
    };
    const out = await askClaude({ schema: ActivityInsightSchema, system: ACTIVITY_SYSTEM, prompt: `Analyse this run:\n\n${JSON.stringify(data, null, 1)}`, tag: 'activity', userId: runner.id });
    out.insights = out.insights.slice(0, 4);
    out.recommendations = out.recommendations.slice(0, 2);
    const now = new Date().toISOString();
    run(
      `INSERT INTO activity_insights (activity_id, user_id, language, data, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(activity_id, language) DO UPDATE SET data = excluded.data, created_at = excluded.created_at`,
      activityId,
      runner.id,
      ACT_KEY(),
      JSON.stringify(out),
      now,
    );
    return { ...out, createdAt: now, activityId };
  });
}

// ---------- 2. Daily recommendation (+ Auto mode) ----------

const RecommendationSchema = z.object({
  decision: z.enum(['keep', 'easier', 'shorter', 'rest', 'move']).describe('keep = do it as planned; easier/shorter = replace today with todayWorkout; rest = no run today; move = put the planned session on moveTo and do todayWorkout (or rest) today'),
  headline: z.string().describe('One short sentence the runner sees first, e.g. "Swap the intervals for an easy 5 km today."'),
  reason: z.string().describe('2-3 sentences: what in last night’s sleep, recovery numbers and recent load led to this.'),
  todayWorkout: z
    .object({
      kind: z.enum(['easy', 'recovery', 'long', 'tempo', 'intervals']),
      title: z.string(),
      distanceKm: z.number().nullable(),
      paceSPerKm: z.number().nullable(),
      notes: z.string(),
    })
    .nullable()
    .describe('What to run today if it changes (easier, shorter, move). null for keep and rest.'),
  moveTo: z.string().nullable().describe('For move: a date (YYYY-MM-DD) from freeDaysForMove. Otherwise null.'),
});
type RecommendationRaw = z.infer<typeof RecommendationSchema>;

export type RecStatus = 'suggested' | 'applied' | 'auto_applied' | 'dismissed' | 'undone';
export interface DailyRecommendation extends RecommendationRaw {
  date: string;
  status: RecStatus;
  planned: { kind: WorkoutKind; title: string; distanceM?: number } | null;
  movedTo: string | null;
  createdAt: string;
  decidedAt: string | null;
}

const DAILY_SYSTEM = `You are the Runn trainer, a running coach inside a training app. Every morning you look at how the runner slept and recovered last night (sleep, sleep score, resting heart rate and HRV against their own normal, Body Battery), their training load over the last days, and today's planned session, and you recommend what to do today.

Rules:
- Default to keeping the plan. Change it only when the data gives a real reason: a clearly short or poor night, resting heart rate well above normal, HRV below normal, low Body Battery, or a heavy last few days. One mildly short night alone is not a reason to cancel a key session.
- If recovery is poor and today is hard (intervals, tempo, long run), prefer "move" (to a free day in the next few days, never the day before another hard session or a race) or "easier". If it's very poor, "rest".
- If today is already easy, at most make it shorter or rest.
- If a personal trainer wrote the plan, be a bit more conservative about changes and say the trainer will see it.
- Never schedule anything on a day the runner marked as can't train.
- For a changed workout, give a realistic distance and pace from the runner's training paces.`;

function recRow(runnerId: string, date: string) {
  return get<{ data: string; status: RecStatus; original: string | null; moved_to: string | null; created_at: string; decided_at: string | null }>(
    'SELECT data, status, original, moved_to, created_at, decided_at FROM daily_recommendations WHERE runner_id = ? AND date = ?',
    runnerId,
    date,
  );
}

function toRec(date: string, row: NonNullable<ReturnType<typeof recRow>>): DailyRecommendation {
  const parsed = JSON.parse(row.data) as RecommendationRaw & { planned?: DailyRecommendation['planned'] };
  return { ...parsed, planned: parsed.planned ?? null, date, status: row.status, movedTo: row.moved_to, createdAt: row.created_at, decidedAt: row.decided_at };
}

export function getRecommendation(runnerId: string, date = todayLocal()): DailyRecommendation | null {
  const row = recRow(runnerId, date);
  return row ? toRec(date, row) : null;
}

/** Checks the model's answer against the calendar. Returns a version that is safe to apply. */
export function sanitizeRecommendation(raw: RecommendationRaw, ctx: { today: string; planned?: Workout; freeDays: string[] }): RecommendationRaw {
  const out = { ...raw, todayWorkout: raw.todayWorkout ? { ...raw.todayWorkout } : null };
  if (!ctx.planned || ctx.planned.kind === 'rest') {
    // Nothing to change on a rest day: advice only.
    return { ...out, decision: 'keep', todayWorkout: null, moveTo: null };
  }
  if (out.decision === 'move' && (!out.moveTo || !ctx.freeDays.includes(out.moveTo))) {
    out.decision = out.todayWorkout ? 'easier' : 'rest';
    out.moveTo = null;
  }
  if (out.decision !== 'move') out.moveTo = null;
  if ((out.decision === 'easier' || out.decision === 'shorter') && !out.todayWorkout) out.decision = 'rest';
  if (out.decision === 'keep' || out.decision === 'rest') out.todayWorkout = null;
  if (out.todayWorkout) {
    const w = out.todayWorkout;
    w.distanceKm = w.distanceKm != null && w.distanceKm > 0 ? Math.min(w.distanceKm, (ctx.planned.distanceM ?? 42195) / 1000, 42) : null;
    w.paceSPerKm = w.paceSPerKm != null && w.paceSPerKm >= 150 && w.paceSPerKm <= 900 ? Math.round(w.paceSPerKm) : null;
    w.title = w.title.trim().slice(0, 80) || t('Easy run');
    w.notes = w.notes.trim().slice(0, 600);
  }
  return out;
}

function workoutRow(runnerId: string, date: string) {
  return get<{ id: string; kind: WorkoutKind; title: string; distance_m: number | null; duration_s: number | null; pace_s_per_km: number | null; notes: string | null }>(
    'SELECT id, kind, title, distance_m, duration_s, pace_s_per_km, notes FROM workouts WHERE runner_id = ? AND date = ?',
    runnerId,
    date,
  );
}

function insertWorkout(runnerId: string, date: string, w: { kind: string; title: string; distance_m: number | null; duration_s: number | null; pace_s_per_km: number | null; notes: string | null }) {
  run('DELETE FROM workouts WHERE runner_id = ? AND date = ?', runnerId, date);
  run(
    `INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    randomUUID(),
    runnerId,
    date,
    w.kind,
    w.title,
    w.distance_m,
    w.duration_s,
    w.pace_s_per_km,
    w.notes,
    new Date().toISOString(),
  );
}

/** Puts the recommendation into the calendar. The original session is kept so it can be undone. */
export function applyRecommendation(runnerId: string, date: string, status: 'applied' | 'auto_applied') {
  const row = recRow(runnerId, date);
  if (!row) throw new HttpError(404, t('There is no recommendation for that day.'));
  if (row.status !== 'suggested') throw new HttpError(409, t('That recommendation was already handled.'));
  const rec = JSON.parse(row.data) as RecommendationRaw;
  const original = workoutRow(runnerId, date);
  if (rec.decision === 'keep' || !original || original.kind === 'rest') throw new HttpError(400, t('Nothing to change today.'));
  tx(() => {
    const note = t('Changed by the Runn trainer: {reason}', { reason: rec.headline });
    if (rec.decision === 'move' && rec.moveTo) {
      insertWorkout(runnerId, rec.moveTo, { ...original, notes: [t('Moved from {date} by the Runn trainer.', { date }), original.notes].filter(Boolean).join(' ') });
    }
    if (rec.todayWorkout) {
      const w = rec.todayWorkout;
      insertWorkout(runnerId, date, { kind: w.kind, title: w.title, distance_m: w.distanceKm != null ? Math.round(w.distanceKm * 1000) : null, duration_s: null, pace_s_per_km: w.paceSPerKm, notes: [w.notes, note].filter(Boolean).join(' ') });
    } else {
      insertWorkout(runnerId, date, { kind: 'rest', title: t('Rest day'), distance_m: null, duration_s: null, pace_s_per_km: null, notes: note });
    }
    run(
      'UPDATE daily_recommendations SET status = ?, original = ?, moved_to = ?, decided_at = ? WHERE runner_id = ? AND date = ?',
      status,
      JSON.stringify(original),
      rec.decision === 'move' ? rec.moveTo : null,
      new Date().toISOString(),
      runnerId,
      date,
    );
  });
}

/** Restores the session that was planned before the change. */
export function undoRecommendation(runnerId: string, date: string) {
  const row = recRow(runnerId, date);
  if (!row || (row.status !== 'applied' && row.status !== 'auto_applied') || !row.original) throw new HttpError(409, t('There is nothing to undo.'));
  const original = JSON.parse(row.original) as Parameters<typeof insertWorkout>[2];
  tx(() => {
    insertWorkout(runnerId, date, original);
    if (row.moved_to) {
      const moved = workoutRow(runnerId, row.moved_to);
      if (moved && moved.title === original.title) run('DELETE FROM workouts WHERE runner_id = ? AND date = ?', runnerId, row.moved_to);
    }
    run("UPDATE daily_recommendations SET status = 'undone', decided_at = ? WHERE runner_id = ? AND date = ?", new Date().toISOString(), runnerId, date);
  });
}

export function dismissRecommendation(runnerId: string, date: string) {
  const row = recRow(runnerId, date);
  if (!row || row.status !== 'suggested') throw new HttpError(409, t('That recommendation was already handled.'));
  run("UPDATE daily_recommendations SET status = 'dismissed', decided_at = ? WHERE runner_id = ? AND date = ?", new Date().toISOString(), runnerId, date);
}

/**
 * Today's recommendation: reads last night's sleep and recovery and today's plan. Generated once
 * per day (or again with force). In Auto mode a change is applied without asking.
 */
export async function dailyRecommendation(runner: User, opts: { force?: boolean; today?: string } = {}): Promise<DailyRecommendation | null> {
  if (adaptiveCoachAllowed(runner)) return null;
  const today = opts.today ?? todayLocal();
  const existing = getRecommendation(runner.id, today);
  if (existing && !(opts.force && existing.status === 'suggested')) return existing;

  const wellness = wellnessDays(runner, today);
  const ready = readiness(wellness, today);
  const planned = getWorkouts(runner.id, today, today)[0];
  if (!ready && (!planned || planned.kind === 'rest')) return null; // nothing to read and nothing to change

  return once(`daily:${runner.id}`, async () => {
    const next = getWorkouts(runner.id, addDays(today, 1), addDays(today, 5));
    const avail = getAvailability(runner.id, today, addDays(today, 5));
    const hard = (w?: Workout) => w != null && ['intervals', 'tempo', 'long', 'race'].includes(w.kind);
    const freeDays = eachDay(addDays(today, 1), addDays(today, 4)).filter((d) => {
      const w = next.find((x) => x.date === d);
      const a = avail.find((x) => x.date === d);
      const dayAfter = next.find((x) => x.date === addDays(d, 1));
      return (!w || w.kind === 'rest') && a?.status !== 'unavailable' && !hard(dayAfter);
    });
    const ctx = trainingContext(runner, today);
    const recent = listActivities(runner.id, { from: addDays(today, -7), to: today }).filter((a) => a.isRun);
    const data = {
      today: `${today} (${WEEKDAYS[weekdayMon0(today)]})`,
      plannedToday: planned && planned.kind !== 'rest' ? { kind: planned.kind, title: planned.title, distanceKm: planned.distanceM ? r1(planned.distanceM / 1000) : null, pace: planned.paceSPerKm ? fmtPace(planned.paceSPerKm) : null } : 'Rest day',
      planWrittenBy: runner.coach_id ? 'personal trainer' : 'the runner / Runn trainer',
      lastNight: ready
        ? { level: ready.level, whatIsOff: ready.reasons, sleep: ready.sleepS ? fmtSleep(ready.sleepS) : null, sleepScore: ready.sleepScore, restingHr: ready.restingHr, usualRestingHr: ready.restingHrNormal, hrvMs: ready.hrvMs, usualHrvRangeMs: ready.hrvNormal, bodyBattery: ready.bodyBattery }
        : 'No sleep data from last night',
      lastSevenNights: wellness.slice(-7).map((d) => ({ date: d.date, ...sleepLine(d) })),
      lastSevenDaysRuns: recent.map((a) => ({ date: a.date, name: a.name, km: a.distanceM ? r1(a.distanceM / 1000) : null, pace: a.paceSPerKm ? fmtPace(a.paceSPerKm) : null, avgHr: a.avgHr ?? null })),
      nextDays: eachDay(addDays(today, 1), addDays(today, 5)).map((d) => {
        const w = next.find((x) => x.date === d);
        const a = avail.find((x) => x.date === d);
        return { date: `${d} (${WEEKDAYS[weekdayMon0(d)]})`, planned: w && w.kind !== 'rest' ? `${w.title}${w.distanceM ? ` ${r1(w.distanceM / 1000)} km` : ''} (${w.kind})` : 'rest', ...(a ? { runnerMarked: a.status === 'unavailable' ? "can't train" : 'low intensity' } : {}) };
      }),
      freeDaysForMove: freeDays,
      runner: { fitness: ctx.fitness, goal: ctx.goal, avgWeeklyKm6w: ctx.avgWeeklyKm6w },
    };
    const raw = await askClaude({ schema: RecommendationSchema, system: DAILY_SYSTEM, prompt: `What should I do today?\n\n${JSON.stringify(data, null, 1)}`, effort: 'low', maxTokens: 8000, tag: 'daily', userId: runner.id });
    const rec = sanitizeRecommendation(raw, { today, planned, freeDays });
    const stored = { ...rec, planned: planned && planned.kind !== 'rest' ? { kind: planned.kind, title: planned.title, distanceM: planned.distanceM } : null };
    run(
      `INSERT INTO daily_recommendations (runner_id, date, language, data, status, created_at) VALUES (?, ?, ?, ?, 'suggested', ?)
       ON CONFLICT(runner_id, date) DO UPDATE SET data = excluded.data, language = excluded.language, status = 'suggested', original = NULL, moved_to = NULL, created_at = excluded.created_at, decided_at = NULL`,
      runner.id,
      today,
      currentLang(),
      JSON.stringify(stored),
      new Date().toISOString(),
    );
    const autoMode = get<{ auto_mode: number }>('SELECT auto_mode FROM users WHERE id = ?', runner.id)?.auto_mode;
    if (autoMode && rec.decision !== 'keep') applyRecommendation(runner.id, today, 'auto_applied');
    return getRecommendation(runner.id, today);
  });
}

// ---------- 3. Calendar insights ----------

// Kept short on purpose: it is read on a phone, above the calendar. The version in the cache key makes
// older, longer insights regenerate.
const CAL_KEY = () => `${currentLang()}:v2`;
const CalendarInsightSchema = z.object({
  headline: z.string().describe('Where the runner stands right now, at most 12 words.'),
  months: z.string().describe('The last three months in one short sentence (max 20 words): volume trend, consistency, fitness.'),
  lastWeek: z.string().describe('Last week in one short sentence (max 20 words): planned vs done, key sessions.'),
  recentDays: z.string().describe('The last few days in one short sentence (max 20 words), incl. sleep and recovery.'),
  ahead: z.string().describe('The next two weeks in one short sentence (max 20 words): what matters, anything too much or too little.'),
  focus: z.array(z.string()).describe('1 to 3 focus points for the coming days, each at most 6 words'),
  watch: z.array(z.object({ date: z.string(), note: z.string() })).describe('0 to 3 upcoming calendar days worth attention (YYYY-MM-DD from the next 14 days), each note at most 10 words'),
});
export type CalendarInsight = z.infer<typeof CalendarInsightSchema> & { createdAt: string; stale: boolean };

const CALENDAR_SYSTEM = `You are the Runn trainer, a running coach inside a training app. You look at a runner's calendar as a whole: the last three months, last week, the last few days (with sleep and recovery), and the next two weeks of planned sessions, plus fitness and the goal race. Whoever wrote the plan (the runner, a personal trainer or you), give an honest, specific read of how training is going and what to pay attention to next. Use real numbers from the data. Be brief: short, plain sentences a runner can read on a phone in a few seconds; no filler. Don't repeat the same point in several sections. If a personal trainer writes the plan, frame suggestions as things to discuss with them.`;

function calendarBasis(runnerId: string, today: string) {
  const w = get<{ m: string | null; c: number }>('SELECT MAX(updated_at) AS m, COUNT(*) AS c FROM workouts WHERE runner_id = ? AND date >= ?', runnerId, addDays(today, -90));
  const a = get<{ c: number; last: string | null }>('SELECT COUNT(*) AS c, MAX(date) AS last FROM activities WHERE user_id = ? AND date >= ?', runnerId, addDays(today, -90));
  const s = get<{ last: string | null }>('SELECT MAX(date) AS last FROM wellness WHERE user_id = ?', runnerId);
  return [today, w?.m, w?.c, a?.c, a?.last, s?.last].join('|');
}

export function cachedCalendarInsight(runner: User, today = todayLocal()): CalendarInsight | null {
  const row = get<{ data: string; basis: string; created_at: string }>('SELECT data, basis, created_at FROM calendar_insights WHERE runner_id = ? AND language = ?', runner.id, CAL_KEY());
  if (!row) return null;
  return { ...(JSON.parse(row.data) as z.infer<typeof CalendarInsightSchema>), createdAt: row.created_at, stale: row.basis !== calendarBasis(runner.id, today) };
}

export async function calendarInsight(runner: User, force = false): Promise<CalendarInsight> {
  const today = todayLocal();
  const cached = cachedCalendarInsight(runner, today);
  if (cached && !force && (!cached.stale || Date.now() - Date.parse(cached.createdAt) < 6 * 3600_000)) return cached;
  return once(`calendar:${runner.id}`, async () => {
    const ctx = trainingContext(runner, today);
    const from = addDays(today, -91);
    const activities = listActivities(runner.id, { from, to: today }).filter((a) => a.isRun);
    const workouts = getWorkouts(runner.id, from, addDays(today, 14));
    const availability = getAvailability(runner.id, from, addDays(today, 14));
    const wellness = wellnessDays(runner, today);
    const days = evaluateRange(addDays(today, -7), today, today, workouts, activities, availability);
    const months = [2, 1, 0].map((k) => {
      const start = addDays(today, -30 * (k + 1) + 1);
      const end = addDays(today, -30 * k);
      const runs = activities.filter((a) => a.date >= start && a.date <= end);
      return {
        period: `${start} to ${end}`,
        runs: runs.length,
        km: r1(runs.reduce((s, a) => s + (a.distanceM ?? 0), 0) / 1000),
        longestKm: r1(Math.max(0, ...runs.map((a) => a.distanceM ?? 0)) / 1000),
      };
    });
    const byDay = (list: Activity[], d: string) => list.filter((a) => a.date === d);
    const data = {
      today: `${today} (${WEEKDAYS[weekdayMon0(today)]})`,
      planWrittenBy: runner.coach_id ? 'personal trainer' : 'the runner / Runn trainer',
      lastThreeMonths: months,
      fitnessTrendByWeek: ctx.insights.vdotTrend.filter((v) => v.vdot != null).map((v) => ({ week: v.weekStart, score: r1(v.vdot!) })),
      weeklyPlannedVsDone: ctx.insights.weeks.map((w) => ({ week: w.weekStart, plannedKm: r1(w.plannedDistanceM / 1000), doneKm: r1(w.actualDistanceM / 1000), missed: w.adherence.missed })),
      lastSevenDays: days.map((d) => {
        const w = workouts.find((x) => x.date === d.date);
        return {
          date: `${d.date} (${WEEKDAYS[weekdayMon0(d.date)]})`,
          planned: w && w.kind !== 'rest' ? `${w.title}${w.distanceM ? ` ${r1(w.distanceM / 1000)} km` : ''}` : 'rest',
          done: byDay(activities, d.date).map((a) => `${a.name} ${a.distanceM ? r1(a.distanceM / 1000) : '?'} km${a.paceSPerKm ? ` @ ${fmtPace(a.paceSPerKm)}/km` : ''}${a.avgHr ? `, HR ${a.avgHr}` : ''}`),
          status: d.status ?? null,
          night: sleepLine(wellness.find((x) => x.date === d.date)),
        };
      }),
      recovery: readiness(wellness, today),
      nextTwoWeeks: eachDay(addDays(today, 1), addDays(today, 14)).map((d) => {
        const w = workouts.find((x) => x.date === d);
        const a = availability.find((x) => x.date === d);
        return { date: `${d} (${WEEKDAYS[weekdayMon0(d)]})`, planned: w && w.kind !== 'rest' ? { kind: w.kind, title: w.title, km: w.distanceM ? r1(w.distanceM / 1000) : null } : 'rest', ...(a ? { runnerMarked: a.status === 'unavailable' ? "can't train" : 'low intensity' } : {}) };
      }),
      runner: { fitness: ctx.fitness, goal: ctx.goal, adherence6w: ctx.planAdherence6w, thisWeekStarts: startOfWeek(today) },
    };
    const out = await askClaude({ schema: CalendarInsightSchema, system: CALENDAR_SYSTEM, prompt: `Give me your read of my training calendar:\n\n${JSON.stringify(data, null, 1)}`, tag: 'calendar', userId: runner.id });
    const horizon = addDays(today, 14);
    out.watch = out.watch.filter((w) => /^\d{4}-\d{2}-\d{2}$/.test(w.date) && w.date > today && w.date <= horizon).slice(0, 3);
    const now = new Date().toISOString();
    run(
      `INSERT INTO calendar_insights (runner_id, language, basis, data, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(runner_id, language) DO UPDATE SET basis = excluded.basis, data = excluded.data, created_at = excluded.created_at`,
      runner.id,
      CAL_KEY(),
      calendarBasis(runner.id, today),
      JSON.stringify(out),
      now,
    );
    return { ...out, createdAt: now, stale: false };
  });
}

/** Runners whose Auto mode should be checked by the morning job. */
export function autoModeRunners(): User[] {
  return all<User>(`SELECT ${USER_COLUMNS} FROM users WHERE role = 'runner' AND auto_mode = 1 AND is_demo = 0`);
}
