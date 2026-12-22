import { listActivities, type Activity } from './activities.ts';
import { planFitsGoal as fitsGoal, runnerPlan } from './plans.ts';
import { adherence, evaluateRange, weeklySummaries, type Availability, type PlanCoverage, type Workout, type WorkoutKind } from './analytics/compliance.ts';
import { addDays, startOfWeek, todayLocal } from './analytics/dates.ts';
import { currentForm, fitnessRuns, observedMaxHr, predictGoal, racePredictions, type GoalInput } from './analytics/fitness.ts';
import { runHistory } from './analytics/history.ts';
import { listVerifiedRaceFinishes } from './raceForecastData.ts';
import { all, get } from './db.ts';
import type { User } from './auth.ts';
import { readiness, wellnessDays, type WellnessDay } from './wellness.ts';

interface WorkoutRow {
  id: string;
  date: string;
  kind: WorkoutKind;
  title: string;
  distance_m: number | null;
  duration_s: number | null;
  pace_s_per_km: number | null;
  notes: string | null;
  published_at: string | null;
}

export function getWorkouts(runnerId: string, from = '0000-01-01', to = '9999-12-31'): Workout[] {
  return all<WorkoutRow>(
    `SELECT w.id, w.date, w.kind, w.title, w.distance_m, w.duration_s, w.pace_s_per_km, w.notes,
     (SELECT p.applied_at FROM ai_plans p WHERE p.runner_id = w.runner_id AND p.applied_at = w.updated_at
       AND w.date BETWEEN p.from_date AND p.to_date LIMIT 1) AS published_at
     FROM workouts w
     WHERE w.runner_id = ? AND w.date >= ? AND w.date <= ?
       AND NOT EXISTS (
         SELECT 1 FROM ai_plans p
         WHERE p.runner_id = w.runner_id AND p.applied_at = w.updated_at
           AND w.date BETWEEN p.from_date AND p.to_date
           AND w.date < date(p.applied_at, 'localtime')
       )
     ORDER BY w.date`,
    runnerId,
    from,
    to,
  ).map((r) => ({
    id: r.id,
    date: r.date,
    kind: r.kind,
    title: r.title,
    distanceM: r.distance_m ?? undefined,
    durationS: r.duration_s ?? undefined,
    paceSPerKm: r.pace_s_per_km ?? undefined,
    notes: r.notes ?? undefined,
    publishedOn: r.published_at ? todayLocal(new Date(r.published_at)) : undefined,
  }));
}

/** Older applied versions remain evidence; drafts and never-applied versions do not. */
export function getPlanCoverage(runnerId: string): PlanCoverage[] {
  return all<{from_date: string; to_date: string; applied_at: string}>(
    'SELECT from_date, to_date, applied_at FROM ai_plans WHERE runner_id = ? AND applied_at IS NOT NULL',
    runnerId,
  ).flatMap((p) => {
    const start = new Date(p.applied_at);
    if (!Number.isFinite(start.getTime())) return [];
    const effectiveDate = todayLocal(start);
    const from = p.from_date > effectiveDate ? p.from_date : effectiveDate;
    return from <= p.to_date ? [{ from, to: p.to_date }] : [];
  });
}

export function getAvailability(runnerId: string, from = '0000-01-01', to = '9999-12-31'): Availability[] {
  return all<{ date: string; status: Availability['status']; note: string | null }>(
    'SELECT date, status, note FROM availability WHERE runner_id = ? AND date >= ? AND date <= ? ORDER BY date',
    runnerId,
    from,
    to,
  ).map((r) => ({ date: r.date, status: r.status, note: r.note ?? undefined }));
}

export interface Goal extends GoalInput {
  raceName: string;
  /** Road or trail race (from the new-runner wizard). */
  surface?: 'road' | 'trail';
  /** The runner just wants to finish; the target time is an estimate. */
  finishOnly?: boolean;
}

