// Nutrition: one dish a day from the Runn trainer, chosen for last night's sleep and recovery and the
// last week's training load, with a photo, calories, protein, a nutrition score and how well it suits
// the runner's rhythm today. When the week was heavy, the vitamins and minerals worth adding come last.
//
// It is written 10 minutes after the morning data arrives (the daily update or a sync with today's
// Garmin data), so the night's numbers are in. The last 10 dishes are kept per runner.
//
// The photo is generated with Google's Gemini image model (GEMINI_API_KEY; model: GEMINI_IMAGE_MODEL,
// default gemini-3.1-flash-lite-image, the cheapest). Without a key the dish simply has no photo.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { USER_COLUMNS, type User } from './auth.ts';
import { all, DATA_DIR, get, run } from './db.ts';
import { listActivities } from './activities.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import { getWorkouts } from './runnerData.ts';
import { fmtSleep, readiness, wellnessDays, wellnessSources } from './wellness.ts';
import { trainingContext } from './runnTrainer.ts';
import { askClaude } from './claude.ts';
import { hasRunnTrainer } from './subscription.ts';
import { asLang, currentLang, withLang } from './i18n.ts';

run(`CREATE TABLE IF NOT EXISTS nutrition_recipes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  language TEXT NOT NULL,
  data TEXT NOT NULL,
  image TEXT,
  created_at TEXT NOT NULL
)`);
run('CREATE INDEX IF NOT EXISTS nutrition_recipes_user ON nutrition_recipes (user_id, created_at)');
run(`CREATE TABLE IF NOT EXISTS nutrition_queue (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  due_at TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
)`);

export const KEEP = 10;
export const DELAY_MS = 10 * 60 * 1000;
export const IMAGE_DIR = join(DATA_DIR, 'nutrition');

const RecipeSchema = z.object({
  dayTip: z.string().describe('One or two short sentences: how to eat today and why, from last night and the training load.'),
  title: z.string().describe('The dish name, appetising and specific.'),
  meal: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).describe('When to eat it today, given the planned session.'),
  why: z.string().describe('2-3 sentences: why this dish today, naming the sleep/recovery numbers and the week’s load it answers.'),
  description: z.string().describe('A detailed description of the dish: taste, texture, what is on the plate, 3-5 sentences.'),
  prepMinutes: z.number().describe('Total time in minutes.'),
  servings: z.number(),
  ingredients: z.array(z.object({ item: z.string(), amount: z.string() })).describe('6-14 ingredients with amounts for the servings.'),
  steps: z.array(z.string()).describe('4-8 clear cooking steps.'),
  nutrition: z
    .object({ kcal: z.number(), proteinG: z.number(), carbsG: z.number(), fatG: z.number(), fiberG: z.number() })
    .describe('Per serving, realistic estimates.'),
  nutritionScore: z.number().describe('Nutritional value, 1-10.'),
  nutritionNote: z.string().describe('One sentence assessing the nutritional value.'),
  fitScore: z.number().describe('How well it suits this runner’s rhythm today (session, recovery, load), 1-10.'),
  fitNote: z.string().describe('One sentence on the fit with today’s training rhythm.'),
  vitamins: z
    .array(z.object({ name: z.string(), why: z.string() }))
    .describe('Only when the last week’s load is higher than usual or recovery is poor: 1-4 vitamins or minerals worth adding (food first, supplements as an option), each with a short why. Otherwise empty.'),
  imagePrompt: z.string().describe('In English: a precise description of the plated dish for a food photo (ingredients visible, plate, light). No text, no people.'),
});
export type Recipe = z.infer<typeof RecipeSchema> & { id: string; date: string; createdAt: string; image: string | null };

const SYSTEM = `You are the Runn trainer's sports nutritionist inside a running app. Every morning you choose one dish for the runner for today.

Rules:
- Base the choice on last night's sleep and recovery (sleep, resting heart rate and HRV against the runner's own normal, Body Battery), on the last 7 days of training (volume, hard sessions, long runs) and on today's and tomorrow's planned sessions.
- Poor sleep or recovery: easy to digest, anti-inflammatory, enough protein, steady carbohydrates. A heavy week or a long/hard session today or tomorrow: more carbohydrates and fluids. A rest day: more protein and vegetables, fewer extra carbohydrates.
- Ordinary ingredients from a European supermarket, cooked at home in under 45 minutes.
- Don't repeat any of the recent dishes.
- Vitamins and minerals only when the week was clearly heavier than usual or recovery is poor; say food first, a supplement as an option, never doses beyond common daily amounts. No medical claims.
- Realistic nutrition numbers per serving.`;

