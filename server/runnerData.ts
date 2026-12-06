import { listActivities, type Activity } from './activities.ts';
import { adherence, evaluateRange, weeklySummaries, type Availability, type Workout, type WorkoutKind } from './analytics/compliance.ts';
import { addDays, startOfWeek, todayLocal } from './analytics/dates.ts';
import { estimateFitness, observedMaxHr, predictGoal, racePredictions, type GoalInput } from './analytics/fitness.ts';
import { all, get } from './db.ts';
import type { User } from './auth.ts';
import { readiness, wellnessDays } from './wellness.ts';

interface WorkoutRow {
  id: string;
  date: string;
  kind: WorkoutKind;
  title: string;
  distance_m: number | null;
  duration_s: number | null;
  pace_s_per_km: number | null;
  notes: string | null;
}

export function getWorkouts(runnerId: string, from = '0000-01-01', to = '9999-12-31'): Workout[] {
  return all<WorkoutRow>(
    'SELECT id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes FROM workouts WHERE runner_id = ? AND date >= ? AND date <= ? ORDER BY date',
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
  }));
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

/** Everything the Progress page and the goal card need for one runner. */
export function buildInsights(runner: User, today = todayLocal()) {
  const activities = listActivities(runner.id, { from: addDays(today, -400) });
  const workouts = getWorkouts(runner.id, addDays(today, -400));
  const availability = getAvailability(runner.id, addDays(today, -400));
  const maxHr = runner.max_hr ?? observedMaxHr(activities, today);

  const fitness = estimateFitness(activities, today, maxHr);
  const sixWeeksAgo = addDays(today, -42);
  const recentRuns = activities.filter((a) => a.isRun && a.date > sixWeeksAgo && a.date <= today);
  const avgWeeklyKm = km(recentRuns.reduce((s, a) => s + (a.distanceM ?? 0), 0)) / 6;
  const longestRunKm = km(Math.max(0, ...recentRuns.map((a) => a.distanceM ?? 0)));

  const last6 = evaluateRange(addDays(today, -41), addDays(today, -1), today, workouts, activities, availability);
  const adherence6w = adherence(last6);

  // Consistency fallback: weeks (of the last 6) with 3+ runs.
  let consistentWeeks = 0;
  for (let w = 0; w < 6; w++) {
    const end = addDays(today, -7 * w);
    const start = addDays(end, -6);
    if (recentRuns.filter((a) => a.date >= start && a.date <= end).length >= 3) consistentWeeks++;
  }

  // Fitness trend: estimate as of the end of each of the last 12 weeks.
  const thisWeek = startOfWeek(today);
  const vdotTrend = Array.from({ length: 12 }, (_, i) => {
    const weekStart = addDays(thisWeek, -7 * (11 - i));
    const asOf = i === 11 ? today : addDays(weekStart, 6);
    return { weekStart, vdot: estimateFitness(activities, asOf, maxHr)?.vdot ?? null };
  });

  const goal = getGoal(runner.id);
  let prediction = null;
  if (goal) {
    const planWindowEnd = addDays(goal.raceDate, -14);
    const upcoming = workouts.filter((w) => w.date > today && w.date <= planWindowEnd && w.kind !== 'rest');
    const plannedWeeks = new Set(upcoming.map((w) => startOfWeek(w.date)));
    const plannedWeeklyKm = plannedWeeks.size ? km(upcoming.reduce((s, w) => s + (w.distanceM ?? 0), 0)) / plannedWeeks.size : undefined;
    const plannedLongestKm = upcoming.length ? km(Math.max(...upcoming.map((w) => w.distanceM ?? 0))) : undefined;
    prediction = predictGoal(goal, {
      today,
      fitness,
      adherence: adherence6w.rate,
      consistency: consistentWeeks / 6,
      avgWeeklyKm,
      longestRunKm,
      plannedWeeklyKm,
      plannedLongestKm,
    });
  }

  return {
    today,
    maxHr: maxHr ?? null,
    fitness,
    predictions: fitness ? racePredictions(fitness.vdot) : null,
    vdotTrend,
    weeks: weeklySummaries(8, today, workouts, activities, availability),
    adherence6w,
    avgWeeklyKm,
    longestRunKm,
    goal: goal ?? null,
    prediction,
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
