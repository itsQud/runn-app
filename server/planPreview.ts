// Plan form → sample preview: 4 weeks written for a made-up test runner (level, goal, available days),
// from the plan settings in the form, so an author or admin can see the style before it goes live.
// Same prompt and the same hard rules as a real plan; the result is only shown, never saved.

import { z } from 'zod';
import type { User } from './auth.ts';
import { addDays, eachDay, startOfWeek, todayLocal, weekdayMon0 } from './analytics/dates.ts';
import { AiPlanSchema, normalizePlan, pacesForPrompt, SYSTEM, weekLimitForPrompt } from './aiCoach.ts';
import { planPaces, type PlanLimits } from './planLimits.ts';
import { askClaude } from './claude.ts';
import { cleanStyle, planForPrompt } from './plans.ts';
import { getIntensity } from './trainerSettings.ts';
import { LEVELS, type RunnerLevel } from './runnerLevel.ts';
import { HttpError } from './auth.ts';
import { t } from './i18n.ts';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const GOALS = { none: 0, '5k': 5000, '10k': 10000, half: 21097, marathon: 42195 } as const;
export type PreviewGoal = keyof typeof GOALS;

/** A typical fitness (VDOT) for each level, to give the test runner training paces. */
const LEVEL_VDOT: Record<RunnerLevel, number> = { beginner: 30, recreational: 36, intermediate: 44, advanced: 52 };
const LEVEL_WEEKLY_KM: Record<RunnerLevel, number> = { beginner: 8, recreational: 20, intermediate: 38, advanced: 60 };

export interface TestRunner {
  level: RunnerLevel;
  goal: PreviewGoal;
  weeksToRace: number | null; // with a goal: weeks from the first plan day to race day
  days: number[]; // available weekdays, 0 = Monday
}

export function cleanTestRunner(input: unknown): TestRunner {
  const b = (input ?? {}) as Record<string, unknown>;
  const level = LEVELS.includes(b.level as RunnerLevel) ? (b.level as RunnerLevel) : 'recreational';
  const goal = (Object.keys(GOALS) as PreviewGoal[]).includes(b.goal as PreviewGoal) ? (b.goal as PreviewGoal) : 'none';
  const weeks = Number(b.weeksToRace);
  const days = [...new Set((Array.isArray(b.days) ? b.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  if (days.length < 2) throw new HttpError(400, t('Pick at least 2 available days.'));
  return { level, goal, weeksToRace: goal === 'none' ? null : Number.isFinite(weeks) ? Math.min(30, Math.max(1, Math.round(weeks))) : 8, days };
}

export function previewContext(styleInput: unknown, runner: TestRunner, today = todayLocal()) {
  const style = cleanStyle(styleInput);
  const from = addDays(startOfWeek(today), 7); // next Monday
  const to = addDays(from, 27);
  const raceDate = runner.weeksToRace != null ? addDays(from, runner.weeksToRace * 7 - 1) : undefined;
  const vdot = LEVEL_VDOT[runner.level];
  const level = getIntensity()[runner.level];
  const longestRecentKm = Math.round(LEVEL_WEEKLY_KM[runner.level] * 0.35);
  const limits: PlanLimits = { longRun: style.longRun, levelMaxKm: level.longRunMaxKm, longestRecentKm, usualWeekKm: LEVEL_WEEKLY_KM[runner.level], maxDaysPerWeek: level.maxDaysPerWeek, weeklyIncreasePct: level.weeklyIncreasePct, rules: style.rules, recoveryEvery: style.recoveryEvery, paces: planPaces(style.pace, vdot) };
  const dates = eachDay(from, to);
  const availability = dates.filter((d) => !runner.days.includes(weekdayMon0(d))).map((d) => ({ date: d, status: 'unavailable' as const }));
  const context = {
    note: 'This is a sample preview for a made-up test runner, to show the plan author what the plan looks like.',
    today,
    goal: runner.goal === 'none' ? null : { distanceKm: GOALS[runner.goal] / 1000, raceDate, beyondThisPreview: raceDate && raceDate > to ? true : undefined },
    fitness: {
      vdot,
      trainingPacesPerKm: pacesForPrompt(limits.paces),
    },
    lastSixWeeks: { avgWeeklyKm: LEVEL_WEEKLY_KM[runner.level], longestRunKm: longestRecentKm },
    weeklyDistanceLimit: weekLimitForPrompt(limits),
    runnerLevel: {
      level: runner.level,
      limits: {
        maxDaysPerWeek: level.maxDaysPerWeek,
        longRunMaxKm: level.longRunMaxKm,
        weeklyIncreasePct: level.weeklyIncreasePct,
      },
      guidance: 'The level scales how much: days, volume, reps, long-run length and weekly increase. The style comes from trainingPlan.',
    },
    trainingPlan: planForPrompt(style, runner.goal !== 'none'),
    planDates: dates.map((d) => ({
      date: d,
      weekday: WEEKDAYS[weekdayMon0(d)],
      ...(runner.days.includes(weekdayMon0(d)) ? {} : { runnerMarked: "can't train" }),
      ...(raceDate === d ? { isRaceDay: true } : {}),
    })),
    preferences: { trainingDaysPerWeek: Math.min(runner.days.length, level.maxDaysPerWeek), longRunDay: 'coach decides' },
  };
  return { context, from, to, availability, raceDate, limits };
}

export async function previewPlan(user: User, styleInput: unknown, runner: TestRunner) {
  const { context, from, to, availability, raceDate, limits } = previewContext(styleInput, runner);
  const raw: z.infer<typeof AiPlanSchema> = await askClaude({
    schema: AiPlanSchema,
    system: SYSTEM,
    prompt: `Write the plan for ${from} to ${to}. Here is the data:\n\n${JSON.stringify(context, null, 1)}`,
    maxTokens: 12000,
    tag: 'plan-preview',
    userId: user.id,
  });
  const plan = normalizePlan(raw, { from, to, availability, raceDate: raceDate && raceDate <= to ? raceDate : undefined, limits });
  return { from, to, weeks: plan.weeks, workouts: plan.workouts, message: plan.message };
}
