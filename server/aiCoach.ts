import { LEVELS, levelForPlan, levelInfo } from './runnerLevel.ts';
// Runn trainer: Claude reads a runner's recent training and writes the next weeks
// of their plan. The model only proposes; normalizePlan() enforces the hard
// rules (dates, availability, sane distances) before anything is saved.

import { z } from 'zod';
import { HttpError, type User } from './auth.ts';
import { listActivities } from './activities.ts';
import type { Availability, Workout, WorkoutKind } from './analytics/compliance.ts';
import { addDays, eachDay, todayLocal, weekdayMon0, startOfWeek } from './analytics/dates.ts';
import type { CoachPlan, Quality } from './analytics/simpleCoach.ts';
import { buildInsights, getAvailability, getWorkouts } from './runnerData.ts';
import { readiness, wellnessDays, fmtSleep } from './wellness.ts';
import { getProfile, profileForPlan } from './onboarding.ts';
import { dayLabel, t } from './i18n.ts';
import { AI_MODEL, askClaude } from './claude.ts';
import { enforceLimits, longCeilingKm, planPaces, rebuildWeekKm, restartWeekKm, weekCeilingKm, type PlanLimits, type PlanPaces } from './planLimits.ts';
import { listVerifiedRaceFinishes } from './raceForecastData.ts';
import { getIntensity } from './trainerSettings.ts';
import { balancedStyle, catalogPlanForWriting, PLAN_RULES_FOR_PROMPT, planForPrompt, runnerPlan } from './plans.ts';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// ---------- What the model returns ----------

const PLAN_KINDS = ['easy', 'long', 'tempo', 'intervals', 'recovery', 'race'] as const;

export const AiPlanSchema = z.object({
  assessment: z.string().describe('2-3 sentences: what the recent training data shows about this runner right now.'),
  message: z.string().describe('2-4 sentences to the runner, in second person: what this block is for and the one thing to focus on.'),
  weeks: z.array(
    z.object({
      weekStart: z.string().describe('Monday of the week, YYYY-MM-DD'),
      focus: z.string().describe('Short label, e.g. "Rebuild consistency" or "First tempo work"'),
      targetKm: z.number(),
    }),
  ),
  workouts: z.array(
    z.object({
      date: z.string().describe('YYYY-MM-DD, one of the plan dates'),
      kind: z.enum(PLAN_KINDS),
      title: z.string().describe('Short, specific title that distinguishes this workout’s purpose from other sessions in the same week.'),
      distanceKm: z.number().describe('Always given; estimate it for sessions set by time. Total session distance including warm-up, work, recoveries and cool-down.'),
      paceSPerKm: z.number().nullable().describe('Personalized target pace in seconds per km: steady target for easy/recovery/long runs, main work pace for tempo/intervals, or null when unsupported by current fitness data.'),
      notes: z.string().describe('Actionable instructions: session purpose and effort; for quality work include warm-up, exact main set, recovery and cool-down. Keep to 1–3 concise sentences.'),
    }),
  ),
});
export type AiPlanRaw = z.infer<typeof AiPlanSchema>;

export type CoachEngine = 'simple' | 'ai';
export const QUALITIES: Quality[] = ['mixed', 'intervals', 'sprints', 'hills', 'tempo'];

export interface AiPlanRequest {
  engine: CoachEngine;
  weeks: number; // 1–12
  daysPerWeek: number; // 2–7
  /** All selected alternatives, while daysPerWeek is the conservative default for this plan. */
  daysPerWeekOptions?: number[];
  longRunDay: number | null; // legacy single choice, 0 = Monday … 6 = Sunday
  longRunDays?: number[]; // the multiselect; an empty list means no preference
  quality: Quality;
  notes: string; // AI coach only
  /** The catalog plan (and its approved version) the weeks were written from; absent = the default style. */
  planId?: string | null;
  planVersion?: number | null;
  /** Write the weeks in this catalog plan instead of the runner's current one (null = the balanced default). Used by plan switching. */
  usePlanId?: string | null;
  /** Start of the newest run known when the weeks were written (null = none), to notice runs the plan has not seen. */
  lastRunAt?: string | null;
  /** First plan day (YYYY-MM-DD, after today); default tomorrow. */
  startDate?: string;
  /** What the weeks were fitted to (goal, level, plan, wishes); a short update needs it unchanged. */
  basis?: string;
}

