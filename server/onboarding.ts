import { maxHrSources, validProfileMaxHr, type MaxHrSettings } from './adaptiveCoach/maxHeartRate.ts';
import { readRunningBackground, type RunningBackground } from '../src/lib/runningBackground.ts';
import { adaptiveCoachAllowed } from './adaptiveCoach/access.ts';
// New-runner wizard: a handful of multiple-choice answers become the runner's profile (level, goal,
// days, long-run day, time per weekday session, injuries, favourite speed work), and from it the
// request for the first Runn trainer plan. The answers are kept on users.profile.

import { chooseScheduleCount, legacyLongRunDays, ONBOARDING_COUNTS, ONBOARDING_SESSION_TIERS, scheduleNumbers, WEEKDAYS_MON0,
  type OnboardingCount, type OnboardingSessionTier, type Weekday } from '../src/lib/schedulePreferences.ts';
import type { User } from './auth.ts';
import { get, run } from './db.ts';
import { addDays, daysBetween, todayLocal } from './analytics/dates.ts';
import { timeForVdot, vdotFromRace } from './analytics/fitness.ts';
import { buildInsights } from './runnerData.ts';
import { setLevel, type RunnerLevel } from './runnerLevel.ts';
import { getIntensity } from './trainerSettings.ts';
import type { AiPlanRequest } from './aiCoach.ts';
import type { Quality } from './analytics/simpleCoach.ts';

export interface RaceAnswer {
  name: string;
  date: string; // YYYY-MM-DD
  distanceM: number;
  surface: 'road' | 'trail';
  targetTimeS: number | null; // null = just finish
}

export interface OnboardingAnswers extends MaxHrSettings {
  coaching?: 'runn' | 'trainer' | 'both' | 'later';
  hasRace?: boolean;
  runningBackground?: RunningBackground;
  race?: RaceAnswer;
  aim?: 'start' | 'regular' | 'faster' | 'endurance';
  fiveK?: 'gt35' | '28_35' | '22_28' | 'lt22';
  weeklyKm?: 'none' | '0_25' | '25_45' | '45p';
  longest?: 'lt5' | '5_10' | '10_18' | '18p';
  days?: OnboardingCount;
  daysOptions?: OnboardingCount[];
  longRunDay?: 'sat' | 'sun' | 'weekday';
  runWeekdays?: Weekday[];
  longRunWeekdays?: Weekday[];
  weekdayTime?: OnboardingSessionTier;
  injury?: 'no' | 'past' | 'now';
  speedWork?: Quality;
  watch?: 'garmin' | 'strava' | 'none';
}

export interface Profile {
  answers: OnboardingAnswers;
  confirmedMaxHr?: MaxHrSettings & {knownAt:string};
  confirmedRunningBackground?: { answer: RunningBackground; knownAt: string };
  confirmedAdaptiveSchedule?: { knownAt: string; runWeekdays: Weekday[]; longRunDays: Weekday[]; sessionsPerWeekOptions: OnboardingCount[]; minutes?: number };
  completedAt: string | null;
  dismissedAt: string | null;
}

const LEVEL_ORDER: RunnerLevel[] = ['beginner', 'recreational', 'intermediate', 'advanced'];

// Rows: weekly km; columns: longest run in the last month (see the plan's level table).
const LEVEL_TABLE: Record<NonNullable<OnboardingAnswers['weeklyKm']>, Record<NonNullable<OnboardingAnswers['longest']>, RunnerLevel>> = {
  none: { lt5: 'beginner', '5_10': 'beginner', '10_18': 'beginner', '18p': 'beginner' },
  '0_25': { lt5: 'beginner', '5_10': 'recreational', '10_18': 'recreational', '18p': 'intermediate' },
  '25_45': { lt5: 'recreational', '5_10': 'recreational', '10_18': 'intermediate', '18p': 'intermediate' },
  '45p': { lt5: 'recreational', '5_10': 'intermediate', '10_18': 'intermediate', '18p': 'advanced' },
};

export function levelFromAnswers(a: OnboardingAnswers): RunnerLevel {
  if (a.aim === 'start') return 'beginner';
  return LEVEL_TABLE[a.weeklyKm ?? 'none'][a.weeklyKm === 'none' ? 'lt5' : (a.longest ?? 'lt5')];
}

