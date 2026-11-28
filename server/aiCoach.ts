// AI coach: Claude reads a runner's recent training and writes the next weeks
// of their plan. The model only proposes; normalizePlan() enforces the hard
// rules (dates, availability, sane distances) before anything is saved.

import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { HttpError, type User } from './auth.ts';
import { getSetting, setSetting, run } from './db.ts';
import { listActivities } from './activities.ts';
import type { Availability, Workout, WorkoutKind } from './analytics/compliance.ts';
import { addDays, eachDay, todayLocal, weekdayMon0 } from './analytics/dates.ts';
import { paceAtFraction, timeForVdot } from './analytics/fitness.ts';
import { simplePlan, type CoachPlan, type Quality } from './analytics/simpleCoach.ts';
import { buildInsights, getAvailability, getWorkouts } from './runnerData.ts';
import { currentLang, dayLabel, t } from './i18n.ts';

export const AI_MODEL = 'claude-opus-5-5';
const KEY_SETTING = 'anthropicApiKey';
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// ---------- API key ----------

export function aiKeyStatus(): { configured: boolean; source: 'app' | 'env' | null } {
  if (getSetting<string>(KEY_SETTING)) return { configured: true, source: 'app' };
  if (process.env.ANTHROPIC_API_KEY) return { configured: true, source: 'env' };
  return { configured: false, source: null };
}

function client(apiKey?: string) {
  const key = apiKey ?? getSetting<string>(KEY_SETTING) ?? process.env.ANTHROPIC_API_KEY;
  if (!key) throw new HttpError(400, t('The AI coach is not set up yet. Add an Anthropic API key first.'));
  return new Anthropic({ apiKey: key, timeout: 5 * 60 * 1000 });
}

export async function saveAiKey(apiKey: string) {
  try {
    await client(apiKey).models.retrieve(AI_MODEL);
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      throw new HttpError(400, t('Anthropic rejected that API key. Check it and try again.'));
    }
    if (err instanceof Anthropic.NotFoundError) throw new HttpError(400, t("That key can't use {model}.", { model: AI_MODEL }));
    if (err instanceof Anthropic.APIConnectionError) throw new HttpError(502, t("Couldn't reach Anthropic. Check your internet connection."));
    throw err;
  }
  setSetting(KEY_SETTING, apiKey);
}

export function removeAiKey() {
  run('DELETE FROM app_settings WHERE key = ?', KEY_SETTING);
}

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
      title: z.string().describe('Short, e.g. "Easy run" or "6 × 800 m"'),
      distanceKm: z.number().nullable(),
      paceSPerKm: z.number().nullable().describe('Target pace in seconds per km for the main part, or null'),
      notes: z.string().describe('How to run it: warm-up, main set, cool-down, effort cues. One or two sentences.'),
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
  longRunDay: number | null; // 0 = Monday … 6 = Sunday
  quality: Quality;
  notes: string; // AI coach only
}

/** A plan from either coach. adjustments = rules the app enforced on top of the draft. */
export interface AiPlan extends CoachPlan {
  costUsd?: number; // AI coach only: what the request cost on the runner's Anthropic account
}

// Rough price per plan, shown before asking (Claude Opus 5.5: $4 / $20 per million input / output tokens).
export const AI_PRICE = { inputPerM: 4, outputPerM: 20, typicalLowUsd: 0.1, typicalHighUsd: 0.3 };

export const SIMPLE_MODEL = 'runn-simple';

/** The free, built-in Simple Runn program: no network, no key. */
export function buildSimplePlan(runner: User, req: AiPlanRequest, today = todayLocal()) {
  const insights = buildInsights(runner, today);
  const { from, to } = planWindow(today, req.weeks, insights.goal?.raceDate);
  const last14Km =
    listActivities(runner.id, { from: addDays(today, -13), to: today })
      .filter((a) => a.isRun)
      .reduce((s, a) => s + (a.distanceM ?? 0), 0) / 1000;
  const plan = simplePlan({
    from,
    to,
    daysPerWeek: req.daysPerWeek,
    longRunDay: req.longRunDay,
    quality: req.quality,
    vdot: insights.fitness?.vdot ?? null,
    vdotMonthAgo: insights.vdotTrend.at(-5)?.vdot ?? null,
    avgWeeklyKm6w: insights.avgWeeklyKm,
    last14Km,
    longestRunKm: insights.longestRunKm,
    adherence: insights.adherence6w.rate,
    goal: insights.goal ? { ...insights.goal, outlook: insights.prediction?.outlook } : undefined,
    availability: getAvailability(runner.id, from, to),
  });
  return { plan: plan as AiPlan, from, to, model: SIMPLE_MODEL };
}