/** A plan from the Runn trainer. adjustments = rules the app enforced on top of the draft. */
export type AiPlan = CoachPlan;

/** Plans written by the old free Simple Runn program are still stored with this model name. */
export const SIMPLE_MODEL = 'runn-simple';

// ---------- Context sent to the model ----------

const fmtPace = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return sec === 60 ? `${m + 1}:00` : `${m}:${String(sec).padStart(2, '0')}`;
};
const round1 = (n: number) => Math.round(n * 10) / 10;

export function planWindow(today: string, weeks: number, raceDate?: string, startDate?: string) {
  const from = startDate && startDate > today ? startDate : addDays(today, 1);
  // End on a Sunday so the last week is whole (long run included).
  const end = addDays(from, weeks * 7 - 1);
  let to = addDays(end, (6 - weekdayMon0(end) + 7) % 7);
  if (raceDate && raceDate >= from && raceDate < to) to = raceDate;
  return { from, to };
}

/** Weeks already in the calendar that a short update leaves as they are. They follow its own window directly. */
export interface KeptWeeks {
  /** Last day the update writes; everything after it is kept. */
  after: string;
  to: string;
  workouts: AiPlan['workouts'];
  weeks: AiPlan['weeks'];
}

/** The last day of a short update: the Sunday after the coming one, so 8 to 14 days from `from`. */
export const shortUpdateEnd = (from: string) => addDays(startOfWeek(from), 13);

/**
 * What every plan is written from, always all three and not a setting anyone can switch off:
 *   plan (the catalog style) + level (how much) + the runs of the last 12 months (where the runner starts).
 * They are separate on purpose: the plan and the level never store anything about the runner's runs,
 * and the history counts the same whether the level was estimated or picked by hand.
 */