/** Midpoint 5 km time for the answer, in seconds. */
const FIVE_K_S: Record<NonNullable<OnboardingAnswers['fiveK']>, number> = { gt35: 38 * 60, '28_35': 31.5 * 60, '22_28': 25 * 60, lt22: 20 * 60 };
const LEVEL_FIVE_K_S: Record<RunnerLevel, number> = { beginner: 35 * 60, recreational: 29 * 60, intermediate: 24 * 60, advanced: 20 * 60 };

/** A sensible "just finish" time: current fitness (or the 5 km answer) projected to the race, a bit slower. */
export function finishTimeEstimate(distanceM: number, surface: 'road' | 'trail', vdot: number | null, fiveKS: number): number {
  const v = vdot ?? vdotFromRace(5000, fiveKS);
  return Math.round(timeForVdot(distanceM, v) * (surface === 'trail' ? 1.2 : 1.05));
}

/** What the Runn trainer gets for the first plan. */
export function planRequestFromAnswers(a: OnboardingAnswers, level: RunnerLevel, today = todayLocal()): AiPlanRequest {
  const limits = getIntensity()[level];
  const weeksToRace = a.race ? Math.ceil(daysBetween(today, a.race.date) / 7) : 0;
  const weeks = a.race ? Math.min(12, Math.max(1, weeksToRace)) : a.aim === 'faster' || a.aim === 'endurance' ? 6 : 4;
  const autoChoices=scheduleNumbers(a.daysOptions,ONBOARDING_COUNTS);
  const supportedDays=Math.min(limits.maxDaysPerWeek,a.aim==='start'?3:7);
  const days = autoChoices?.length ? chooseScheduleCount(autoChoices,3,supportedDays)
    : Math.min(a.aim === 'start' ? 3 : (a.days ?? 3), limits.maxDaysPerWeek);
  const longRunDays=scheduleNumbers(a.longRunWeekdays,WEEKDAYS_MON0)??legacyLongRunDays(a.longRunDay);
  const careful = level === 'beginner' || a.injury === 'past' || a.injury === 'now';
  return {
    engine: 'ai',
    weeks,
    daysPerWeek: Math.max(2, days),
    ...(autoChoices?.length ? { daysPerWeekOptions:autoChoices } : {}),
    longRunDay: longRunDays.length===1 ? longRunDays[0] : null,
    ...(longRunDays.length ? { longRunDays } : {}),
    quality: careful ? 'mixed' : (a.speedWork ?? 'mixed'),
    notes: '',
  };
}

/** The profile in words for the plan writer (added to every Runn trainer plan request). */
export function profileForPlan(userId: string) {
  const p = getProfile(userId);
  if (!p?.completedAt) return null;
  const a = p.answers;
  return {
    mainAim: a.race
      ? `Race: ${a.race.name}, ${a.race.surface === 'trail' ? 'trail' : 'road'}${a.race.targetTimeS ? '' : ', wants to finish comfortably (no time goal)'}`
      : { start: 'Start running from zero (run-walk is fine)', regular: 'Run regularly and stay healthy', faster: 'Get faster over 5–10 km', endurance: 'Build endurance and longer runs' }[a.aim ?? 'regular'],
    weekdaySessionMaxMinutes: a.weekdayTime ? Number(a.weekdayTime) : null,
    injury:
      a.injury === 'now'
        ? 'Something hurts right now: only easy running for the first 2 weeks, no speed work, suggest seeing a doctor.'
        : a.injury === 'past'
          ? 'Recently injured, now fine: no intervals in the first 2 weeks, weekly increase at most 5%.'
          : 'No current injury.',
    trailRace: a.race?.surface === 'trail' ? 'Trail race: use time instead of pace for long runs, include hill work, practise on uneven ground.' : undefined,
  };
}

// ---------- Storage ----------

export function getProfile(userId: string): Profile | null {
  const row = get<{ profile: string | null }>('SELECT profile FROM users WHERE id = ?', userId);
  return row?.profile ? (JSON.parse(row.profile) as Profile) : null;
}

