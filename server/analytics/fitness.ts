import type { Activity } from '../activities.ts';
import { addDays, daysBetween } from './dates.ts';
import { runHistory } from './history.ts';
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
  /** 'race' = a confirmed race result says more than the training runs do; 'best_run' = one strong run of the last six months does. */
  method: 'heart_rate' | 'pace' | 'race' | 'best_run';
  basedOn: number; // number of runs (or races) used
  /** Heart-rate method only: the resting and max HR the effort was measured against. */
  restingHr?: number;
  maxHr?: number;
}

const WINDOW_DAYS = 42;
/** Fewer runs than this and there is no estimate: one run says too little. */
export const MIN_RUNS = 3;

/**
 * Highest heart rate in the last year that looks like a real max effort. The single highest
 * reading counts only if another activity came within 3 bpm of it; otherwise the second highest
 * is used, so one wrist-sensor spike can't make every run look easier than it was.
 */
export function observedMaxHr(activities: Activity[], asOf: string): number | undefined {
  const from = addDays(asOf, -365);
  const highs = activities
    .filter((a) => a.date >= from && a.date <= asOf && (a.maxHr ?? 0) > 0)
    .map((a) => a.maxHr!)
    .sort((a, b) => b - a);
  if (!highs.length) return undefined;
  const max = highs.length >= 2 && highs[0] - highs[1] > 3 ? highs[1] : highs[0];
  return max >= 150 ? max : undefined;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Runs that can say something about fitness: 20+ minutes, 3+ km, faster than ~8:20/km, last six weeks. */
export function fitnessRuns(activities: Activity[], asOf: string): Activity[] {
  const from = addDays(asOf, -WINDOW_DAYS);
  return activities.filter(
    (a) =>
      a.isRun &&
      a.date > from &&
      a.date <= asOf &&
      (a.durationS ?? 0) >= 20 * 60 &&
      (a.distanceM ?? 0) >= 3000 &&
      a.distanceM! / (a.durationS! / 60) >= 120,
  );
}

/**
 * How hard a run was, as a share of VO2max, from its average heart rate.
 * With resting HR: heart-rate reserve, (avg − rest) / (max − rest), which tracks %VO2max closely.
 * Without it: a straight line fitted to Daniels' own zones (easy 65–79 % HRmax ≈ 59–74 % VO2max,
 * threshold ~88 % ≈ 83 %), so the estimate agrees with the paces the app then prescribes.
 */
export function effortFromHr(avgHr: number, maxHr: number, restingHr?: number): number {
  return restingHr && restingHr < maxHr - 40 ? (avgHr - restingHr) / (maxHr - restingHr) : 1.04 * (avgHr / maxHr) - 0.09;
}

/**
 * For each run of 20+ minutes in the last six weeks, estimate VDOT as the oxygen cost of its pace
 * divided by how hard it was (from heart rate). The result is the median of all of them, so
 * neither one fast day nor one sluggish one can swing it. Needs at least three runs.
 * Runs without heart rate are treated as race efforts, which underestimates easy runs; if most
 * runs lack heart rate, only the best three count.
 */
export function estimateFitness(activities: Activity[], asOf: string, maxHr?: number, restingHr?: number): FitnessEstimate | null {
  const runs = fitnessRuns(activities, asOf);
  if (runs.length < MIN_RUNS) return null;

  const hrEstimates: number[] = [];
  const paceEstimates: number[] = [];
  for (const r of runs) {
    const v = r.distanceM! / (r.durationS! / 60);
    if (maxHr && r.avgHr && r.avgHr <= maxHr) {
      const effort = effortFromHr(r.avgHr, maxHr, restingHr);
      // Below ~55 % the heart-rate/oxygen relation is loose (walk breaks, warm-ups): don't trust it.
      if (effort >= 0.55) {
        hrEstimates.push(vo2AtVelocity(v) / Math.min(1, effort));
        continue;
      }
    }
    paceEstimates.push(vdotFromRace(r.distanceM!, r.durationS!));
  }

  if (hrEstimates.length >= MIN_RUNS) {
    return { vdot: median(hrEstimates), method: 'heart_rate', basedOn: hrEstimates.length, maxHr, restingHr: restingHr && restingHr < maxHr! - 40 ? restingHr : undefined };
  }
  // Mostly no heart rate: race-equivalent of training paces, so take the best few.
  const sorted = [...hrEstimates, ...paceEstimates].sort((a, b) => b - a);
  return { vdot: median(sorted.slice(0, 3)), method: 'pace', basedOn: sorted.length };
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
  /** Runs of 20+ minutes in the last six weeks (to say how many more are needed). */
  runsAvailable?: number;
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

/** Every number behind the prediction, so the app can show the working step by step. */
export interface PredictionWorking {
  runsUsed: number;
  runsNeeded: number;
  method: FitnessEstimate['method'] | null;
  restingHr: number | null;
  maxHr: number | null;
  /** Race time at today's fitness, before the endurance adjustment. */
  baseTimeS: number | null;
  avgWeeklyKm: number;
  longestRunKm: number;
  volumeTargetKm: number;
  longRunTargetKm: number;
  /** Time added now for low volume and a short long run (shares, e.g. 0.08 = +8 %). */
  volumePenalty: number;
  longRunPenalty: number;
  /** What the race-day prediction assumes. */
  raceWeeklyKm: number;
  raceLongestKm: number;
  racePenalty: number;
  gainPerWeek: number;
  reliability: number;
  reliabilityFrom: 'plan' | 'consistency';
  gain: number;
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
  working: PredictionWorking;
}

// Standard normal CDF (Abramowitz–Stegun approximation).
function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Daniels' tables assume race-specific training. Without the volume and long runs for the
 * distance, a runner fades well before the finish; the gap grows with the distance. At zero
 * running the marathon penalty reaches +21 %, the half +14 %, the 10K +5 %.
 */
export function enduranceAdjustment(distanceM: number, weeklyKm: number, longestKm: number) {
  const make = (volumeTarget: number, volumeMax: number, longTarget: number, longMax: number) => ({
    volume: clamp01((volumeTarget - weeklyKm) / volumeTarget) * volumeMax,
    longRun: longTarget ? clamp01((longTarget - longestKm) / longTarget) * longMax : 0,
    volumeTarget,
    longTarget,
  });
  if (distanceM >= 30000) return make(55, 0.15, 30, 0.06);
  if (distanceM >= 15000) return make(30, 0.1, 16, 0.04);
  if (distanceM >= 8000) return make(20, 0.05, 0, 0);
  return { volume: 0, longRun: 0, volumeTarget: 0, longTarget: 0 };
}

/** Realistic fitness gain per week of steady training: faster for newer runners, slower near the top. */
export function weeklyGain(vdot: number): { perWeek: number; cap: number } {
  if (vdot < 40) return { perWeek: 0.3, cap: 6 };
  if (vdot < 50) return { perWeek: 0.2, cap: 4 };
  return { perWeek: 0.12, cap: 2.5 };
}

export function predictGoal(goal: GoalInput, ctx: GoalContext): GoalPrediction {
  const weeksToRace = Math.max(0, daysBetween(ctx.today, goal.raceDate) / 7);
  const requiredVdotRaw = vdotFromRace(goal.distanceM, goal.targetTimeS);
  const factors: Factor[] = [];
  const nowAdj = enduranceAdjustment(goal.distanceM, ctx.avgWeeklyKm, ctx.longestRunKm);
  const reliability = ctx.adherence ?? ctx.consistency;

  const working: PredictionWorking = {
    runsUsed: ctx.fitness?.basedOn ?? ctx.runsAvailable ?? 0,
    runsNeeded: MIN_RUNS,
    method: ctx.fitness?.method ?? null,
    restingHr: ctx.fitness?.restingHr ?? null,
    maxHr: ctx.fitness?.maxHr ?? null,
    baseTimeS: null,
    avgWeeklyKm: ctx.avgWeeklyKm,
    longestRunKm: ctx.longestRunKm,
    volumeTargetKm: nowAdj.volumeTarget,
    longRunTargetKm: nowAdj.longTarget,
    volumePenalty: nowAdj.volume,
    longRunPenalty: nowAdj.longRun,
    raceWeeklyKm: ctx.avgWeeklyKm,
    raceLongestKm: ctx.longestRunKm,
    racePenalty: nowAdj.volume + nowAdj.longRun,
    gainPerWeek: 0,
    reliability,
    reliabilityFrom: ctx.adherence != null ? 'plan' : 'consistency',
    gain: 0,
  };

  if (!ctx.fitness) {
    const have = ctx.runsAvailable ?? 0;
    return {
      outlook: 'unknown',
      probability: null,
      predictedTimeS: null,
      currentTimeS: null,
      weeksToRace,
      currentVdot: null,
      projectedVdot: null,
      requiredVdot: requiredVdotRaw,
      factors: [
        {
          impact: 'neutral',
          text: t('Not enough recent runs to estimate fitness: {have} of {need} runs of 20+ minutes in the last 6 weeks.', { have, need: MIN_RUNS }),
        },
      ],
      working,
    };
  }

  const { perWeek, cap } = weeklyGain(ctx.fitness.vdot);
  const gain = Math.min(cap, perWeek * Math.min(weeksToRace, 20) * reliability);
  const projectedVdot = ctx.fitness.vdot + gain;

  // Endurance on race day: the planned build if the trainer made one, scaled by how reliably the
  // plan is followed; otherwise what the runner does now.
  const followRate = ctx.adherence ?? 0.5;
  const weeklyKm = ctx.plannedWeeklyKm ? Math.max(ctx.avgWeeklyKm, ctx.plannedWeeklyKm * followRate) : ctx.avgWeeklyKm;
  const longestKm = ctx.plannedLongestKm && followRate >= 0.6 ? Math.max(ctx.longestRunKm, ctx.plannedLongestKm * followRate) : ctx.longestRunKm;
  const raceAdj = enduranceAdjustment(goal.distanceM, weeklyKm, longestKm);

  const baseTimeS = timeForVdot(goal.distanceM, ctx.fitness.vdot);
  const currentTimeS = baseTimeS * (1 + nowAdj.volume + nowAdj.longRun);
  const predictedTimeS = timeForVdot(goal.distanceM, projectedVdot) * (1 + raceAdj.volume + raceAdj.longRun);

  Object.assign(working, {
    baseTimeS: Math.round(baseTimeS),
    raceWeeklyKm: weeklyKm,
    raceLongestKm: longestKm,
    racePenalty: raceAdj.volume + raceAdj.longRun,
    gainPerWeek: perWeek,
    gain,
  });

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
      impact: weeklyKm >= raceAdj.volumeTarget ? 'positive' : raceAdj.volume > 0.03 ? 'negative' : 'neutral',
      text: ctx.plannedWeeklyKm
        ? t('Weekly volume {now} km now, plan builds to ~{plan} km (aim for {aim}+ km).', { now: Math.round(ctx.avgWeeklyKm), plan: Math.round(ctx.plannedWeeklyKm), aim: raceAdj.volumeTarget })
        : t('Weekly volume {now} km now (aim for {aim}+ km).', { now: Math.round(ctx.avgWeeklyKm), aim: raceAdj.volumeTarget }),
    });
  }
  if (raceAdj.longTarget) {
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
    working,
  };
}

