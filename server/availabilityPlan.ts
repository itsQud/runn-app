// Availability flags change the plan, not just inform the trainer:
//   "Can't train"   → that day's session moves to the nearest free day (or is dropped if none fits);
//   "Low intensity" → a hard session (long, tempo, intervals) becomes a shorter easy run.
// What was there before is kept on the flag, so clearing or changing the flag puts it back.

import { randomUUID } from 'node:crypto';
import { all, get, run, tx } from './db.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import type { WorkoutKind } from './analytics/compliance.ts';
import { t } from './i18n.ts';

interface WorkoutData {
  kind: WorkoutKind;
  title: string;
  distance_m: number | null;
  duration_s: number | null;
  pace_s_per_km: number | null;
  notes: string | null;
}

interface FlagRow {
  status: 'unavailable' | 'low';
  adjusted: number;
  original: string | null;
  moved_to: string | null;
  moved_over: string | null;
}

const workoutOn = (runnerId: string, date: string) =>
  get<WorkoutData>('SELECT kind, title, distance_m, duration_s, pace_s_per_km, notes FROM workouts WHERE runner_id = ? AND date = ?', runnerId, date);

function putWorkout(runnerId: string, date: string, w: WorkoutData | null) {
  run('DELETE FROM workouts WHERE runner_id = ? AND date = ?', runnerId, date);
  if (!w) return;
  run(
    'INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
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

const isSession = (w: WorkoutData | undefined): w is WorkoutData => Boolean(w && w.kind !== 'rest');
const HARD: WorkoutKind[] = ['long', 'tempo', 'intervals'];
const roundKm = (m: number) => Math.max(3000, Math.round(m / 1000) * 1000);

/** Nearest day (next day first, then the day before, up to 3 days away) that is free: rest or nothing planned, no flag. */
function freeDayNear(runnerId: string, date: string): string | null {
  const today = todayLocal();
  for (const off of [1, -1, 2, -2, 3, -3]) {
    const d = addDays(date, off);
    if (d < today) continue;
    if (isSession(workoutOn(runnerId, d))) continue;
    if (get('SELECT 1 FROM availability WHERE runner_id = ? AND date = ?', runnerId, d)) continue;
    // Don't put a hard session right next to another hard one.
    const neighbours = [workoutOn(runnerId, addDays(d, -1)), workoutOn(runnerId, addDays(d, 1))];
    if (neighbours.some((w) => w && HARD.includes(w.kind) && addDays(d, -1) !== date && addDays(d, 1) !== date)) continue;
    return d;
  }
  return null;
}

/** Puts back what an earlier flag on this day changed. */
function restore(runnerId: string, date: string, flag: FlagRow) {
  if (!flag.adjusted) return;
  if (flag.original) putWorkout(runnerId, date, JSON.parse(flag.original) as WorkoutData);
  if (flag.moved_to) {
    // Only undo the move if the moved session is still there unchanged (the trainer may have edited it).
    const moved = workoutOn(runnerId, flag.moved_to);
    const original = flag.original ? (JSON.parse(flag.original) as WorkoutData) : null;
    if (moved && original && moved.title === original.title && moved.kind === original.kind) {
      putWorkout(runnerId, flag.moved_to, flag.moved_over ? (JSON.parse(flag.moved_over) as WorkoutData) : null);
    }
  }
  run('UPDATE availability SET adjusted = 0, original = NULL, moved_to = NULL, moved_over = NULL WHERE runner_id = ? AND date = ?', runnerId, date);
}

export type PlanChange = { kind: 'moved'; to: string } | { kind: 'dropped' } | { kind: 'easier' } | null;

/** Changes the plan for a flag that was just set. Returns what changed, for the runner's message. */
function adjust(runnerId: string, date: string, status: FlagRow['status']): PlanChange {
  const w = workoutOn(runnerId, date);
  if (!isSession(w) || w.kind === 'race') {
    run('UPDATE availability SET adjusted = 1 WHERE runner_id = ? AND date = ?', runnerId, date);
    return null;
  }
  const original = JSON.stringify(w);
  if (status === 'unavailable') {
    const to = freeDayNear(runnerId, date);
    const over = to ? workoutOn(runnerId, to) : undefined;
    if (to) putWorkout(runnerId, to, { ...w, notes: [t('Moved from {date}: you can’t train that day.', { date }), w.notes].filter(Boolean).join(' ') });
    putWorkout(runnerId, date, { kind: 'rest', title: t('Rest day'), distance_m: null, duration_s: null, pace_s_per_km: null, notes: to ? t('Session moved to {date}.', { date: to }) : t('Session dropped: no free day nearby.') });
    run('UPDATE availability SET adjusted = 1, original = ?, moved_to = ?, moved_over = ? WHERE runner_id = ? AND date = ?', original, to, over ? JSON.stringify(over) : null, runnerId, date);
    return to ? { kind: 'moved', to } : { kind: 'dropped' };
  }
  if (!HARD.includes(w.kind)) {
    run('UPDATE availability SET adjusted = 1 WHERE runner_id = ? AND date = ?', runnerId, date);
    return null;
  }
  const km = w.distance_m ? roundKm(w.distance_m * (w.kind === 'long' ? 0.6 : 0.75)) : 6000;
  putWorkout(runnerId, date, {
    kind: 'easy',
    title: t('Easy run'),
    distance_m: km,
    duration_s: null,
    pace_s_per_km: null,
    notes: t('Made easier: you marked this day as low intensity (was “{title}”).', { title: w.title }),
  });
  run('UPDATE availability SET adjusted = 1, original = ?, moved_to = NULL, moved_over = NULL WHERE runner_id = ? AND date = ?', original, runnerId, date);
  return { kind: 'easier' };
}

const flagRow = (runnerId: string, date: string) =>
  get<FlagRow>('SELECT status, adjusted, original, moved_to, moved_over FROM availability WHERE runner_id = ? AND date = ?', runnerId, date);

/** Sets (or changes) a flag and adjusts the plan to it. */
export function setAvailability(runnerId: string, date: string, status: FlagRow['status'], note: string | null): PlanChange {
  return tx(() => {
    const before = flagRow(runnerId, date);
    if (before) restore(runnerId, date, before);
    run(
      `INSERT INTO availability (runner_id, date, status, note) VALUES (?, ?, ?, ?)
       ON CONFLICT(runner_id, date) DO UPDATE SET status = excluded.status, note = excluded.note`,
      runnerId,
      date,
      status,
      note,
    );
    return adjust(runnerId, date, status);
  });
}

/** Clears a flag and puts the plan back the way it was. */
export function clearAvailability(runnerId: string, date: string) {
  tx(() => {
    const before = flagRow(runnerId, date);
    if (before) restore(runnerId, date, before);
    run('DELETE FROM availability WHERE runner_id = ? AND date = ?', runnerId, date);
  });
}

/** Flags set before plans followed them: adjust today's and future ones once (runs on server start). */
export function adjustPendingFlags() {
  const rows = all<{ runner_id: string; date: string; status: FlagRow['status'] }>('SELECT runner_id, date, status FROM availability WHERE adjusted = 0 AND date >= ? ORDER BY date', todayLocal());
  for (const r of rows) tx(() => adjust(r.runner_id, r.date, r.status));
  if (rows.length) console.log(`[runn] Adjusted the plan for ${rows.length} availability flag(s).`);
}
