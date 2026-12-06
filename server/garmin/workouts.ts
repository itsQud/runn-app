// Sends the runner's upcoming planned workouts to their Garmin Connect calendar (and so to the watch),
// and tracks what has changed since the last send: new, changed, removed or already synced.
//
// Each sent workout is a Garmin workout named "Runn · <title>" scheduled on its date. A changed day is
// re-sent (old Garmin workout deleted, new one created); a day removed from the plan is deleted in Garmin.

import { createHash } from 'node:crypto';
import { all, get, getIntegration, run, tx } from '../db.ts';
import type { Workout } from '../analytics/compliance.ts';
import { addDays, todayLocal } from '../analytics/dates.ts';
import { getWorkouts } from '../runnerData.ts';
import { userGarminRequest } from './api.ts';
import { garminSteps, paceTarget, parseStructure } from './intervals.ts';

export const SYNC_DAYS = 42; // how far ahead the plan is sent

export type SyncStatus = 'new' | 'changed' | 'removed' | 'synced';

export interface SyncItem {
  date: string;
  status: SyncStatus;
  title: string;
  kind: string;
  distanceM?: number;
  durationS?: number;
  previousTitle?: string; // for changed/removed: what Garmin has now
}

interface SyncRow {
  runner_id: string;
  date: string;
  garmin_workout_id: string;
  fingerprint: string;
  title: string;
  synced_at: string;
}

const PLANNED = (w: Workout) => w.kind !== 'rest';

export function fingerprint(w: Omit<Workout, 'id'>): string {
  // "steps-v1": quality sessions sent before they were split into interval steps get re-sent once.
  const version = parseStructure(w) ? ['steps-v1'] : [];
  const key = JSON.stringify([w.kind, w.title, w.distanceM ?? null, w.durationS ?? null, w.paceSPerKm ?? null, w.notes ?? null, ...version]);
  return createHash('sha1').update(key).digest('hex');
}

// ---------- Garmin workout JSON ----------

const RUNNING = { sportTypeId: 1, sportTypeKey: 'running' };

/**
 * One Garmin workout for a planned day. Intervals and tempo runs whose notes describe the set become
 * warm-up, repeats of interval + recovery, and cool-down (each a lap on the watch); anything else is a
 * single run step ending on distance (or time), with a pace target when known.
 */
export function toGarminWorkout(w: Omit<Workout, 'id'>) {
  const blocks = parseStructure(w);
  const end = w.distanceM
    ? { endCondition: { conditionTypeId: 3, conditionTypeKey: 'distance' }, endConditionValue: Math.round(w.distanceM) }
    : w.durationS
      ? { endCondition: { conditionTypeId: 2, conditionTypeKey: 'time' }, endConditionValue: Math.round(w.durationS) }
      : { endCondition: { conditionTypeId: 1, conditionTypeKey: 'lap.button' } };
  const steps = blocks
    ? garminSteps(blocks)
    : [
        {
          type: 'ExecutableStepDTO',
          stepOrder: 1,
          stepType: { stepTypeId: 3, stepTypeKey: 'interval' },
          description: w.title.slice(0, 100),
          ...end,
          ...paceTarget(w.paceSPerKm),
        },
      ];
  return {
    workoutName: `Runn · ${w.title}`.slice(0, 80),
    description: (w.notes ?? '').slice(0, 500) || undefined,
    sportType: RUNNING,
    workoutSegments: [{ segmentOrder: 1, sportType: RUNNING, workoutSteps: steps }],
  };
}

// ---------- What changed since the last send ----------

export function syncStatus(runnerId: string, today = todayLocal()) {
  const to = addDays(today, SYNC_DAYS - 1);
  const plan = getWorkouts(runnerId, today, to).filter(PLANNED);
  const rows = all<SyncRow>('SELECT * FROM garmin_workout_sync WHERE runner_id = ? AND date >= ?', runnerId, today);
  const sent = new Map(rows.map((r) => [r.date, r]));
  const items: SyncItem[] = [];
  for (const w of plan) {
    const row = sent.get(w.date);
    const status: SyncStatus = !row ? 'new' : row.fingerprint === fingerprint(w) ? 'synced' : 'changed';
    items.push({ date: w.date, status, title: w.title, kind: w.kind, distanceM: w.distanceM, durationS: w.durationS, previousTitle: status === 'changed' ? row!.title : undefined });
    sent.delete(w.date);
  }
  for (const row of sent.values()) items.push({ date: row.date, status: 'removed', title: row.title, kind: 'rest', previousTitle: row.title });
  items.sort((a, b) => a.date.localeCompare(b.date));
  const count = (s: SyncStatus) => items.filter((i) => i.status === s).length;
  const last = get<{ at: string | null }>('SELECT MAX(synced_at) AS at FROM garmin_workout_sync WHERE runner_id = ?', runnerId)?.at ?? null;
  return {
    connected: Boolean(getIntegration(runnerId, 'garmin')),
    from: today,
    to,
    lastSentAt: last,
    counts: { new: count('new'), changed: count('changed'), removed: count('removed'), synced: count('synced') },
    items,
  };
}

// ---------- Send ----------

export async function pushToGarmin(runnerId: string, today = todayLocal()) {
  const to = addDays(today, SYNC_DAYS - 1);
  const plan = new Map(getWorkouts(runnerId, today, to).filter(PLANNED).map((w) => [w.date, w]));
  const rows = all<SyncRow>('SELECT * FROM garmin_workout_sync WHERE runner_id = ? AND date >= ?', runnerId, today);
  const sent = new Map(rows.map((r) => [r.date, r]));
  const result = { created: 0, updated: 0, removed: 0, errors: [] as { date: string; message: string }[] };
  const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

  // Days no longer in the plan: delete them in Garmin.
  for (const row of rows) {
    if (plan.has(row.date)) continue;
    try {
      await userGarminRequest(runnerId, 'DELETE', `/workout-service/workout/${row.garmin_workout_id}`);
      run('DELETE FROM garmin_workout_sync WHERE runner_id = ? AND date = ?', runnerId, row.date);
      result.removed++;
    } catch (err) {
      result.errors.push({ date: row.date, message: message(err) });
    }
  }

  // New and changed days: create (and for changed, replace) the Garmin workout, then schedule it.
  for (const [date, w] of plan) {
    const row = sent.get(date);
    const fp = fingerprint(w);
    if (row && row.fingerprint === fp) continue;
    try {
      if (row) await userGarminRequest(runnerId, 'DELETE', `/workout-service/workout/${row.garmin_workout_id}`);
      const created = await userGarminRequest<{ workoutId: number | string }>(runnerId, 'POST', '/workout-service/workout', toGarminWorkout(w));
      if (!created?.workoutId) throw new Error('Garmin did not return a workout id.');
      await userGarminRequest(runnerId, 'POST', `/workout-service/schedule/${created.workoutId}`, { date });
      tx(() => {
        run(
          `INSERT INTO garmin_workout_sync (runner_id, date, garmin_workout_id, fingerprint, title, synced_at) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(runner_id, date) DO UPDATE SET garmin_workout_id = excluded.garmin_workout_id, fingerprint = excluded.fingerprint,
             title = excluded.title, synced_at = excluded.synced_at`,
          runnerId,
          date,
          String(created.workoutId),
          fp,
          w.title,
          new Date().toISOString(),
        );
      });
      if (row) result.updated++;
      else result.created++;
    } catch (err) {
      result.errors.push({ date, message: message(err) });
    }
  }
  // Past days no longer need tracking.
  run('DELETE FROM garmin_workout_sync WHERE runner_id = ? AND date < ?', runnerId, today);
  return result;
}