function saveProfile(userId: string, p: Profile) {
  run('UPDATE users SET profile = ? WHERE id = ?', JSON.stringify(p), userId);
}

/** Saves answers so far (the runner may close the wizard and come back). */
export function saveAnswers(userId: string, answers: OnboardingAnswers, dismissed = false): Profile {
  const p = getProfile(userId) ?? { answers: {}, completedAt: null, dismissedAt: null };
  const update={...answers};
  if(update.days!==undefined&&update.daysOptions===undefined)update.daysOptions=[update.days];
  if(update.longRunDay!==undefined&&update.longRunWeekdays===undefined)update.longRunWeekdays=legacyLongRunDays(update.longRunDay);
  const next: Profile = { ...p, answers: { ...p.answers, ...update }, dismissedAt: dismissed ? new Date().toISOString() : p.dismissedAt };
  saveProfile(userId, next);
  return next;
}

/** Numbers from Garmin/Strava to suggest answers (null when there are fewer than 4 weeks of runs). */
export function suggestions(user: User, today = todayLocal()) {
  if (adaptiveCoachAllowed(user)) return null; // No reading provider history for adaptive onboarding.
  const ins = buildInsights(user, today);
  const enough = ins.weeks.filter((w) => w.actualDistanceM > 0).length >= 4;
  if (!enough) return null;
  const wk = ins.avgWeeklyKm;
  const lr = ins.longestRunKm;
  return {
    weeklyKm: Math.round(wk),
    longestKm: Math.round(lr),
    fiveKMinutes: ins.fitness?.vdot ? Math.round(timeForVdot(5000, ins.fitness.vdot) / 60) : null,
    answers: {
      weeklyKm: wk < 1 ? 'none' : wk < 25 ? '0_25' : wk < 45 ? '25_45' : '45p',
      longest: lr < 5 ? 'lt5' : lr < 10 ? '5_10' : lr < 18 ? '10_18' : '18p',
    } as Pick<OnboardingAnswers, 'weeklyKm' | 'longest'>,
  };
}

/**
 * Finishes the wizard: sets the level, saves the race as the goal, marks the profile complete.
 * Returns the request for the first plan, or null when a personal trainer writes the plan.
 */
export function finishOnboarding(user: User, answers: OnboardingAnswers, today = todayLocal()) {
  const adaptive = adaptiveCoachAllowed(user);
  const p = saveAnswers(user.id, answers);
  const a = p.answers;
  const level = levelFromAnswers(a);
  setLevel(user.id, level);

  if (a.race && a.race.date > today) {
    const vdot = adaptive || a.race.targetTimeS ? null : buildInsights(user, today).fitness?.vdot ?? null;
    const target = a.race.targetTimeS ?? finishTimeEstimate(a.race.distanceM, a.race.surface, vdot, a.fiveK ? FIVE_K_S[a.fiveK] : LEVEL_FIVE_K_S[level]);
    run(
      `INSERT INTO goals (runner_id, race_name, race_date, distance_m, target_time_s, surface, finish_only, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(runner_id) DO UPDATE SET race_name = excluded.race_name, race_date = excluded.race_date, distance_m = excluded.distance_m,
         target_time_s = excluded.target_time_s, surface = excluded.surface, finish_only = excluded.finish_only, updated_at = excluded.updated_at`,
      user.id,
      a.race.name.slice(0, 100),
      a.race.date,
      a.race.distanceM,
      target,
      a.race.surface,
      a.race.targetTimeS ? 0 : 1,
      new Date().toISOString(),
    );
  }
  const completedAt=new Date().toISOString();
  const submitted=answers.runningBackground;
  saveProfile(user.id,{...p,completedAt,
    ...(answers.maxHr!==undefined?{confirmedMaxHr:{maxHr:answers.maxHr,maxHrSource:answers.maxHr==null?undefined:answers.maxHrSource,knownAt:completedAt}}:{}),
    ...(adaptive&&(a.coaching==='runn'||a.coaching==='both')&&a.runWeekdays?.length?{confirmedAdaptiveSchedule:{knownAt:completedAt,runWeekdays:a.runWeekdays,
      longRunDays:(a.longRunWeekdays??legacyLongRunDays(a.longRunDay)).filter(d=>a.runWeekdays!.includes(d)),
      sessionsPerWeekOptions:a.daysOptions??(a.days?[a.days]:[]),...(a.weekdayTime?{minutes:Number(a.weekdayTime)}:{})}}:{}),
    ...(submitted?{confirmedRunningBackground:{answer:submitted,knownAt:completedAt}}:{})});
  // The Runn trainer writes the first plan only when chosen, and not when a personal trainer owns the plan.
  const runnWrites = !adaptive && (a.coaching === 'runn' || a.coaching === 'both') && !user.coach_id;
  const warning =
    a.race && a.race.distanceM >= 42000 && level === 'beginner' && daysBetween(today, a.race.date) < 16 * 7 ? 'marathon_too_soon' : null;
  return { level, request: runnWrites ? planRequestFromAnswers(a, level, today) : null, warning };
}

