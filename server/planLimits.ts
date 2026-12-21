// The long run and pace settings of a training plan, turned into numbers for one runner and enforced
// on the weeks written for them. The model gets the same numbers in its prompt; this is the check after.
import type { AiPlan } from './aiCoach.ts';
import { addDays, startOfWeek } from './analytics/dates.ts';
import { paceAtFraction, timeForVdot, vdotFromRace } from './analytics/fitness.ts';
import { dayLabel, t } from './i18n.ts';
import type { PlanStyle } from './plans.ts';

/** Training paces for one runner, seconds per km. */
export interface PlanPaces {
  source: 'form' | 'goal';
  recovery: number;
  easy: number;
  long: number;
  marathon: number;
  threshold: number;
  interval: number;
}

export interface PlanLimits {
  longRun: PlanStyle['longRun'];
  /** The admin's longest run for the runner's level. */
  levelMaxKm: number;
  /** Longest run of the last six weeks (0 = none). */
  longestRecentKm: number;
  /** Average week of the last six weeks. */
  avgWeeklyKm: number;
  /** null = no fitness estimate, so no pace is given at all. */
  paces: PlanPaces | null;
}

/** Recovery runs are at least this much slower than easy runs. */
const RECOVERY_EXTRA_S = 15;

/**
 * Paces for the plan's pace settings. From the runner's current form, or from their goal time when the
 * plan says so and there is a goal; easy and long runs are then slower than marathon pace by the plan's seconds.
 */
export function planPaces(pace: PlanStyle['pace'], vdot: number | null | undefined, goal?: { distanceM: number; targetTimeS: number } | null): PlanPaces | null {
  const fromGoal = pace.source === 'goal' && goal && goal.targetTimeS > 0 ? vdotFromRace(goal.distanceM, goal.targetTimeS) : null;
  const base = fromGoal ?? vdot;
  if (!base) return null;
  const marathon = timeForVdot(42195, base) / 42.195;
  const easy = marathon + pace.easySlowerS;
  return {
    source: fromGoal ? 'goal' : 'form',
    recovery: Math.max(paceAtFraction(base, 0.62), easy + RECOVERY_EXTRA_S),
    easy,
    long: marathon + pace.longSlowerS,
    marathon,
    threshold: paceAtFraction(base, 0.88),
    interval: paceAtFraction(base, 0.975),
  };
}

type Cut = { km: number; why: string };
/** Down to half a kilometre, so a cut never ends above its limit. */
const halfKm = (km: number) => Math.floor(km * 2 + 1e-6) / 2;

/** The longest any run may be this week, and which limit decides. */
function longestAllowed(limits: PlanLimits, base: number): Cut {
  const options: Cut[] = [
    { km: limits.longRun.maxKm, why: t('the longest run this plan allows') },
    { km: limits.levelMaxKm, why: t('the longest run for this running level') },
  ];
  // At least one more kilometre, so very short runs can still grow.
  if (base > 0) options.push({ km: Math.max(base * (1 + limits.longRun.overLongestPct / 100), base + 1), why: t('long runs grow step by step from the recent ones') });
  return options.reduce((a, b) => (b.km < a.km ? b : a));
}

/** Applies the limits to a written plan. Races are left alone. Returns the plan with what was changed added to adjustments. */
export function enforceLimits(plan: AiPlan, limits: PlanLimits, window: { from: string; to: string }): AiPlan {
  const adjustments = [...plan.adjustments];
  const workouts = plan.workouts.map((w) => ({ ...w }));
  const cutKm = new Map<string, number>();
  let base = limits.longestRecentKm;

  for (const weekStart of [...new Set(workouts.map((w) => startOfWeek(w.date)))].sort()) {
    const week = workouts.filter((w) => startOfWeek(w.date) === weekStart);
    const runs = week.filter((w) => w.kind !== 'race' && w.distanceM != null);
    const shorten = (w: (typeof runs)[number], cut: Cut) => {
      const from = w.distanceM! / 1000;
      const to = halfKm(cut.km);
      if (from <= cut.km || to <= 0) return;
      adjustments.push(t('Shortened the {day} run from {from} to {to} km: {why}.', { day: dayLabel(w.date), from: Math.round(from * 10) / 10, to, why: cut.why }));
      cutKm.set(weekStart, (cutKm.get(weekStart) ?? 0) + from - to);
      w.distanceM = Math.round(to * 1000);
      // The text was written for the longer run.
      if (/\d/.test(w.title)) w.title = w.kind === 'long' ? t('Long run') : t('Run');
      w.notes = w.kind === 'long' ? t('A calm, even effort. You should be able to talk the whole way.') : t('Shortened to fit the plan. Keep the effort comfortable.');
    };

    const cap = longestAllowed(limits, base);
    for (const w of runs) shorten(w, cap);

    // The share of the week: from three runs on, not in a race week. A week the plan covers only partly
    // is measured against the runner's usual week, because its other days are not in the plan.
    const whole = weekStart >= window.from && addDays(weekStart, 6) <= window.to;
    const usual = whole ? 0 : limits.avgWeeklyKm;
    const check = runs.length === week.length && (runs.length >= 3 || usual > 0);
    for (const w of check ? runs.filter((r) => r.kind === 'long') : []) {
      const others = runs.filter((r) => r !== w).map((r) => r.distanceM! / 1000);
      const share = limits.longRun.sharePct / 100;
      const km = Math.max((others.reduce((s, x) => s + x, 0) * share) / (1 - share), usual * share, ...others);
      shorten(w, { km, why: t('at most {n}% of the week’s distance', { n: limits.longRun.sharePct }) });
    }
    base = Math.max(base, ...runs.map((w) => w.distanceM! / 1000));
  }

  const paces = limits.paces;
  let slowed = 0;
  for (const w of workouts) {
    if (w.paceSPerKm == null || w.kind === 'race') continue;
    if (!paces) {
      w.paceSPerKm = undefined;
      continue;
    }
    if (w.kind !== 'easy' && w.kind !== 'recovery' && w.kind !== 'long') continue;
    const fastest = Math.round(paces[w.kind]);
    if (w.paceSPerKm >= fastest) continue;
    w.paceSPerKm = fastest;
    // A pace written in the note would contradict the new one.
    if (w.notes && /\d:\d\d/.test(w.notes)) w.notes = t('A calm, even effort. You should be able to talk the whole way.');
    slowed++;
  }
  if (slowed) adjustments.push(t('Slowed down easy and long runs to the plan’s pace: {n}.', { n: slowed }));

  return {
    ...plan,
    workouts,
    weeks: plan.weeks.map((w) => ({ ...w, targetKm: Math.max(0, Math.round((w.targetKm - (cutKm.get(w.weekStart) ?? 0)) * 10) / 10) })),
    adjustments,
  };
}