const r1 = (n: number) => Math.round(n * 10) / 10;

function rowToRecipe(r: { id: string; date: string; data: string; image: string | null; created_at: string }): Recipe {
  return { ...(JSON.parse(r.data) as z.infer<typeof RecipeSchema>), id: r.id, date: r.date, createdAt: r.created_at, image: r.image };
}

/** The last 10 dishes, newest first. */
export function recentRecipes(userId: string): Recipe[] {
  return all<{ id: string; date: string; data: string; image: string | null; created_at: string }>(
    'SELECT id, date, data, image, created_at FROM nutrition_recipes WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
    userId,
    KEEP,
  ).map(rowToRecipe);
}

export function todaysRecipe(userId: string, today = todayLocal()): Recipe | null {
  return recentRecipes(userId).find((r) => r.date === today) ?? null;
}

/** What the nutritionist reads: the night, the week's load, today and tomorrow. */
function nutritionContext(runner: User, today: string) {
  const days = wellnessDays(runner, today);
  const ready = readiness(days, today);
  const runs = listActivities(runner.id, { from: addDays(today, -6), to: today });
  const runsOnly = runs.filter((a) => a.isRun);
  const weekKm = runsOnly.reduce((s, a) => s + (a.distanceM ?? 0), 0) / 1000;
  const weekHours = runs.reduce((s, a) => s + (a.durationS ?? 0), 0) / 3600;
  const ctx = trainingContext(runner, today);
  const plan = getWorkouts(runner.id, today, addDays(today, 1));
  const session = (d: string) => {
    const w = plan.find((x) => x.date === d);
    return w && w.kind !== 'rest' ? `${w.title} (${w.kind}${w.distanceM ? `, ${r1(w.distanceM / 1000)} km` : ''})` : 'rest';
  };
  return {
    today,
    lastNight: ready
      ? { level: ready.level, whatIsOff: ready.reasons, sleep: ready.sleepS ? fmtSleep(ready.sleepS) : null, sleepScore: ready.sleepScore, restingHr: ready.restingHr, usualRestingHr: ready.restingHrNormal, hrvMs: ready.hrvMs, usualHrvRangeMs: ready.hrvNormal, bodyBattery: ready.bodyBattery }
      : 'No sleep data from last night',
    last7Days: {
      runKm: r1(weekKm),
      trainingHours: r1(weekHours),
      sessions: runs.map((a) => ({ date: a.date, name: a.name, km: a.distanceM ? r1(a.distanceM / 1000) : null, minutes: a.durationS ? Math.round(a.durationS / 60) : null, avgHr: a.avgHr ?? null })),
      usualWeeklyKm6w: ctx.avgWeeklyKm6w,
      heavierThanUsual: ctx.avgWeeklyKm6w > 0 ? weekKm > ctx.avgWeeklyKm6w * 1.15 : weekKm > 30,
    },
    todaySession: session(today),
    tomorrowSession: session(addDays(today, 1)),
    goal: ctx.goal ? { race: ctx.goal.race, date: ctx.goal.date, distanceKm: ctx.goal.distanceKm } : null,
    recentDishes: recentRecipes(runner.id).map((r) => r.title),
  };
}

// ---------- Photo ----------

export const imagesConfigured = () => Boolean(process.env.GEMINI_API_KEY);

/** A food photo of the dish from Gemini (Interactions API). Returns the saved file name, or null. */
async function dishPhoto(prompt: string): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', 'Api-Revision': '2026-05-20' },
    body: JSON.stringify({
      model: process.env.GEMINI_IMAGE_MODEL ?? 'gemini-3.1-flash-lite-image',
      input: [{ type: 'text', text: `Appetising overhead food photograph, natural daylight, on a simple plate on a light table, no text, no people. ${prompt}` }],
      response_format: { type: 'image', aspect_ratio: '4:3', mime_type: 'image/jpeg' },
    }),
  });
  if (!res.ok) {
    console.error('[nutrition] photo', res.status, (await res.text()).slice(0, 300));
    return null;
  }
  const body = (await res.json()) as { steps?: { type?: string; content?: { type?: string; data?: string; mime_type?: string }[] }[] };
  const image = body.steps?.filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []).find((c) => c.type === 'image' && c.data);
  if (!image?.data) {
    console.error('[nutrition] photo: no image in the answer');
    return null;
  }
  const ext = image.mime_type === 'image/png' ? 'png' : image.mime_type === 'image/webp' ? 'webp' : 'jpg';
  const file = `${randomUUID()}.${ext}`;
  mkdirSync(IMAGE_DIR, { recursive: true });
  writeFileSync(join(IMAGE_DIR, file), Buffer.from(image.data, 'base64'));
  return file;
}