export function buildCoachContext(runner: User, req: AiPlanRequest, today = todayLocal(), kept?: KeptWeeks) {
  const insights = buildInsights(runner, today);
  const whole = planWindow(today, req.weeks, insights.goal?.raceDate, req.startDate);
  const from = whole.from;
  const to = kept ? kept.after : whole.to;
  const availability = getAvailability(runner.id, from, to);
  const av = new Map(availability.map((a) => [a.date, a]));
  const vdot = insights.fitness?.vdot;
  const wellness = wellnessDays(runner, today);
  const ready = readiness(wellness, today);

  const plan = req.usePlanId !== undefined ? catalogPlanForWriting(req.usePlanId) : runnerPlan(runner.id);
  // No catalog plan = Runn's own balanced plan, so the trainer always writes from a defined style.
  const style = plan?.style ?? balancedStyle();
  const level = getIntensity()[levelInfo(runner.id).level];
  const thisWeek = startOfWeek(today);
  const ranThisWeek = listActivities(runner.id, { from: thisWeek, to: today }).filter((a) => a.isRun);
  // The six-week average, or the last three full weeks when the runner has been building up.
  const lastWeeks = insights.weeks.filter((w) => w.weekStart < thisWeek).slice(-3);
  const lastWeeksKm = lastWeeks.reduce((s, w) => s + w.actualDistanceM / 1000, 0) / (lastWeeks.length || 1);
  // What the runner handled in the last 12 months. Not used around an injury: then the slow way back is the right one.
  const history = insights.history;
  const injury = getProfile(runner.id)?.answers.injury;
  const proven = injury === 'now' || injury === 'past' ? null : { weekKm: history.provenWeekKm, longKm: history.provenLongKm };
  // Building back toward known distances, the better of the last two full weeks is the starting point, not the average with the break in it.
  const backKm = Math.min(Math.max(0, ...lastWeeks.slice(-2).map((w) => w.actualDistanceM / 1000)), rebuildWeekKm({ proven }));
  const thisWeekKm = ranThisWeek.reduce((s, a) => s + (a.distanceM ?? 0) / 1000, 0);
  // Averages lag behind a runner who is just back: their latest runs and what they handled before set the start.
  const longestLatelyKm = Math.max(0, ...listActivities(runner.id, { from: addDays(today, -13), to: today }).filter((a) => a.isRun).map((a) => (a.distanceM ?? 0) / 1000));
  const restartKm = restartWeekKm({ proven }, longestLatelyKm);
  // Long runs the runner already does may go past their level's longest, up to the next level's.
  const nextLevel = getIntensity()[LEVELS[Math.min(LEVELS.length - 1, LEVELS.indexOf(levelInfo(runner.id).level) + 1)]];
  const longRunMaxKm = Math.max(level.longRunMaxKm, Math.min(Math.round(proven?.longKm ?? 0), nextLevel.longRunMaxKm));
  const limits: PlanLimits = {
    proven,
    recoveryEvery: style.recoveryEvery,
    longRun: style.longRun,
    levelMaxKm: longRunMaxKm,
    maxDaysPerWeek: level.maxDaysPerWeek,
    weeklyIncreasePct: level.weeklyIncreasePct,
    rules: style.rules,
    startWeek: { weekStart: thisWeek, km: thisWeekKm, days: new Set(ranThisWeek.map((a) => a.date)).size },
    longestRecentKm: insights.longestRunKm,
    // This week counts as a past week only for a plan that starts after it; otherwise it is part of the first week.
    usualWeekKm: Math.max(insights.avgWeeklyKm, lastWeeksKm, backKm, restartKm, startOfWeek(from) > thisWeek ? thisWeekKm : 0),
    paces: planPaces(style.pace, vdot, insights.goal),
  };

  const recentRuns = listActivities(runner.id, { from: addDays(today, -42), to: today })
    .filter((a) => a.isRun)
    .slice(0, 40)
    .map((a) => ({
      date: a.date,
      name: a.name,
      km: a.distanceM ? round1(a.distanceM / 1000) : null,
      minutes: a.durationS ? Math.round(a.durationS / 60) : null,
      pace: a.paceSPerKm ? fmtPace(a.paceSPerKm) : null,
      avgHr: a.avgHr ?? null,
    }));

  return {
    window: { from, to },
    context: {
      today: `${today} (${WEEKDAYS[weekdayMon0(today)]})`,
      runner: { maxHr: insights.maxHr, prefersUnits: runner.units },
      goal: insights.goal
        ? {
            race: insights.goal.raceName,
            date: insights.goal.raceDate,
            distanceKm: round1(insights.goal.distanceM / 1000),
            targetTime: fmtDuration(insights.goal.targetTimeS),
            targetPace: fmtPace(insights.goal.targetTimeS / (insights.goal.distanceM / 1000)),
            appPrediction: insights.prediction && {
              outlook: insights.prediction.outlook,
              chanceOfTarget: insights.prediction.probability != null ? `${Math.round(insights.prediction.probability * 100)}%` : null,
              predictedTime: insights.prediction.predictedTimeS ? fmtDuration(insights.prediction.predictedTimeS) : null,
              reasons: insights.prediction.factors.map((f) => f.text),
            },
          }
        : null,
      fitness: vdot
        ? {
            vdot: round1(vdot),
            estimatedFrom: insights.fitness!.method === 'race' ? 'a recent race result, lowered for the time since' : insights.fitness!.method === 'best_run' ? 'their strongest run of the last 12 months, lowered for the time since' : insights.fitness!.method === 'heart_rate' ? 'heart rate vs pace on recent runs' : 'recent run paces',
            trainingPacesPerKm: pacesForPrompt(limits.paces),
          }
        : { vdot: null, note: 'Not enough recent runs with distance and time to estimate fitness. Keep efforts conversational.' },
      lastSixWeeks: {
        avgWeeklyKm: round1(insights.avgWeeklyKm),
        longestRunKm: round1(insights.longestRunKm),
        planAdherence: insights.adherence6w.rate != null ? `${Math.round(insights.adherence6w.rate * 100)}%` : 'no plan to compare',
        sessions: {
          completed: insights.adherence6w.completed,
          partial: insights.adherence6w.partial,
          missed: insights.adherence6w.missed,
          excused: insights.adherence6w.excused,
          extraUnplanned: insights.adherence6w.unplanned,
        },
      },
      lastTwelveMonths: {
        weeks: history.weeks.map((w) => `${w.weekStart}: ${Math.round(w.km)} km, longest ${Math.round(w.longestKm)}`),
        usualBigWeekKm: Math.round(history.provenWeekKm),
        longRunDoneBeforeKm: Math.round(history.provenLongKm),
        typicalRunKm: round1(history.typicalRunKm),
        raceResults: listVerifiedRaceFinishes(runner.id)
          .filter((r) => r.date <= today && r.date > addDays(today, -365))
          .map((r) => ({ date: r.date, distanceKm: round1(r.distanceM / 1000), time: fmtDuration(r.seconds) })),
      },
      weeklyDistanceLimit: weekLimitForPrompt(limits),
      longRunLimit: longLimitForPrompt(limits),
      weeklyHistory: insights.weeks.map((w) => ({
        weekStart: w.weekStart,
        plannedKm: round1(w.plannedDistanceM / 1000),
        actualKm: round1(w.actualDistanceM / 1000),
        missed: w.adherence.missed,
      })),
      recentRuns,
      runnerLevel: levelForPlan(runner.id, { withPlan: Boolean(plan) }),
      trainingPlan: planForPrompt(style, Boolean(insights.goal)),
      runnerProfile: profileForPlan(runner.id),
      recoveryFromWatch: ready
        ? {
            thisMorning: {
              level: ready.level,
              whatIsOff: ready.reasons,
              sleep: ready.sleepS ? fmtSleep(ready.sleepS) : null,
              sleepScore: ready.sleepScore,
              restingHr: ready.restingHr,
              usualRestingHr: ready.restingHrNormal,
              hrvMs: ready.hrvMs,
              usualHrvRangeMs: ready.hrvNormal,
              bodyBattery: ready.bodyBattery,
            },
            lastTwoWeeks: wellness.slice(-14).map((d) => ({ date: d.date, sleepH: d.sleepS ? round1(d.sleepS / 3600) : null, restingHr: d.restingHr, hrvMs: d.hrvMs, bodyBattery: d.bodyBattery })),
            guidance: 'If thisMorning.level is poor or fair, make the first plan day easy or rest. A run of short nights or rising resting heart rate means hold volume steady.',
          }
        : null,
      ...(kept
        ? {
            weeksThatStay: {
              note: 'Already planned after planDates and kept as they are. Write only planDates, so that they lead into these weeks without a jump in distance. Do not list these weeks or their sessions in the answer.',
              weeks: [...new Set(kept.workouts.map((w) => startOfWeek(w.date)))].map((weekStart) => {
                const week = kept.workouts.filter((w) => startOfWeek(w.date) === weekStart);
                const km = week.map((w) => (w.distanceM ?? 0) / 1000);
                return `${weekStart}: ${week.length} runs, ${Math.round(km.reduce((s, x) => s + x, 0))} km, longest ${round1(Math.max(...km))}`;
              }),
            },
          }
        : {}),
      planDates: eachDay(from, to).map((d) => {
        const a = av.get(d);
        return {
          date: d,
          weekday: WEEKDAYS[weekdayMon0(d)],
          ...(a ? { runnerMarked: a.status === 'unavailable' ? "can't train" : 'low intensity only', note: a.note ?? undefined } : {}),
          ...(insights.goal?.raceDate === d ? { isRaceDay: true } : {}),
        };
      }),
      preferences: {
        trainingDaysPerWeek: Math.min(req.daysPerWeek, level.maxDaysPerWeek),
        acceptableTrainingDaysPerWeek: [...new Set((req.daysPerWeekOptions ?? [req.daysPerWeek]).map((n) => Math.min(n, level.maxDaysPerWeek)))],
        longRunDay: req.longRunDay != null ? WEEKDAYS[req.longRunDay] : 'coach decides within the acceptable weekdays',
        acceptableLongRunWeekdays: (req.longRunDays ?? (req.longRunDay == null ? [] : [req.longRunDay])).map(day=>WEEKDAYS[day]),
        favouriteSpeedWork: plan ? 'follow the training plan' : req.quality === 'mixed' ? 'no preference' : req.quality,
        runnerNote: req.notes || null,
      },
    },
    availability,
    raceDate: insights.goal?.raceDate,
    plan,
    limits,
  };
}