// ---------- Context sent to the model ----------

const fmtPace = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return sec === 60 ? `${m + 1}:00` : `${m}:${String(sec).padStart(2, '0')}`;
};
const round1 = (n: number) => Math.round(n * 10) / 10;

export function planWindow(today: string, weeks: number, raceDate?: string) {
  const from = addDays(today, 1);
  // End on a Sunday so the last week is whole (long run included).
  const end = addDays(from, weeks * 7 - 1);
  let to = addDays(end, (6 - weekdayMon0(end) + 7) % 7);
  if (raceDate && raceDate >= from && raceDate < to) to = raceDate;
  return { from, to };
}

export function buildCoachContext(runner: User, req: AiPlanRequest, today = todayLocal()) {
  const insights = buildInsights(runner, today);
  const { from, to } = planWindow(today, req.weeks, insights.goal?.raceDate);
  const availability = getAvailability(runner.id, from, to);
  const av = new Map(availability.map((a) => [a.date, a]));
  const vdot = insights.fitness?.vdot;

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
            estimatedFrom: insights.fitness!.method === 'heart_rate' ? 'heart rate vs pace on recent runs' : 'recent run paces',
            trainingPacesPerKm: {
              recovery: fmtPace(paceAtFraction(vdot, 0.62)),
              easy: fmtPace(paceAtFraction(vdot, 0.68)),
              long: fmtPace(paceAtFraction(vdot, 0.72)),
              marathon: fmtPace(timeForVdot(42195, vdot) / 42.195),
              threshold: fmtPace(paceAtFraction(vdot, 0.88)),
              interval: fmtPace(paceAtFraction(vdot, 0.975)),
            },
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
      weeklyHistory: insights.weeks.map((w) => ({
        weekStart: w.weekStart,
        plannedKm: round1(w.plannedDistanceM / 1000),
        actualKm: round1(w.actualDistanceM / 1000),
        missed: w.adherence.missed,
      })),
      recentRuns,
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
        trainingDaysPerWeek: req.daysPerWeek,
        longRunDay: req.longRunDay != null ? WEEKDAYS[req.longRunDay] : 'coach decides',
        favouriteSpeedWork: req.quality === 'mixed' ? 'no preference' : req.quality,
        runnerNote: req.notes || null,
      },
    },
    availability,
    raceDate: insights.goal?.raceDate,
  };
}

