// The long run and pace settings of a training plan, turned into numbers for one runner and enforced
// on the weeks written for them. The model gets the same numbers in its prompt; this is the check after.
import type { AiPlan } from './aiCoach.ts';
import { addDays, startOfWeek } from './analytics/dates.ts';
import { paceAtFraction, timeForVdot, vdotFromRace } from './analytics/fitness.ts';
import type { WorkoutKind } from './analytics/compliance.ts';
import { fmtPace } from './analytics/simpleCoach.ts';
import { dayLabel, num, t } from './i18n.ts';
import type { PlanStyle, SessionType } from './plans.ts';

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
  /** What the runner usually runs in a week (0 = no recent runs). */
  usualWeekKm: number;
  /** The admin's limits for the runner's level. */
  maxDaysPerWeek: number;
  weeklyIncreasePct: number;
  /** What the runner already handled in the last 12 months: below it, distance may come back faster. */
  proven?: { weekKm: number; longKm: number } | null;
  /** The plan's lighter week every N weeks (0 = never). */
  recoveryEvery?: number;
  /** Which sessions go first when the level allows fewer days. */
  rules: PlanStyle['rules'];
  /** Already run in the calendar week the plan starts in; both count toward that week's limits. */
  startWeek?: { weekStart: string; km: number; days: number };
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

/** A run is never shortened below this to fit a week. */
const SHORTEST_KM = 3;
/** In a small week runs are taken out until the rest average this, but never below this many runs. */
const USEFUL_KM = 4;
const FEWEST_RUNS = 3;
/** Least important first: which session a week loses when it has too many days. */
const DROP_ORDER: WorkoutKind[] = ['recovery', 'easy', 'intervals', 'tempo', 'long'];

/** The most a week may hold after weeks of `usualKm`. At least two more kilometres, so very short weeks can still grow. */
export const weekLimitKm = (usualKm: number, increasePct: number) => Math.max(usualKm * (1 + increasePct / 100), usualKm + 2);

/** Building back is allowed up to this share of the proven week; from there the level's limit applies again. */
const REBUILD_TO = 0.8;
const REBUILD_PCT = 20;
/** Long runs then come back by this much a week, and never by more than a quarter. */
const REBUILD_LONG_KM = 3;
const REBUILD_LONG_PCT = 25;

/** Where building back faster ends (0 = no such history). */
export const rebuildWeekKm = (limits: Pick<PlanLimits, 'proven'>) => (limits.proven?.weekKm ?? 0) * REBUILD_TO;

/** Someone coming back starts from this share of the proven week, as far as a run they just did carries it. */
const RESTART_SHARE = 0.5;
const RESTART_PER_LONG_RUN = 1.5;

/**
 * The week a returning runner starts from: half of what they handled before, and at most one and a half times
 * their longest run of the last two weeks. So one good 10 km run counts, and a careful 3 km one keeps the start small.
 */
export const restartWeekKm = (limits: Pick<PlanLimits, 'proven'>, longestLatelyKm: number) => Math.min((limits.proven?.weekKm ?? 0) * RESTART_SHARE, longestLatelyKm * RESTART_PER_LONG_RUN);

/** The most the next week may hold when the biggest recent week was `usualKm`. */
export function weekCeilingKm(limits: Pick<PlanLimits, 'proven' | 'weeklyIncreasePct'>, usualKm: number) {
  return Math.max(weekLimitKm(usualKm, limits.weeklyIncreasePct), Math.min(usualKm * (1 + REBUILD_PCT / 100), rebuildWeekKm(limits)));
}

/** The longest the next long run may be after one of `longestKm`, before the plan's and the level's own limits. */
export function longCeilingKm(limits: Pick<PlanLimits, 'proven' | 'longRun'>, longestKm: number) {
  // At least one more kilometre, so very short runs can still grow.
  const usual = Math.max(longestKm * (1 + limits.longRun.overLongestPct / 100), longestKm + 1);
  return Math.max(usual, Math.min(longestKm + REBUILD_LONG_KM, longestKm * (1 + REBUILD_LONG_PCT / 100), limits.proven?.longKm ?? 0));
}

/** A lighter week holds at most this share of the week before. A week the plan already wrote this light counts too. */
const LIGHTER = 0.8;
const ALREADY_LIGHTER = 0.85;

type Cut = { km: number; why: string };
/** Down to half a kilometre, so a cut never ends above its limit. */
const halfKm = (km: number) => Math.floor(km * 2 + 1e-6) / 2;