/** Fewer than 3 days left, or in the past: not a usable race date. */
export const raceDateOk = (date: string, today = todayLocal()) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= addDays(today, 3);

export const LEVELS_FOR_UI = LEVEL_ORDER;

// ---------- Input checking ----------

const oneOf = <T extends string | number>(v: unknown, allowed: readonly T[]): T | undefined => (allowed.includes(v as T) ? (v as T) : undefined);

/** Keeps only valid answers from the request body. */
export function cleanAnswers(body: unknown): OnboardingAnswers {
  const b = (body ?? {}) as Record<string, unknown>;
  const out: OnboardingAnswers = {
    maxHr:b.maxHr===null?null:validProfileMaxHr(b.maxHr)?b.maxHr:undefined,
    maxHrSource:validProfileMaxHr(b.maxHr)?oneOf(b.maxHrSource,maxHrSources):undefined,
    coaching: oneOf(b.coaching, ['runn', 'trainer', 'both', 'later'] as const),
    hasRace: typeof b.hasRace === 'boolean' ? b.hasRace : undefined,
    runningBackground: readRunningBackground(b.runningBackground,todayLocal()),
    aim: oneOf(b.aim, ['start', 'regular', 'faster', 'endurance'] as const),
    fiveK: oneOf(b.fiveK, ['gt35', '28_35', '22_28', 'lt22'] as const),
    weeklyKm: oneOf(b.weeklyKm, ['none', '0_25', '25_45', '45p'] as const),
    longest: oneOf(b.longest, ['lt5', '5_10', '10_18', '18p'] as const),
    days: oneOf(b.days, ONBOARDING_COUNTS),
    daysOptions:scheduleNumbers(b.daysOptions,ONBOARDING_COUNTS),
    longRunDay: oneOf(b.longRunDay, ['sat', 'sun', 'weekday'] as const),
    runWeekdays:scheduleNumbers(b.runWeekdays,WEEKDAYS_MON0),
    longRunWeekdays:scheduleNumbers(b.longRunWeekdays,WEEKDAYS_MON0),
    weekdayTime: oneOf(b.weekdayTime, ONBOARDING_SESSION_TIERS),
    injury: oneOf(b.injury, ['no', 'past', 'now'] as const),
    speedWork: oneOf(b.speedWork, ['mixed', 'intervals', 'tempo', 'hills', 'sprints'] as const),
    watch: oneOf(b.watch, ['garmin', 'strava', 'none'] as const),
  };
  if(out.runWeekdays?.length&&out.longRunWeekdays) out.longRunWeekdays=out.longRunWeekdays.filter(d=>out.runWeekdays!.includes(d));
  const r = b.race as Record<string, unknown> | undefined;
  if (r && typeof r.name === 'string' && typeof r.date === 'string' && raceDateOk(r.date)) {
    const distanceM = Number(r.distanceM);
    const target = r.targetTimeS == null ? null : Number(r.targetTimeS);
    if (distanceM >= 1000 && distanceM <= 250_000) {
      out.race = {
        name: r.name.trim().slice(0, 100) || 'Race',
        date: r.date,
        distanceM,
        surface: r.surface === 'trail' ? 'trail' : 'road',
        targetTimeS: target != null && target >= 180 && target <= 86_400 ? Math.round(target) : null,
      };
    }
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as OnboardingAnswers;
}