function fmtDuration(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.round(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

const SYSTEM = `You are an experienced endurance running coach writing the next block of a runner's training plan inside a training app. You receive the runner's recent training data as JSON and reply with the plan in the required format.

How you coach:
- Start from what the runner actually ran recently, not from what was planned. Weekly distance grows by about 10% at most from their recent real average; after a gap or low adherence, rebuild first.
- Most running is easy (roughly 80%). At most two quality sessions (tempo or intervals) per week, never on consecutive days, and never the day before the long run.
- One long run per week, normally no more than about 30-35% of the week's distance, built up gradually.
- Use the training paces given in the data (they come from the runner's current fitness). If there is no fitness estimate, describe effort instead and set paceSPerKm to null.
- With a goal race: work toward it in a sensible order and taper in the final 1-3 weeks before race day (longer taper for longer races). Put the race itself on its date with kind "race". If the target looks out of reach, train for current fitness and say so honestly in the message.
- Respect the runner: dates marked "can't train" get no workout. Dates marked "low intensity only" get at most a short easy or recovery run, or nothing. Match the requested training days per week and long-run day when you can.
- If plan adherence was low, make the plan simpler and a bit lighter rather than harder.

Output rules:
- Only list training days in "workouts". Days you leave out are rest days. Use only dates from planDates.
- One entry in "weeks" per Monday-to-Sunday week that the plan touches.
- distanceKm is the whole session including warm-up and cool-down.
- Write titles, notes, the assessment and the message in plain, friendly English. Speak to the runner as "you". No hype.`;

export async function requestAiPlan(runner: User, req: AiPlanRequest): Promise<{ plan: AiPlan; from: string; to: string; model: string }> {
  const { context, window, availability, raceDate } = buildCoachContext(runner, req);

  let response;
  try {
    response = await client().beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 20000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaZodOutputFormat(AiPlanSchema) },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: `Write my plan for ${window.from} to ${window.to}. Here is my training data:\n\n${JSON.stringify(context, null, 1)}${
            currentLang() === 'lt'
              ? '\n\nWrite every text field (assessment, message, week focus, workout titles and notes) in Lithuanian, using natural Lithuanian running terms.'
              : ''
          }`,
        },
      ],
    });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      throw new HttpError(400, t('Anthropic rejected the API key. Update it in Settings → Coach.'));
    }
    if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, t('The AI coach is busy right now. Try again in a minute.'));
    if (err instanceof Anthropic.APIConnectionError) throw new HttpError(502, t("Couldn't reach the AI coach. Check your internet connection."));
    if (err instanceof Anthropic.APIError) {
      const detail = (err.error as { error?: { message?: string } } | undefined)?.error?.message ?? err.message;
      console.error('[ai-coach]', err.status, detail);
      if (/credit balance/i.test(detail)) {
        throw new HttpError(
          402,
          t(
            "The AI coach can't run yet: the Anthropic account behind your API key has no credit. Go to console.anthropic.com → Plans & Billing, add a payment method and buy some credit ($5 is plenty: one plan costs about {low}–{high}). Then try again, or use the free Simple Runn program meanwhile.",
            { low: `$${AI_PRICE.typicalLowUsd.toFixed(2)}`, high: `$${AI_PRICE.typicalHighUsd.toFixed(2)}` },
          ),
        );
      }
      if (err instanceof Anthropic.BadRequestError) throw new HttpError(400, t('Anthropic couldn’t take the request: {detail}', { detail }));
      throw new HttpError(502, t('The AI coach failed ({status}). Try again in a moment.', { status: err.status ?? t('network') }));
    }
    throw err;
  }

  if (response.stop_reason === 'refusal') throw new HttpError(502, t('The AI coach declined to write this plan. Try rewording your note.'));
  if (response.stop_reason === 'max_tokens') throw new HttpError(502, t('The plan came out too long. Try fewer weeks.'));
  if (!response.parsed_output) throw new HttpError(502, t('The AI coach sent back a plan the app could not read. Try again.'));

  const plan = normalizePlan(response.parsed_output, { from: window.from, to: window.to, availability, raceDate });
  const u = response.usage;
  const inputTokens = u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1;
  const costUsd = (inputTokens * AI_PRICE.inputPerM + u.output_tokens * AI_PRICE.outputPerM) / 1e6;
  return { plan: { ...plan, costUsd: Math.round(costUsd * 1000) / 1000 }, from: window.from, to: window.to, model: response.model };
}

// ---------- Hard rules on top of the model's draft ----------

export function normalizePlan(
  raw: AiPlanRaw,
  opts: { from: string; to: string; availability: Availability[]; raceDate?: string },
): AiPlan {
  const av = new Map(opts.availability.map((a) => [a.date, a]));
  const adjustments: string[] = [];
  const seen = new Set<string>();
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
    if (flag?.status === 'low' && kind !== 'easy' && kind !== 'recovery') {
      adjustments.push(t('Made {day} an easy recovery run: you asked for low intensity that day.', { day: dayLabel(w.date) }));
      kind = 'recovery';
      title = t('Recovery run');
      distanceKm = Math.min(distanceKm ?? 5, 6);
      pace = null;
      notes = t('Keep it very easy and short, or skip it if you still feel off.');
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
  if (!workouts.length) throw new HttpError(502, t('The AI coach returned an empty plan. Try again.'));

  return {
    assessment: clean(raw.assessment, 800),
    message: clean(raw.message, 1000),
    weeks: raw.weeks
      .filter((w) => /^\d{4}-\d{2}-\d{2}$/.test(w.weekStart))
      .slice(0, 14)
      .map((w) => ({ weekStart: w.weekStart, focus: clean(w.focus, 80), targetKm: Math.max(0, round1(w.targetKm)) })),
    workouts,
    adjustments,
  };
}

/** The plan that is in the calendar right now for these dates, for the preview's "replaces" note. */
export function existingPlanCount(runnerId: string, from: string, to: string) {
  return getWorkouts(runnerId, from, to).filter((w) => w.kind !== 'rest').length;
}
