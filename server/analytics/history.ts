import type { Activity } from '../activities.ts';
import { addDays, startOfWeek } from './dates.ts';

// What a runner has already handled over the last six months. A plan uses it to build back faster toward
// distances they know, instead of treating them as new to them (server/planLimits.ts).

export const HISTORY_WEEKS = 26;
/** This many of the biggest weeks make the proven week, so one unusual week does not decide. */
const BEST_WEEKS = 4;

export interface RunHistory {
  /** The last 26 full weeks, oldest first. */
  weeks: { weekStart: string; km: number; longestKm: number }[];
  /** Average of the four biggest weeks (0 = fewer than four weeks with runs). */
  provenWeekKm: number;
  /** The second longest run, so a single race or one-off does not count as training (0 = fewer than two runs). */
  provenLongKm: number;
  /** The middle run of 3 km or more: what an ordinary run is for this runner (0 = none). */
  typicalRunKm: number;
}

export function runHistory(activities: Activity[], asOf: string): RunHistory {
  const thisWeek = startOfWeek(asOf);
  const from = addDays(thisWeek, -7 * HISTORY_WEEKS);
  const runs = activities.filter((a) => a.isRun && a.date >= from && a.date <= asOf && (a.distanceM ?? 0) > 0);
  const weeks = Array.from({ length: HISTORY_WEEKS }, (_, i) => {
    const weekStart = addDays(from, 7 * i);
    const end = addDays(weekStart, 6);
    const km = runs.filter((a) => a.date >= weekStart && a.date <= end).map((a) => a.distanceM! / 1000);
    return { weekStart, km: km.reduce((s, x) => s + x, 0), longestKm: Math.max(0, ...km) };
  });
  const best = weeks.map((w) => w.km).filter((x) => x > 0).sort((a, b) => b - a).slice(0, BEST_WEEKS);
  const ordinary = runs.map((a) => a.distanceM! / 1000).filter((x) => x >= 3).sort((a, b) => a - b);
  return {
    weeks,
    provenWeekKm: best.length === BEST_WEEKS ? best.reduce((s, x) => s + x, 0) / BEST_WEEKS : 0,
    provenLongKm: runs.map((a) => a.distanceM! / 1000).sort((a, b) => b - a)[1] ?? 0,
    typicalRunKm: ordinary[Math.floor(ordinary.length / 2)] ?? 0,
  };
}