// ---------- Race results ----------

export interface RaceResult {
  date: string;
  distanceM: number;
  seconds: number;
}

/** Race results count for six months. */
const RACE_DAYS = 182;
/** The first weeks after a race count in full. After that the result fades each week, faster when the runner runs less than before. */
const RACE_FULL_WEEKS = 2;
const FADE_TRAINING = 0.005;
const FADE_STOPPED = 0.01;

/** The best race result of the last six months as today's VDOT, or null. */
export function raceForm(races: RaceResult[], activities: Activity[], asOf: string): number | null {
  const recent = races.filter((r) => r.date <= asOf && r.date > addDays(asOf, -RACE_DAYS) && r.distanceM >= 3000 && r.seconds > 0);
  if (!recent.length) return null;
  const { provenWeekKm } = runHistory(activities, asOf);
  const from = addDays(asOf, -WINDOW_DAYS);
  const weeklyKm = activities.filter((a) => a.isRun && a.date > from && a.date <= asOf).reduce((s, a) => s + (a.distanceM ?? 0) / 1000, 0) / (WINDOW_DAYS / 7);
  const kept = provenWeekKm > 0 ? Math.min(1, weeklyKm / provenWeekKm) : 0;
  const fade = FADE_STOPPED - (FADE_STOPPED - FADE_TRAINING) * kept;
  return Math.max(...recent.map((r) => vdotFromRace(r.distanceM, r.seconds) * (1 - fade * Math.max(0, daysBetween(r.date, asOf) / 7 - RACE_FULL_WEEKS))));
}