export function getGoal(runnerId: string): Goal | undefined {
  const r = get<{ race_name: string; race_date: string; distance_m: number; target_time_s: number; surface: 'road' | 'trail'; finish_only: number }>(
    'SELECT race_name, race_date, distance_m, target_time_s, surface, finish_only FROM goals WHERE runner_id = ?',
    runnerId,
  );
  return r
    ? { raceName: r.race_name, raceDate: r.race_date, distanceM: r.distance_m, targetTimeS: r.target_time_s, surface: r.surface, finishOnly: Boolean(r.finish_only) }
    : undefined;
}

const km = (m: number) => m / 1000;

/** Typical resting heart rate in the two weeks up to asOf (median), from the watch's mornings. */
function restingHrAsOf(days: WellnessDay[], asOf: string): number | undefined {
  const values = days.filter((d) => d.date > addDays(asOf, -14) && d.date <= asOf && d.restingHr != null).map((d) => d.restingHr!);
  if (values.length < 3) return undefined;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** Everything the Progress page and the goal card need for one runner. */
export function buildInsights(runner: User, today = todayLocal()) {
  // A year of history, also for the oldest point of the 12-week trend.
  const activities = listActivities(runner.id, { from: addDays(today, -460) });
  const workouts = getWorkouts(runner.id, addDays(today, -400));
  const availability = getAvailability(runner.id, addDays(today, -400));
  const wellness = wellnessDays(runner, today);
  const coverage = getPlanCoverage(runner.id);
  const maxHr = runner.max_hr ?? observedMaxHr(activities, today);
  const races = listVerifiedRaceFinishes(runner.id);
  const goal = getGoal(runner.id);
  // A catalog plan that can't get the runner to their goal race puts the goal at risk (server/plans.ts).
  const catalogPlan = runnerPlan(runner.id);
  const planFitsGoal = catalogPlan ? fitsGoal(catalogPlan.style, goal?.distanceM) : true;

  /** Fitness, training load and the goal prediction as they stood on one day (today, or a week ago to compare). */
  const snapshot = (asOf: string) => {
    const acts = activities.filter((a) => a.date <= asOf);
    const fitness = currentForm(acts, races, asOf, maxHr, restingHrAsOf(wellness, asOf));
    const sixWeeksAgo = addDays(asOf, -42);
    const recentRuns = acts.filter((a) => a.isRun && a.date > sixWeeksAgo);
    const avgWeeklyKm = km(recentRuns.reduce((s, a) => s + (a.distanceM ?? 0), 0)) / 6;
    const longestRunKm = km(Math.max(0, ...recentRuns.map((a) => a.distanceM ?? 0)));
    const adherence6w = adherence(evaluateRange(addDays(asOf, -41), addDays(asOf, -1), asOf, workouts, acts, availability, coverage));

    // Consistency fallback: weeks (of the last 6) with 3+ runs.
    let consistentWeeks = 0;
    for (let w = 0; w < 6; w++) {
      const end = addDays(asOf, -7 * w);
      const start = addDays(end, -6);
      if (recentRuns.filter((a) => a.date >= start && a.date <= end).length >= 3) consistentWeeks++;
    }

    let prediction = null;
    if (goal) {
      const planWindowEnd = addDays(goal.raceDate, -14);
      const upcoming = workouts.filter((w) => w.date > asOf && w.date <= planWindowEnd && w.kind !== 'rest' && (!w.publishedOn || w.publishedOn <= asOf));
      const plannedWeeks = new Set(upcoming.map((w) => startOfWeek(w.date)));
      const plannedWeeklyKm = plannedWeeks.size ? km(upcoming.reduce((s, w) => s + (w.distanceM ?? 0), 0)) / plannedWeeks.size : undefined;
      const plannedLongestKm = upcoming.length ? km(Math.max(...upcoming.map((w) => w.distanceM ?? 0))) : undefined;
      prediction = predictGoal(goal, {
        today: asOf,
        fitness,
        runsAvailable: fitnessRuns(acts, asOf).length,
        adherence: adherence6w.rate,
        consistency: consistentWeeks / 6,
        avgWeeklyKm,
        longestRunKm,
        plannedWeeklyKm,
        plannedLongestKm,
      });
    }
    if (prediction && !planFitsGoal) prediction = { ...prediction, outlook: 'at_risk' as const };
    return { fitness, avgWeeklyKm, longestRunKm, adherence6w, prediction };
  };

  const now = snapshot(today);
  const weekAgoDate = addDays(today, -7);
  const before = goal ? snapshot(weekAgoDate) : null;
  const runsLast7 = activities.filter((a) => a.isRun && a.date > weekAgoDate && a.date <= today);

  // Fitness trend: estimate as of the end of each of the last 12 weeks.
  const thisWeek = startOfWeek(today);
  const vdotTrend = Array.from({ length: 12 }, (_, i) => {
    const weekStart = addDays(thisWeek, -7 * (11 - i));
    const asOf = i === 11 ? today : addDays(weekStart, 6);
    return { weekStart, vdot: currentForm(activities, races, asOf, maxHr, restingHrAsOf(wellness, asOf))?.vdot ?? null };
  });

  return {
    today,
    history: runHistory(activities, today),
    maxHr: maxHr ?? null,
    fitness: now.fitness,
    predictions: now.fitness ? racePredictions(now.fitness.vdot) : null,
    vdotTrend,
    weeks: weeklySummaries(8, today, workouts, activities, availability, coverage),
    adherence6w: now.adherence6w,
    avgWeeklyKm: now.avgWeeklyKm,
    longestRunKm: now.longestRunKm,
    goal: goal ?? null,
    prediction: now.prediction,
    /** False when the runner's catalog plan doesn't fit their goal race. */
    planFitsGoal,
    /** The same prediction a week ago, and what happened since, to show how it moved. */
    predictionWeekAgo:
      before?.prediction && now.prediction
        ? {
            asOf: weekAgoDate,
            predictedTimeS: before.prediction.predictedTimeS,
            currentTimeS: before.prediction.currentTimeS,
            probability: before.prediction.probability,
            vdot: before.prediction.currentVdot,
            avgWeeklyKm: before.avgWeeklyKm,
            runsLast7Days: runsLast7.length,
            kmLast7Days: km(runsLast7.reduce((s, a) => s + (a.distanceM ?? 0), 0)),
          }
        : null,
  };
}

/** One row on the trainer's roster. */
export function rosterSummary(runner: User, today = todayLocal()) {
  const insights = buildInsights(runner, today);
  const recent: Activity[] = listActivities(runner.id, { limit: 1 });
  const lastWeek = evaluateRange(addDays(today, -7), addDays(today, -1), today, getWorkouts(runner.id, addDays(today, -7)), listActivities(runner.id, { from: addDays(today, -7) }), getAvailability(runner.id, addDays(today, -7)));
  const upcomingFlags = getAvailability(runner.id, today, addDays(today, 14));
  const thisWeek = insights.weeks[insights.weeks.length - 1];
  const nextPlanned = getWorkouts(runner.id, today, addDays(today, 30)).length;
  const recovery = readiness(wellnessDays(runner, today), today);
  return {
    id: runner.id,
    name: runner.name,
    email: runner.email,
    isDemo: Boolean(runner.is_demo),
    lastActivity: recent[0] ?? null,
    adherence6w: insights.adherence6w.rate,
    weekKm: km(thisWeek.actualDistanceM),
    weekPlannedKm: km(thisWeek.plannedDistanceM),
    avgWeeklyKm: insights.avgWeeklyKm,
    vdot: insights.fitness?.vdot ?? null,
    goal: insights.goal,
    prediction: insights.prediction
      ? { outlook: insights.prediction.outlook, probability: insights.prediction.probability, predictedTimeS: insights.prediction.predictedTimeS }
      : null,
    recovery: recovery && recovery.level !== 'good' ? { level: recovery.level, reasons: recovery.reasons } : null,
    alerts: {
      missedLastWeek: lastWeek.filter((d) => d.status === 'missed').length,
      upcomingUnavailable: upcomingFlags.filter((a) => a.status === 'unavailable').length,
      upcomingLow: upcomingFlags.filter((a) => a.status === 'low').length,
      planDaysAhead: nextPlanned,
    },
  };
}
