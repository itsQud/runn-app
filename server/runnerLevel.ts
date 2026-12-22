// The runner's level (beginner → advanced), estimated from their runs (Garmin/Strava imports) and
// used when a plan is written. The estimate leans optimistic: at a boundary the higher level wins.
// The runner can set it by hand at any time; then imports no longer change it.

import { get, run } from './db.ts';
import { listActivities } from './activities.ts';
import { currentForm } from './analytics/fitness.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import { listVerifiedRaceFinishes } from './raceForecastData.ts';
import { num, t } from './i18n.ts';
import { intensityForPrompt } from './trainerSettings.ts';

export const LEVELS = ['beginner', 'recreational', 'intermediate', 'advanced'] as const;
export type RunnerLevel = (typeof LEVELS)[number];

export interface LevelAssessment {
  level: RunnerLevel;
  reasons: string[];
  runs: number;
  fromGarmin: number;
  assessedAt: string;
}

const band = (v: number, cuts: [number, number, number]) => (v < cuts[0] ? 0 : v < cuts[1] ? 1 : v < cuts[2] ? 2 : 3);

/** Looks at the last 12 weeks of runs. Race results of the last six months count toward the fitness score. */
export function assessLevel(userId: string, today = todayLocal()): LevelAssessment {
  const from = addDays(today, -84);
  const history = listActivities(userId, { from: addDays(today, -190), to: today });
  const acts = history.filter((a) => a.date >= from);
  const runs = acts.filter((a) => a.isRun && (a.distanceM ?? 0) > 500);
  const assessedAt = new Date().toISOString();
  const fromGarmin = runs.filter((a) => a.sources.includes('garmin')).length;
  if (!runs.length) return { level: 'beginner', reasons: [t('No runs in the last 12 weeks yet: the plan starts gently and grows with you.')], runs: 0, fromGarmin: 0, assessedAt };

  // Weeks count from the first run in the window (at least 4), so a new runner isn't averaged down.
  const firstDate = runs.reduce((m, a) => (a.date < m ? a.date : m), today);
  const weeks = Math.max(4, Math.min(12, Math.ceil((Date.parse(today) - Date.parse(firstDate)) / (7 * 86400_000)) || 1));
  const km = runs.reduce((s, a) => s + (a.distanceM ?? 0), 0) / 1000;
  const weeklyKm = km / weeks;
  const perWeek = runs.length / weeks;
  const longest = Math.max(...runs.map((a) => (a.distanceM ?? 0) / 1000));
  const vdot = currentForm(history, listVerifiedRaceFinishes(userId), today)?.vdot;

  const scores = [band(weeklyKm, [10, 25, 45]), band(longest, [8, 16, 25]), band(perWeek, [2, 3.5, 5])];
  if (vdot) scores.push(band(vdot, [35, 42, 50]));
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  const idx = Math.min(3, Math.ceil(avg - 0.25)); // optimistic rounding
  const reasons = [
    t('{km} km a week on average, {n} runs a week', { km: num(weeklyKm), n: num(perWeek) }),
    t('Longest run: {km} km', { km: num(longest) }),
    ...(vdot ? [t('Fitness (VDOT) about {v}', { v: Math.round(vdot) })] : []),
  ];
  return { level: LEVELS[idx], reasons, runs: runs.length, fromGarmin, assessedAt };
}

interface Row {
  level: RunnerLevel | null;
  level_source: 'auto' | 'manual' | null;
  level_assessment: string | null;
}
const row = (userId: string) => get<Row>('SELECT level, level_source, level_assessment FROM users WHERE id = ?', userId);

/** Re-estimates and saves (unless the runner chose a level by hand). Called after imports. */
export function refreshLevel(userId: string): void {
  const a = assessLevel(userId);
  const r = row(userId);
  const manual = r?.level_source === 'manual';
  run('UPDATE users SET level = ?, level_source = ?, level_assessment = ? WHERE id = ?', manual ? r!.level : a.level, manual ? 'manual' : 'auto', JSON.stringify(a), userId);
}

export function levelInfo(userId: string) {
  let r = row(userId);
  if (!r?.level_assessment) {
    refreshLevel(userId);
    r = row(userId);
  }
  const assessment = r?.level_assessment ? (JSON.parse(r.level_assessment) as LevelAssessment) : null;
  return { level: (r?.level ?? assessment?.level ?? 'beginner') as RunnerLevel, source: (r?.level_source ?? 'auto') as 'auto' | 'manual', assessment };
}

/** The runner picks a level, or 'auto' to go back to the estimate. */
export function setLevel(userId: string, level: RunnerLevel | 'auto') {
  if (level === 'auto') {
    run("UPDATE users SET level_source = 'auto' WHERE id = ?", userId);
    refreshLevel(userId);
  } else run("UPDATE users SET level = ?, level_source = 'manual' WHERE id = ?", level, userId);
}

/** What the plan writer is told. With a catalog plan the level only scales the amount, never the style. */
export function levelForPlan(userId: string, opts: { withPlan?: boolean } = {}) {
  const info = levelInfo(userId);
  const limits = intensityForPrompt(info.level);
  if (opts.withPlan) {
    return {
      level: info.level,
      setBy: info.source === 'manual' ? 'runner' : 'estimated from recent runs',
      evidence: info.assessment?.reasons ?? [],
      limits: {
        maxDaysPerWeek: limits.maxDaysPerWeek,
        longRunMaxKm: limits.longRunMaxKm,
        weeklyIncreasePct: limits.weeklyIncreasePct,
        instruction: `Set by the coaching team; follow these limits strictly: at most ${limits.maxDaysPerWeek} training days a week, long run at most ${limits.longRunMaxKm} km, weekly volume up by at most ${limits.weeklyIncreasePct}% from the previous week.${limits.note ? ` Extra: ${limits.note}` : ''}`,
      },
      guidance:
        'The level scales how much: days, volume, reps, long-run length and weekly increase. The style (kind of sessions, easy share, rhythm) comes from trainingPlan. The estimate is deliberately optimistic, so build up from what the recent runs show.',
    };
  }
  return {
    level: info.level,
    setBy: info.source === 'manual' ? 'runner' : 'estimated from recent runs',
    evidence: info.assessment?.reasons ?? [],
    limits,
    guidance:
      'Fit volume, long-run length and intensity to this level. beginner: run-walk allowed, 3 days, no intervals at first; recreational: mostly easy with one quality session; intermediate: two quality sessions; advanced: higher volume and structured workouts. The estimate is deliberately optimistic, so build up from what the recent runs show rather than jumping straight to the top of the level.',
  };
}