// ---------- Writing today's dish ----------

const busy = new Set<string>();

/** Writes today's dish (once a day), with its photo, and keeps only the last 10. */
export async function writeTodaysRecipe(runner: User, today = todayLocal()): Promise<Recipe | null> {
  if (!hasRunnTrainer(runner)) return null;
  const existing = todaysRecipe(runner.id, today);
  if (existing || busy.has(runner.id)) return existing;
  busy.add(runner.id);
  try {
    const data = nutritionContext(runner, today);
    const recipe = await askClaude({ schema: RecipeSchema, system: SYSTEM, prompt: `Choose today's dish for me.\n\n${JSON.stringify(data, null, 1)}`, effort: 'low', maxTokens: 12000, tag: 'nutrition', userId: runner.id });
    const image = await dishPhoto(recipe.imagePrompt).catch((err) => {
      console.error('[nutrition] photo', err instanceof Error ? err.message : err);
      return null;
    });
    const id = randomUUID();
    const now = new Date().toISOString();
    run('INSERT INTO nutrition_recipes (id, user_id, date, language, data, image, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', id, runner.id, today, currentLang(), JSON.stringify(recipe), image, now);
    pruneRecipes(runner.id);
    return { ...recipe, id, date: today, createdAt: now, image };
  } finally {
    busy.delete(runner.id);
  }
}

/** Keeps the newest 10 dishes; older ones go, with their photos. */
export function pruneRecipes(userId: string) {
  const old = all<{ id: string; image: string | null }>(
    'SELECT id, image FROM nutrition_recipes WHERE user_id = ? ORDER BY created_at DESC LIMIT -1 OFFSET ?',
    userId,
    KEEP,
  );
  for (const r of old) {
    run('DELETE FROM nutrition_recipes WHERE id = ?', r.id);
    if (r.image) rmSync(join(IMAGE_DIR, r.image), { force: true });
  }
}

// ---------- 10 minutes after the morning data ----------

/**
 * Called after a sync. When the morning data is in (today's Garmin or Oura night, or any sync for a
 * runner without either) and there is no dish yet, today's dish is queued for 10 minutes later.
 */
export function queueAfterMorningData(runner: Pick<User, 'id' | 'role' | 'is_demo'>, today = todayLocal(), now = Date.now()) {
  if (!hasRunnTrainer(runner)) return false;
  if (todaysRecipe(runner.id, today)) return false;
  const watch = wellnessSources(runner.id).length > 0;
  const night = get('SELECT 1 FROM wellness WHERE user_id = ? AND date = ?', runner.id, today) ?? get('SELECT 1 FROM wellness_oura WHERE user_id = ? AND date = ?', runner.id, today);
  if (watch && !night) return false;
  run('INSERT OR IGNORE INTO nutrition_queue (user_id, day, due_at) VALUES (?, ?, ?)', runner.id, today, new Date(now + DELAY_MS).toISOString());
  return true;
}

/** Writes the dishes whose 10 minutes are up, one runner at a time. */
export async function runDueRecipes(now = Date.now()) {
  const due = all<{ user_id: string; day: string }>('SELECT user_id, day FROM nutrition_queue WHERE due_at <= ? ORDER BY due_at', new Date(now).toISOString());
  for (const q of due) {
    run('DELETE FROM nutrition_queue WHERE user_id = ? AND day = ?', q.user_id, q.day);
    if (q.day !== todayLocal()) continue; // yesterday's slot was missed: skip it
    const runner = get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, q.user_id);
    if (!runner) continue;
    try {
      await withLang(asLang(runner.language) ?? 'lt', () => writeTodaysRecipe(runner));
    } catch (err) {
      console.error('[nutrition]', q.user_id, err instanceof Error ? err.message : err);
    }
  }
}

let ticking = false;
/** Checks the queue every minute (and so picks it up again after a restart). */
export function startNutritionQueue() {
  setInterval(() => {
    if (ticking) return;
    ticking = true;
    runDueRecipes()
      .catch((err) => console.error('[nutrition]', err))
      .finally(() => {
        ticking = false;
      });
  }, 60_000).unref();
}
