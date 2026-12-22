import type { Activity } from '../activities.ts';
import { t } from '../i18n.ts';
import { addDays, eachDay, startOfWeek } from './dates.ts';

export type WorkoutKind = 'easy' | 'long' | 'tempo' | 'intervals' | 'recovery' | 'race' | 'rest';

export interface Workout {
  id: string;
  date: string;
  kind: WorkoutKind;
  title: string;
  distanceM?: number;
  durationS?: number;
  paceSPerKm?: number;
  notes?: string;
  publishedOn?: string;
}

/** A published plan segment, already clipped to the date it took effect. */
export interface PlanCoverage { from: string; to: string }

export interface Availability {
  date: string;
  status: 'unavailable' | 'low';
  note?: string;
}

export type DayStatus = 'completed' | 'partial' | 'missed' | 'excused' | 'unplanned' | 'rest' | 'pending' | 'upcoming';

export interface DayResult {
  date: string;
  status?: DayStatus;
  detail?: string;
  runDistanceM: number;
  runDurationS: number;
}

export const TOLERANCE = 0.2; // up to 20% short of the target still counts as completed; more than the target always does

const isPlannedRun = (w?: Workout) => w != null && w.kind !== 'rest';

export function evaluateDay(
  date: string,
  today: string,
  workout: Workout | undefined,
  activities: Activity[],
  availability: Availability | undefined,
  covered = false,
): DayResult {
  const runs = activities.filter((a) => a.isRun);
  const runDistanceM = runs.reduce((s, a) => s + (a.distanceM ?? 0), 0);
  const runDurationS = runs.reduce((s, a) => s + (a.durationS ?? 0), 0);
  const base = { date, runDistanceM, runDurationS };
  const planned = isPlannedRun(workout);

  if (date > today) return { ...base, status: planned ? 'upcoming' : undefined };

  if (planned && runs.length) {
    const target = workout!.distanceM ?? workout!.durationS;
    const actual = workout!.distanceM != null ? runDistanceM : runDurationS;
    if (!target || !actual) return { ...base, status: 'completed' };
    const diff = (actual - target) / target;
    const pct = Math.round(Math.abs(diff) * 100);
    // Running more than planned is not less than done: the day is completed and the detail says by how much.
    if (diff > TOLERANCE) return { ...base, status: 'completed', detail: t('{pct}% over target', { pct }) };
    if (diff >= -TOLERANCE) return { ...base, status: 'completed' };
    return { ...base, status: 'partial', detail: t('{pct}% short of target', { pct }) };
  }
  if (planned) {
    if (availability?.status === 'unavailable') return { ...base, status: 'excused', detail: t('Marked as can’t train') };
    if (date === today) return { ...base, status: 'pending' };
    return { ...base, status: 'missed' };
  }
  if (runs.length && (workout || covered)) return { ...base, status: 'unplanned', detail: workout?.kind === 'rest' ? t('Run on a rest day') : t('No run planned') };
  if (workout?.kind === 'rest' && date < today) return { ...base, status: 'rest' };
  return base;
}

/** Status for each date in the range. */
export function evaluateRange(
  from: string,
  to: string,
  today: string,
  workouts: Workout[],
  activities: Activity[],
  availability: Availability[],
  coverage: PlanCoverage[] = [],
): DayResult[] {
  const w = new Map(workouts.filter((x) => !x.publishedOn || x.publishedOn <= today).map((x) => [x.date, x]));
  const av = new Map(availability.map((x) => [x.date, x]));
  const byDate = new Map<string, Activity[]>();
  for (const a of activities) byDate.set(a.date, [...(byDate.get(a.date) ?? []), a]);
  return eachDay(from, to).map((d) => evaluateDay(d, today, w.get(d), byDate.get(d) ?? [], av.get(d), coverage.some((p) => p.from <= d && d <= p.to)));
}

export interface Adherence {
  /** 0–1, or null when nothing was planned. */
  rate: number | null;
  completed: number;
  partial: number;
  missed: number;
  excused: number;
  unplanned: number;
}

export function adherence(days: DayResult[]): Adherence {
  const count = (s: DayStatus) => days.filter((d) => d.status === s).length;
  const completed = count('completed');
  const partial = count('partial');
  const missed = count('missed');
  const counted = completed + partial + missed;
  return {
    rate: counted ? (completed + partial * 0.5) / counted : null,
    completed,
    partial,
    missed,
    excused: count('excused'),
    unplanned: count('unplanned'),
  };
}

export interface WeekSummary {
  weekStart: string;
  plannedDistanceM: number;
  actualDistanceM: number;
  adherence: Adherence;
}

/** Weekly (Mon–Sun) planned vs actual for the last `weeks` weeks including the current one. */
export function weeklySummaries(
  weeks: number,
  today: string,
  workouts: Workout[],
  activities: Activity[],
  availability: Availability[],
  coverage: PlanCoverage[] = [],
): WeekSummary[] {
  const thisWeek = startOfWeek(today);
  const out: WeekSummary[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = addDays(thisWeek, -7 * i);
    const weekEnd = addDays(weekStart, 6);
    const days = evaluateRange(weekStart, weekEnd, today, workouts, activities, availability, coverage);
    out.push({
      weekStart,
      plannedDistanceM: workouts.filter((w) => w.date >= weekStart && w.date <= weekEnd && w.kind !== 'rest').reduce((s, w) => s + (w.distanceM ?? 0), 0),
      actualDistanceM: days.reduce((s, d) => s + d.runDistanceM, 0),
      adherence: adherence(days),
    });
  }
  return out;
}

export type ActivityLabel = 'on_plan' | 'partial' | 'off_plan' | 'not_evaluated' | 'cross_training';

/** How a single activity relates to the plan, based on its day's result. */
export function labelActivity(activity: Activity, day: DayResult | undefined): { label: ActivityLabel; detail: string } {
  if (!activity.isRun) return { label: 'cross_training', detail: t('Cross-training') };
  switch (day?.status) {
    case 'completed':
      return { label: 'on_plan', detail: day.detail ?? t('Matches the planned workout') };
    case 'partial':
      return { label: 'partial', detail: day.detail ?? t('Different from the plan') };
    case 'unplanned':
      return { label: 'off_plan', detail: day.detail ?? t('No run planned') };
    default:
      return { label: 'not_evaluated', detail: t('No active plan on this date') };
  }
}