function fmtDuration(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.round(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

/** The runner's paces the way the prompt shows them. */
export const pacesForPrompt = (p: PlanPaces | null) =>
  p && {
    recovery: fmtPace(p.recovery),
    easy: fmtPace(p.easy),
    long: fmtPace(p.long),
    marathon: fmtPace(p.marathon),
    threshold: fmtPace(p.threshold),
    interval: fmtPace(p.interval),
    basedOn: p.source === 'goal' ? "the runner's goal time" : "the runner's current form",
  };

/** The week-to-week growth limit in kilometres, checked again by enforceLimits. */
export const weekLimitForPrompt = (l: PlanLimits) =>
  l.usualWeekKm > 0
    ? {
        usualWeekKm: round1(l.usualWeekKm),
        firstWeekMaxKm: round1(weekCeilingKm(l, l.usualWeekKm)),
        rule:
          (rebuildWeekKm(l) > l.usualWeekKm
            ? `Hard limit. The runner is building back toward distances they already handled: up to ${Math.round(rebuildWeekKm(l))} km a week each later week may be at most 20% above the biggest week so far, after that at most ${l.weeklyIncreasePct}%. This replaces the 10% rule and the level's weekly increase. Use this room when the goal needs it and recovery allows it.`
            : `Hard limit. Each later week may be at most ${l.weeklyIncreasePct}% above the biggest week so far.`) + ' Runs already done in the first calendar week count toward it.',
        lighterWeek: l.recoveryEvery ? `Every ${l.recoveryEvery} full weeks one must be lighter: at most 80% of the week before.` : undefined,
      }
    : undefined;

/** The long run's step-by-step growth, checked again by enforceLimits. */
export const longLimitForPrompt = (l: PlanLimits) =>
  l.longestRecentKm > 0
    ? {
        longestRecentKm: round1(l.longestRecentKm),
        firstLongRunMaxKm: Math.floor(Math.min(longCeilingKm(l, l.longestRecentKm), l.levelMaxKm, l.longRun.maxKm) * 2) / 2,
        neverOverKm: Math.min(l.levelMaxKm, l.longRun.maxKm),
        rule:
          (l.proven?.longKm ?? 0) > l.longestRecentKm + 1
            ? `The runner has already done long runs of ${Math.round(l.proven!.longKm)} km, so long runs may come back by up to 3 km (at most 25%) at a time. This replaces the step in trainingPlan.longRun and the level's longest run; the share of the week still holds.`
            : 'Long runs grow as trainingPlan.longRun says.',
      }
    : undefined;

export const SYSTEM = `You are an experienced endurance running coach writing the next block of a runner's training plan inside a training app. You receive the runner's recent training data as JSON and reply with the plan in the required format.

How you coach:
- Start from what the runner actually ran recently, not from what was planned. Weekly distance grows from there within weeklyDistanceLimit (without one: by about 10% at most); after a gap or low adherence, rebuild first. lastTwelveMonths shows what they can handle once they are back.
- A run longer than planned shows what the runner can do. Build on it; never plan as if it had not happened. Do not call a session the first one after a break when recentRuns has a run from the last two weeks.
- Keep runs worthwhile for this runner: lastTwelveMonths.typicalRunKm is an ordinary run for them. When weeklyDistanceLimit leaves little room, plan fewer runs rather than several far shorter than that, unless an injury or poor recovery calls for it.
- Most running is easy (roughly 80%). At most two quality sessions (tempo or intervals) per week, never on consecutive days, and never the day before the long run.
- One long run per week, normally no more than about 30-35% of the week's distance, built up gradually.
- Use the training paces given in the data (they come from the runner's current fitness). If there is no fitness estimate, describe effort instead and set paceSPerKm to null.
- With a goal race: work toward it in a sensible order and taper in the final 1-3 weeks before race day (longer taper for longer races). Put the race itself on its date with kind "race". If the target looks out of reach, train for current fitness and say so honestly in the message.
- Respect the runner: dates marked "can't train" get no workout. Dates marked "low intensity only" get at most a short easy or recovery run, or nothing. Use trainingDaysPerWeek as the planned volume target; the acceptable counts are alternatives, not extra sessions. For long runs use an acceptable weekday when specified; skip the long run rather than put it on a disallowed weekday. A fixed race day is not a long run.
- If plan adherence was low, make the plan simpler and a bit lighter rather than harder.
- Give every session a clear role and a useful, specific title. Easy is normal aerobic work at a conversational effort; recovery is deliberately very gentle and usually shorter, used after or around more demanding work. Do not use these labels interchangeably.
- Do not give a week several interchangeable sessions titled only “Easy run”. When an easy-only week is justified, give each session a genuinely distinct dose or purpose and explain why the week stays easy in the block message. Do not invent variety or mislabel an ordinary easy run as recovery or long just to make the plan look varied.
- In a normal full week with at least three scheduled run days, include one true long run when recent training and the runner’s goal support it. The long run must be the week’s longest aerobic session and must fit the runner’s actual history. Do not force a long run or quality work during first-week calibration, return after a break, injury/symptom hold, adverse recovery or a deliberately lighter week.
- With three or four running days, normally schedule no more than one quality session. Consider a second only when at least five running days and recent training evidence support it. Never put quality sessions on consecutive days or the day before the long run.
- Make each week’s focus match its actual sessions and the block goal. Progression must follow recent completed training and the current phase; do not change workouts just to create visual variety.
- Make every note actionable. For easy/recovery/long sessions, explain the purpose and how the effort should feel. For tempo/intervals, specify warm-up, exact work, recovery and cool-down. For race day, explain the opening effort and target only when supported by current training. The distance is the complete session including all segments.
- Use current personalized training paces only when the data supports them. Never invent a pace. If no reliable fitness estimate exists, use a clear effort cue and set paceSPerKm to null.

${PLAN_RULES_FOR_PROMPT}

Output rules:
- Only list training days in "workouts". Days you leave out are rest days. Use only dates from planDates.
- One entry in "weeks" per Monday-to-Sunday week that the plan touches.
- distanceKm is the whole session including warm-up and cool-down.
- Plain, friendly words. No hype.`;

export const newestRunAt = (runnerId: string) => listActivities(runnerId, { from: addDays(todayLocal(), -60) }).filter((a) => a.isRun).reduce<string | null>((max, a) => (!max || a.start > max ? a.start : max), null);

/** With `kept` only the days up to `kept.after` are written; the kept weeks are put behind them and checked together. */
export async function requestAiPlan(runner: User, req: AiPlanRequest, kept?: KeptWeeks): Promise<{ plan: AiPlan; from: string; to: string; model: string }> {
  const { context, window, availability, raceDate, plan: catalogPlan, limits } = buildCoachContext(runner, req, todayLocal(), kept);
  req.planId = catalogPlan?.id ?? null;
  req.planVersion = catalogPlan?.version ?? null;
  req.lastRunAt = newestRunAt(runner.id);
  const raw = await askClaude({
    schema: AiPlanSchema,
    system: SYSTEM,
    prompt: `Write my plan for ${window.from} to ${window.to}. Here is my training data:\n\n${JSON.stringify(context, null, 1)}`,
    maxTokens: 20000,
    tag: 'plan',
    userId: runner.id,
  });
  const rules = { from: window.from, to: window.to, availability, raceDate, allowedLongRunDays:req.longRunDays ?? (req.longRunDay==null?[]:[req.longRunDay]), limits };
  if (kept) return { plan: joinKept(normalizePlan(raw, { ...rules, limits: undefined }), kept, getAvailability(runner.id, addDays(kept.after, 1), kept.to), limits, window.from), from: window.from, to: kept.to, model: AI_MODEL };
  const plan = normalizePlan(raw, rules);
  return { plan, from: window.from, to: window.to, model: AI_MODEL };
}

// ---------- Hard rules on top of the model's draft ----------

/**
 * The new days and the kept weeks as one plan. Days marked off since the kept weeks were written are
 * respected, and the limits run over everything, so the kept weeks can't jump away from the new ones.
 */
export function joinKept(written: AiPlan, kept: KeptWeeks, availability: Availability[], limits: PlanLimits, from: string): AiPlan {
  const flagged = new Set(availability.map((a) => a.date));
  const free = kept.workouts.filter((w) => !flagged.has(w.date));
  const marked = kept.workouts.filter((w) => flagged.has(w.date));
  const adjustments = [...written.adjustments];
  const eased = marked.flatMap((w): AiPlan['workouts'] => {
    const one = applyAvailability(w, availability.find((a) => a.date === w.date)!, adjustments);
    return one ? [one] : [];
  });
  const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
  const joined: AiPlan = {
    ...written,
    weeks: [...written.weeks.filter((w) => w.weekStart <= kept.after), ...kept.weeks.filter((w) => w.weekStart > kept.after)],
    workouts: [...written.workouts, ...free, ...eased].sort(byDate),
    adjustments,
  };
  return enforceLimits(joined, limits, { from, to: kept.to });
}

/** A day marked "can't train" loses its session (null); one marked low becomes a short recovery run. */
function applyAvailability(w: AiPlan['workouts'][number], flag: Availability, adjustments: string[]): AiPlan['workouts'][number] | null {
  if (flag.status === 'unavailable') {
    adjustments.push(t("Removed the {day} session: you marked that day as can't train.", { day: dayLabel(w.date) }));
    return null;
  }
  if (w.kind === 'easy' || w.kind === 'recovery') return w;
  adjustments.push(t('Made {day} an easy recovery run: you asked for low intensity that day.', { day: dayLabel(w.date) }));
  return {
    date: w.date,
    kind: 'recovery',
    title: t('Recovery run'),
    distanceM: Math.min(w.distanceM ?? 5000, 6000),
    notes: t('Keep it very easy and short, or skip it if you still feel off.'),
  };
}

export function normalizePlan(
  raw: AiPlanRaw,
  opts: { from: string; to: string; availability: Availability[]; raceDate?: string; allowedLongRunDays?: number[]; limits?: PlanLimits },
): AiPlan {
  const av = new Map(opts.availability.map((a) => [a.date, a]));
  const adjustments: string[] = [];
  const seen = new Set<string>();
  const longWeeks = new Set<string>();
  const workouts: Omit<Workout, 'id'>[] = [];
  const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);

  for (const w of [...raw.workouts].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w.date) || w.date < opts.from || w.date > opts.to || seen.has(w.date)) continue;
    const flag = av.get(w.date);
    if (flag?.status === 'unavailable') {
      adjustments.push(t("Removed the {day} session: you marked that day as can't train.", { day: dayLabel(w.date) }));
      continue;
    }
    let kind: WorkoutKind = w.kind;
    let distanceKm = w.distanceKm != null && w.distanceKm > 0 ? Math.min(w.distanceKm, 45) : null;
    let pace = w.paceSPerKm != null && w.paceSPerKm >= 150 && w.paceSPerKm <= 900 ? Math.round(w.paceSPerKm) : null;
    let title = clean(w.title, 80) || t('Run');
    let notes = clean(w.notes, 1000);

    if (kind === 'race' && w.date !== opts.raceDate) kind = 'tempo';
    if(kind==='long'&&opts.allowedLongRunDays?.length&&!opts.allowedLongRunDays.includes(weekdayMon0(w.date))){
      adjustments.push(t('Removed the {day} long run: that weekday was not selected.', {day:dayLabel(w.date)}));
      continue;
    }
    if (flag?.status === 'low' && kind !== 'easy' && kind !== 'recovery') {
      adjustments.push(t('Made {day} an easy recovery run: you asked for low intensity that day.', { day: dayLabel(w.date) }));
      kind = 'recovery';
      title = t('Recovery run');
      distanceKm = Math.min(distanceKm ?? 5, 6);
      pace = null;
      notes = t('Keep it very easy and short, or skip it if you still feel off.');
    }
    if (kind === 'long' && opts.allowedLongRunDays?.length) {
      const week = startOfWeek(w.date);
      if (longWeeks.has(week)) {
        adjustments.push(t('Removed the extra {day} long run: selected weekdays are alternatives.', { day: dayLabel(w.date) }));
        continue;
      }
      longWeeks.add(week);
    }
    seen.add(w.date);
    workouts.push({
      date: w.date,
      kind,
      title,
      distanceM: distanceKm != null ? Math.round(distanceKm * 1000) : undefined,
      paceSPerKm: pace ?? undefined,
      notes: notes || undefined,
    });
  }
  if (!workouts.length) throw new HttpError(502, t('The plan came back empty. Try again.'));

  const plan: AiPlan = {
    assessment: clean(raw.assessment, 800),
    message: clean(raw.message, 1000),
    weeks: raw.weeks
      .filter((w) => /^\d{4}-\d{2}-\d{2}$/.test(w.weekStart))
      .slice(0, 14)
      .map((w) => ({ weekStart: w.weekStart, focus: clean(w.focus, 80), targetKm: Math.max(0, round1(w.targetKm)) })),
    workouts,
    adjustments,
  };
  return opts.limits ? enforceLimits(plan, opts.limits, opts) : plan;
}

/** The plan that is in the calendar right now for these dates, for the preview's "replaces" note. */
export function existingPlanCount(runnerId: string, from: string, to: string) {
  return getWorkouts(runnerId, from, to).filter((w) => w.kind !== 'rest').length;
}