/** A strong run counts from this distance on, and only when the heart rate shows it was a real running effort. */
const BEST_RUN_M = 5000;
const BEST_RUN_HR = 0.75;
/** Faster than this (seconds per metre) is a wrong recording, the same limit as for race results. */
const FASTEST_S_PER_M = 0.145;

/**
 * Runs that say something about form long after the six-week window. Nobody runs faster than their form
 * allows, so each one is a result the runner can do at least, even when it was not entered as a race.
 * Without a believable heart rate a run is left out: it may be a bike ride saved as a run.
 */
export function strongRuns(activities: Activity[], asOf: string, maxHr = observedMaxHr(activities, asOf)): RaceResult[] {
  if (!maxHr) return [];
  return activities
    .filter((a) => a.isRun && !/treadmill/i.test(a.type ?? '') && (a.distanceM ?? 0) >= BEST_RUN_M && (a.durationS ?? 0) >= a.distanceM! * FASTEST_S_PER_M && (a.avgHr ?? 0) >= maxHr * BEST_RUN_HR)
    .map((a) => ({ date: a.date, distanceM: a.distanceM!, seconds: a.durationS! }));
}

/** Today's form: the estimate from training runs, or a race result or strong run of the last six months when that shows more. */
export function currentForm(activities: Activity[], races: RaceResult[], asOf: string, maxHr?: number, restingHr?: number): FitnessEstimate | null {
  const training = estimateFitness(activities, asOf, maxHr, restingHr);
  const race = raceForm(races, activities, asOf);
  const best = raceForm(strongRuns(activities, asOf, maxHr), activities, asOf);
  if (best != null && best > Math.max(training?.vdot ?? 0, race ?? 0)) return { vdot: best, method: 'best_run', basedOn: 1 };
  return race != null && race > (training?.vdot ?? 0) ? { vdot: race, method: 'race', basedOn: 1 } : training;
}
