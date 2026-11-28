import type { Activity } from '../activities.ts';
import { addDays, daysBetween } from './dates.ts';
import { num, t, tn } from '../i18n.ts';

// Fitness and race predictions based on Jack Daniels' VDOT model.
// All of this is an estimate and the app labels it that way.

/** Oxygen cost (ml/kg/min) of running at v metres per minute. */
export const vo2AtVelocity = (v: number) => -4.6 + 0.182258 * v + 0.000104 * v * v;

/** Share of VO2max a runner can sustain for t minutes. */
export const sustainableFraction = (tMin: number) =>
  0.8 + 0.1894393 * Math.exp(-0.012778 * tMin) + 0.2989558 * Math.exp(-0.1932605 * tMin);

/** VDOT implied by an all-out effort of distanceM metres in timeS seconds. */
export function vdotFromRace(distanceM: number, timeS: number): number {
  const tMin = timeS / 60;
  return vo2AtVelocity(distanceM / tMin) / sustainableFraction(tMin);
}

/** Race time (seconds) that matches a VDOT over a distance. */
export function timeForVdot(distanceM: number, vdot: number): number {
  let lo = 60;
  let hi = 60 * 60 * 24;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (vdotFromRace(distanceM, mid) > vdot) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Pace (seconds per km) at a given share of VO2max for this VDOT. */
export function paceAtFraction(vdot: number, fraction: number): number {
  const target = vdot * fraction;
  const a = 0.000104;
  const b = 0.182258;
  const c = -4.6 - target;
  const v = (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a); // metres per minute
  return 60_000 / v;
}

// ---------- Estimating current fitness from training ----------

export interface FitnessEstimate {
  vdot: number;
  method: 'heart_rate' | 'pace';
  basedOn: number; // number of runs used
}

const WINDOW_DAYS = 42;

/** Highest heart rate seen in the last year, if it looks like a real max effort. */
export function observedMaxHr(activities: Activity[], asOf: string): number | undefined {
  const from = addDays(asOf, -365);
  const max = Math.max(0, ...activities.filter((a) => a.date >= from && a.date <= asOf).map((a) => a.maxHr ?? 0));
  return max >= 150 ? max : undefined;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * For each run of 20+ minutes in the last six weeks, estimate VDOT as the
 * oxygen cost of its pace divided by how hard it was. Effort comes from heart
 * rate as a share of max HR (Swain: %VO2max ≈ (%HRmax − 0.37) / 0.64); without
 * heart rate, the run is treated as a race effort, which underestimates easy
 * runs, so only the fastest count. The result is the median of the best
 * estimates so one odd run can't swing it.
 */
export function estimateFitness(activities: Activity[], asOf: string, maxHr?: number): FitnessEstimate | null {
  const from = addDays(asOf, -WINDOW_DAYS);
  const runs = activities.filter(
    (a) => a.isRun && a.date > from && a.date <= asOf && (a.durationS ?? 0) >= 20 * 60 && (a.distanceM ?? 0) >= 3000,
  );
  if (!runs.length) return null;

  const hrEstimates: number[] = [];
  const paceEstimates: number[] = [];
  for (const r of runs) {
    const v = r.distanceM! / (r.durationS! / 60);
    if (v < 120) continue; // slower than ~8:20/km: probably walking breaks or a bad GPS track
    if (maxHr && r.avgHr) {
      const hrShare = r.avgHr / maxHr;
      if (hrShare >= 0.62 && hrShare <= 1) {
        const vo2Share = Math.min(1, Math.max(0.4, (hrShare - 0.37) / 0.64));
        hrEstimates.push(vo2AtVelocity(v) / vo2Share);
        continue;
      }
    }
    paceEstimates.push(vdotFromRace(r.distanceM!, r.durationS!));
  }

  const pickBest = (xs: number[]) => {
    const sorted = [...xs].sort((a, b) => b - a);
    return median(sorted.slice(0, Math.max(3, Math.ceil(sorted.length * 0.4))));
  };
  if (hrEstimates.length >= 2) return { vdot: pickBest(hrEstimates), method: 'heart_rate', basedOn: hrEstimates.length };
  const pool = [...hrEstimates, ...paceEstimates];
  if (!pool.length) return null;
  // Pace-only estimates are training paces, so take the best few.
  const sorted = [...pool].sort((a, b) => b - a);
  return { vdot: median(sorted.slice(0, Math.min(3, sorted.length))), method: 'pace', basedOn: pool.length };
}

export const RACE_DISTANCES = [
  { key: '5k', label: '5K', distanceM: 5000 },
  { key: '10k', label: '10K', distanceM: 10000 },
  { key: 'half', get label() { return t('Half marathon'); }, distanceM: 21097.5 },
  { key: 'marathon', get label() { return t('Marathon'); }, distanceM: 42195 },
] as const;

export function racePredictions(vdot: number) {
  return RACE_DISTANCES.map((r) => ({ ...r, timeS: Math.round(timeForVdot(r.distanceM, vdot)) }));
}

// ---------- Goal prediction ----------

export interface GoalInput {
  raceDate: string;
  distanceM: number;
  targetTimeS: number;
}

export interface GoalContext {
  today: string;
  fitness: FitnessEstimate | null;
  /** Plan adherence over the last 6 weeks (0–1), or null if nothing was planned. */
  adherence: number | null;
  /** Share of the last 6 weeks with at least 3 runs (fallback when there is no plan). */
  consistency: number;
  avgWeeklyKm: number;
  longestRunKm: number;
  /** From the trainer's plan for the weeks before the race, if any. */
  plannedWeeklyKm?: number;
  plannedLongestKm?: number;
}

export type GoalOutlook = 'on_track' | 'within_reach' | 'at_risk' | 'unknown';

export interface Factor {
  impact: 'positive' | 'negative' | 'neutral';
  text: string;
}

export interface GoalPrediction {
  outlook: GoalOutlook;
  probability: number | null;
  predictedTimeS: number | null;
  currentTimeS: number | null;
  weeksToRace: number;
  currentVdot: number | null;
  projectedVdot: number | null;
  requiredVdot: number;
  factors: Factor[];
}

// Standard normal CDF (Abramowitz–Stegun approximation).
function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Daniels assumes race-specific training; long races punish low volume and short long runs. */
function enduranceAdjustment(distanceM: number, weeklyKm: number, longestKm: number) {
  if (distanceM >= 30000) {
    return {
      volume: clamp01((50 - weeklyKm) / 50) * 0.08,
      longRun: clamp01((25 - longestKm) / 25) * 0.03,
      volumeTarget: 50,
      longTarget: 25,
    };
  }
  if (distanceM >= 15000) {
    return { volume: clamp01((30 - weeklyKm) / 30) * 0.04, longRun: clamp01((15 - longestKm) / 15) * 0.015, volumeTarget: 30, longTarget: 15 };
  }
  return { volume: 0, longRun: 0, volumeTarget: 0, longTarget: 0 };
}

export function predictGoal(goal: GoalInput, ctx: GoalContext): GoalPrediction {
  const weeksToRace = Math.max(0, daysBetween(ctx.today, goal.raceDate) / 7);
  const requiredVdotRaw = vdotFromRace(goal.distanceM, goal.targetTimeS);
  const factors: Factor[] = [];

  if (!ctx.fitness) {
    return {
      outlook: 'unknown',
      probability: null,
      predictedTimeS: null,
      currentTimeS: null,
      weeksToRace,
      currentVdot: null,
      projectedVdot: null,
      requiredVdot: requiredVdotRaw,
      factors: [{ impact: 'neutral', text: t('Not enough recent runs (20+ minutes, last 6 weeks) to estimate fitness yet.') }],
    };
  }

  const reliability = ctx.adherence ?? ctx.consistency;
  const gain = Math.min(4, 0.25 * Math.min(weeksToRace, 16) * reliability);
  const projectedVdot = ctx.fitness.vdot + gain;

  // Endurance: use the planned build if the trainer made one, scaled by how reliably the plan is followed.
  const followRate = ctx.adherence ?? 0.7;
  const weeklyKm = ctx.plannedWeeklyKm ? Math.max(ctx.avgWeeklyKm, ctx.plannedWeeklyKm * followRate) : ctx.avgWeeklyKm;
  const longestKm = ctx.plannedLongestKm && followRate >= 0.6 ? Math.max(ctx.longestRunKm, ctx.plannedLongestKm) : ctx.longestRunKm;
  const nowAdj = enduranceAdjustment(goal.distanceM, ctx.avgWeeklyKm, ctx.longestRunKm);
  const raceAdj = enduranceAdjustment(goal.distanceM, weeklyKm, longestKm);

  const currentTimeS = timeForVdot(goal.distanceM, ctx.fitness.vdot) * (1 + nowAdj.volume + nowAdj.longRun);
  const predictedTimeS = timeForVdot(goal.distanceM, projectedVdot) * (1 + raceAdj.volume + raceAdj.longRun);

  const sigma = 0.02 + 0.0025 * weeksToRace;
  const margin = (goal.targetTimeS - predictedTimeS) / goal.targetTimeS;
  const probability = normalCdf(margin / sigma);
  const outlook: GoalOutlook = probability >= 0.7 ? 'on_track' : probability >= 0.4 ? 'within_reach' : 'at_risk';

  // ---- Explain ----
  factors.push({
    impact: ctx.fitness.vdot >= requiredVdotRaw ? 'positive' : projectedVdot >= requiredVdotRaw ? 'neutral' : 'negative',
    text: (ctx.fitness.method === 'heart_rate'
      ? t('Current fitness score {now} vs {need} needed for the target (from {runs} recent runs, using heart rate).', { now: num(ctx.fitness.vdot), need: num(requiredVdotRaw), runs: ctx.fitness.basedOn })
      : t('Current fitness score {now} vs {need} needed for the target (from {runs} recent runs).', { now: num(ctx.fitness.vdot), need: num(requiredVdotRaw), runs: ctx.fitness.basedOn })),
  });
  if (weeksToRace > 0) {
    factors.push({
      impact: gain >= 1.5 ? 'positive' : 'neutral',
      text:
        ctx.adherence != null
          ? tn(Math.round(weeksToRace), '{n} week to go: expected fitness gain +{gain} at {pct}% plan adherence.', '{n} weeks to go: expected fitness gain +{gain} at {pct}% plan adherence.', { gain: num(gain), pct: Math.round(reliability * 100) })
          : tn(Math.round(weeksToRace), '{n} week to go: expected fitness gain +{gain} at {pct}% training consistency.', '{n} weeks to go: expected fitness gain +{gain} at {pct}% training consistency.', { gain: num(gain), pct: Math.round(reliability * 100) }),
    });
  }
  if (ctx.adherence != null) {
    factors.push({
      impact: ctx.adherence >= 0.8 ? 'positive' : ctx.adherence >= 0.6 ? 'neutral' : 'negative',
      text: t('Plan followed {pct}% over the last 6 weeks.', { pct: Math.round(ctx.adherence * 100) }),
    });
  } else {
    factors.push({ impact: 'neutral', text: t('No plan in the last 6 weeks, so consistency (weeks with 3+ runs) is used instead.') });
  }
  if (raceAdj.volumeTarget) {
    factors.push({
      impact: weeklyKm >= raceAdj.volumeTarget ? 'positive' : raceAdj.volume > 0.04 ? 'negative' : 'neutral',
      text: ctx.plannedWeeklyKm
        ? t('Weekly volume {now} km now, plan builds to ~{plan} km (aim for {aim}+ km).', { now: Math.round(ctx.avgWeeklyKm), plan: Math.round(ctx.plannedWeeklyKm), aim: raceAdj.volumeTarget })
        : t('Weekly volume {now} km now (aim for {aim}+ km).', { now: Math.round(ctx.avgWeeklyKm), aim: raceAdj.volumeTarget }),
    });
    factors.push({
      impact: longestKm >= raceAdj.longTarget ? 'positive' : 'negative',
      text: ctx.plannedLongestKm
        ? t('Longest run {now} km in the last 6 weeks, plan includes {plan} km (aim for {aim}+ km).', { now: num(ctx.longestRunKm), plan: Math.round(ctx.plannedLongestKm), aim: raceAdj.longTarget })
        : t('Longest run {now} km in the last 6 weeks (aim for {aim}+ km).', { now: num(ctx.longestRunKm), aim: raceAdj.longTarget }),
    });
  }

  return {
    outlook,
    probability,
    predictedTimeS: Math.round(predictedTimeS),
    currentTimeS: Math.round(currentTimeS),
    weeksToRace,
    currentVdot: ctx.fitness.vdot,
    projectedVdot,
    requiredVdot: requiredVdotRaw,
    factors,
  };
}