/** The longest any run may be this week, and which limit decides. */
function longestAllowed(limits: PlanLimits, base: number): Cut {
  const options: Cut[] = [
    { km: limits.longRun.maxKm, why: t('the longest run this plan allows') },
    { km: limits.levelMaxKm, why: t('the longest run for this running level') },
  ];
  if (base > 0) options.push({ km: longCeilingKm(limits, base), why: t('long runs grow step by step from the recent ones') });
  return options.reduce((a, b) => (b.km < a.km ? b : a));
}

const RULE_FOR: Partial<Record<WorkoutKind, SessionType>> = { easy: 'easy', recovery: 'easy', long: 'long', tempo: 'tempo', intervals: 'intervals' };

/** Below this a warm-up and cool-down leave no room for hard work. */
const QUALITY_MIN_KM = 5;

/** A shortened tempo or interval session: the text matches the distance, and the pace no longer covers the whole run. */
function rewriteCut(w: AiPlan['workouts'][number], paces: PlanPaces | null) {
  if (w.distanceM! / 1000 < QUALITY_MIN_KM) {
    w.kind = 'easy';
    w.title = t('Easy run');
    w.paceSPerKm = paces ? Math.round(paces.easy) : undefined;
    w.notes = t('Shortened to fit the plan. Keep the effort comfortable.');
    return;
  }
  if (/\d/.test(w.title)) w.title = w.kind === 'tempo' ? t('Tempo run') : /hill|kaln/i.test(w.title) ? t('Hills') : /sprint/i.test(w.title) ? t('Sprints') : t('Intervals');
  // The watch would hold the whole run to the session's pace, warm-up included, so the pace moves into the text.
  const pace = w.paceSPerKm ? ` ${t('Hard part: {pace}/km.', { pace: fmtPace(w.paceSPerKm) })}` : '';
  w.paceSPerKm = undefined;
  w.notes = t('Shortened to fit the plan: {km} km in all. Warm up, do as much of the hard part as fits, and leave room for a cool-down.', { km: num(w.distanceM! / 1000) }) + pace;
}

