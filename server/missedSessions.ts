// Missed sessions on a catalog plan. After the morning import, each planned session from the last two
// days that has no run is handled once, by the plan creator's rule for that kind of session:
//   move → a copy goes on the next free available day of the same week (never two sessions on one day,
//          and never next to another hard day unless the plan allows it); none free → skipped;
//   skip → left as missed.
// The missed day stays in the calendar as missed, so adherence stays honest.

import { randomUUID } from 'node:crypto';
import { get, run } from './db.ts';
import { listActivities } from './activities.ts';
import { evaluateDay, type Workout } from './analytics/compliance.ts';
import { addDays, startOfWeek, todayLocal } from './analytics/dates.ts';
import { getAvailability, getWorkouts } from './runnerData.ts';
import { HARD_TYPES, runnerPlan, type PlanStyle, type SessionType } from './plans.ts';
import { dayLabel, t } from './i18n.ts';

/** Which kind of session in the plan form a calendar workout is. */
export function sessionType(w: Pick<Workout, 'kind' | 'title' | 'notes'>): SessionType | null {
  const words = `${w.title} ${w.notes ?? ''}`.toLowerCase();
  switch (w.kind) {
    case 'long':
      return 'long';
    case 'tempo':
      return 'tempo';
    case 'intervals':
      if (/sprint/.test(words)) return 'sprints';
      if (/hill|kaln/.test(words)) return 'hills';
      return 'intervals';
    case 'easy':
    case 'recovery':
      return /stride|spurt/.test(words) ? 'strides' : 'easy';
    default:
      return null; // race, rest
  }
}

const isHard = (w: Workout | undefined) => {
  const type = w ? sessionType(w) : null;
  return type != null && HARD_TYPES.includes(type);
};

/** The day a missed session moves to, or null when none fits. */
export function moveTarget(missed: Workout, style: PlanStyle, workouts: Workout[], blocked: Set<string>, today: string): string | null {
  // The missed day itself wasn't run, so it doesn't count as a hard neighbour.
  const byDate = new Map(workouts.filter((w) => w.date !== missed.date).map((w) => [w.date, w]));
  const weekEnd = addDays(startOfWeek(missed.date), 6);
  const hard = isHard(missed);
  for (let d = today; d <= weekEnd; d = addDays(d, 1)) {
    const there = byDate.get(d);
    if (there && there.kind !== 'rest') continue;
    if (blocked.has(d)) continue;
    if (hard && !style.allowHardBackToBack && (isHard(byDate.get(addDays(d, -1))) || isHard(byDate.get(addDays(d, 1))))) continue;
    return d;
  }
  return null;
}

export interface MissedResult {
  date: string;
  action: 'moved' | 'skipped';
  movedTo?: string;
}

/** Handles the last two days' missed sessions for a runner on a catalog plan. Safe to call often. */
export function handleMissedSessions(runnerId: string, today = todayLocal()): MissedResult[] {
  const plan = runnerPlan(runnerId);
  if (!plan) return [];
  const out: MissedResult[] = [];
  for (const date of [addDays(today, -2), addDays(today, -1)]) {
    if (get('SELECT 1 FROM missed_sessions WHERE runner_id = ? AND date = ?', runnerId, date)) continue;
    const workout = getWorkouts(runnerId, date, date)[0];
    if (!workout || workout.kind === 'rest') continue;
    const flag = getAvailability(runnerId, date, date)[0];
    const status = evaluateDay(date, today, workout, listActivities(runnerId, { from: date, to: date }), flag).status;
    if (status !== 'missed') continue;
    const type = sessionType(workout);
    const rule = type ? plan.style.rules[type] : null;
    let movedTo: string | null = null;
    if (rule?.ifMissed === 'move') {
      const weekEnd = addDays(startOfWeek(date), 6);
      const blocked = new Set(getAvailability(runnerId, today, weekEnd).map((a) => a.date));
      movedTo = moveTarget(workout, plan.style, getWorkouts(runnerId, addDays(today, -1), addDays(weekEnd, 1)), blocked, today);
    }
    if (movedTo) {
      run('DELETE FROM workouts WHERE runner_id = ? AND date = ?', runnerId, movedTo);
      run(
        'INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        randomUUID(),
        runnerId,
        movedTo,
        workout.kind,
        workout.title,
        workout.distanceM ?? null,
        workout.durationS ?? null,
        workout.paceSPerKm ?? null,
        [t('Moved from {day}, when it was missed.', { day: dayLabel(date) }), workout.notes].filter(Boolean).join(' '),
        new Date().toISOString(),
      );
    }
    run(
      'INSERT INTO missed_sessions (runner_id, date, action, moved_to, created_at) VALUES (?, ?, ?, ?, ?)',
      runnerId,
      date,
      movedTo ? 'moved' : 'skipped',
      movedTo,
      new Date().toISOString(),
    );
    out.push(movedTo ? { date, action: 'moved', movedTo } : { date, action: 'skipped' });
  }
  return out;
}