/** Applies the limits to a written plan. Races are left alone. Returns the plan with what was changed added to adjustments. */
export function enforceLimits(plan: AiPlan, limits: PlanLimits, window: { from: string; to: string }): AiPlan {
  const adjustments = [...plan.adjustments];
  let workouts = plan.workouts.map((w) => ({ ...w }));
  const cutKm = new Map<string, number>();
  // Tempo and interval sessions that lost distance; their text and pace are settled at the end.
  const cutQuality = new Set<(typeof workouts)[number]>();
  let base = limits.longestRecentKm;
  let usualKm = limits.usualWeekKm;
  // Full weeks since the last lighter one, and how much the week before held.
  let building = 0;
  let lastWeekKm = 0;

  for (const weekStart of [...new Set(workouts.map((w) => startOfWeek(w.date)))].sort()) {
    const before = limits.startWeek?.weekStart === weekStart ? limits.startWeek : { km: 0, days: 0 };
    const cut = (km: number) => cutKm.set(weekStart, (cutKm.get(weekStart) ?? 0) + km);

    /** Takes out n sessions: the plan's optional ones first, then the least important kind, then the shortest. Races stay. */
    const drop = (n: number) => {
      const optional = (w: (typeof workouts)[number]) => limits.rules[RULE_FOR[w.kind] ?? 'easy'].priority === 'optional';
      const gone = workouts
        .filter((w) => startOfWeek(w.date) === weekStart && w.kind !== 'race')
        .sort((a, b) => Number(optional(b)) - Number(optional(a)) || DROP_ORDER.indexOf(a.kind) - DROP_ORDER.indexOf(b.kind) || (a.distanceM ?? 0) - (b.distanceM ?? 0))
        .slice(0, Math.max(0, n));
      workouts = workouts.filter((w) => !gone.includes(w));
      cut(gone.reduce((sum, w) => sum + (w.distanceM ?? 0) / 1000, 0));
      return gone.length;
    };
    const planned = () => workouts.filter((w) => startOfWeek(w.date) === weekStart);

    const tooMany = drop(planned().length + before.days - limits.maxDaysPerWeek);
    if (tooMany) adjustments.push(t('Week of {day}: removed runs: {n}. This level allows at most {max} days a week.', { day: dayLabel(weekStart), n: tooMany, max: limits.maxDaysPerWeek }));

    // The most this week may hold. When that is little, fewer runs of a useful length beat many tiny ones.
    const trained = planned().filter((w) => w.kind !== 'race');
    const whole = weekStart >= window.from && addDays(weekStart, 6) <= window.to;
    const grownKm = usualKm > 0 ? weekCeilingKm(limits, usualKm) : Infinity;
    const lighterDue = whole && trained.length === planned().length && Boolean(limits.recoveryEvery) && building >= limits.recoveryEvery! - 1 && lastWeekKm > 0;
    const maxKm = lighterDue ? Math.min(grownKm, lastWeekKm * LIGHTER) : grownKm;
    if (before.km + trained.reduce((s, w) => s + (w.distanceM ?? 0) / 1000, 0) > maxKm) {
      const fits = Math.max(FEWEST_RUNS, Math.floor((maxKm - before.km) / USEFUL_KM));
      const tiny = drop(trained.length - fits);
      if (tiny) adjustments.push(t('Week of {day}: removed runs: {n}, so the others stay long enough.', { day: dayLabel(weekStart), n: tiny }));
    }

    const week = workouts.filter((w) => startOfWeek(w.date) === weekStart);
    const runs = week.filter((w) => w.kind !== 'race' && w.distanceM != null);
    const shorten = (w: (typeof runs)[number], limit: { km: number; why?: string }) => {
      const from = w.distanceM! / 1000;
      const to = halfKm(limit.km);
      if (from <= limit.km || to <= 0) return;
      if (limit.why) adjustments.push(t('Shortened the {day} run from {from} to {to} km: {why}.', { day: dayLabel(w.date), from: Math.round(from * 10) / 10, to, why: limit.why }));
      cut(from - to);
      w.distanceM = Math.round(to * 1000);
      if (w.kind === 'tempo' || w.kind === 'intervals') {
        cutQuality.add(w);
        return;
      }
      // The text was written for the longer run.
      if (/\d/.test(w.title)) w.title = w.kind === 'long' ? t('Long run') : t('Run');
      w.notes = w.kind === 'long' ? t('A calm, even effort. You should be able to talk the whole way.') : t('Shortened to fit the plan. Keep the effort comfortable.');
    };

    const cap = longestAllowed(limits, base);
    for (const w of runs) shorten(w, cap);

    // The share of the week: from three runs on, not in a race week. A week the plan covers only partly
    // is measured against the runner's usual week, because its other days are not in the plan.
    const usual = whole ? 0 : limits.usualWeekKm;
    const check = runs.length === week.length && (runs.length >= 3 || usual > 0);
    for (const w of check ? runs.filter((r) => r.kind === 'long') : []) {
      const others = runs.filter((r) => r !== w).map((r) => r.distanceM! / 1000);
      const share = limits.longRun.sharePct / 100;
      const km = Math.max((others.reduce((s, x) => s + x, 0) * share) / (1 - share), usual * share, ...others);
      shorten(w, { km, why: t('at most {n}% of the week’s distance', { n: limits.longRun.sharePct }) });
    }

    // The whole week: easy and long runs give way first, up to a quarter; after that every run shrinks alike,
    // so the long run does not end up shorter than the quality sessions.
    const total = () => before.km + runs.reduce((s, w) => s + w.distanceM! / 1000, 0);
    const from = total();
    const quality = (w: (typeof runs)[number]) => w.kind === 'tempo' || w.kind === 'intervals';
    const shrink = (group: typeof runs, least: number) => {
      const over = total() - maxKm;
      const longer = group.filter((w) => w.distanceM! / 1000 > SHORTEST_KM);
      const km = longer.reduce((s, w) => s + w.distanceM! / 1000, 0);
      if (over <= 0.05 || !km) return;
      const scale = Math.max(least, 1 - over / km);
      for (const w of longer) shorten(w, { km: Math.max(SHORTEST_KM, (w.distanceM! / 1000) * scale) });
    };
    shrink(runs.filter((w) => !quality(w)), 0.75);
    // Short runs stop at the shortest distance, so the longer ones may need another pass.
    for (let pass = 0; pass < 5; pass++) shrink(runs, 0);
    if (total() < from)
      adjustments.push(
        maxKm < grownKm
          ? t('Week of {day}: made lighter, from {from} to {to} km. Every {n} weeks one is easier.', { day: dayLabel(weekStart), from: Math.round(from), to: Math.round(total() * 10) / 10, n: limits.recoveryEvery! })
          : t('Week of {day}: shortened from {from} to {to} km, so weekly distance grows by at most {n}%.', { day: dayLabel(weekStart), from: Math.round(from), to: Math.round(total() * 10) / 10, n: Math.round((grownKm / usualKm - 1) * 100) }),
      );
    // A week that starts or ends midway says little about the usual week when nothing is known yet.
    if (usualKm > 0 || whole) usualKm = Math.max(usualKm, total());
    if (whole) {
      building = lastWeekKm > 0 && total() <= lastWeekKm * ALREADY_LIGHTER ? 0 : building + 1;
      lastWeekKm = total();
    }
    base = Math.max(base, ...runs.map((w) => w.distanceM! / 1000));
  }

  const paces = limits.paces;
  for (const w of cutQuality) rewriteCut(w, paces);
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
