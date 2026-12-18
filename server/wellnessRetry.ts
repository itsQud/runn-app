// Garmin and Oura often have last night's sleep and HRV only some time after the morning sync: the
// watch or ring has to reach the phone, and the service then needs a while to work the night out. When a sync finds today's
// sleep or HRV missing, the sleep and recovery import is tried again, up to 5 more times, waiting
// longer each time (2, 4, 8, 16 and 32 minutes by default, about an hour in all).
//
// Once the night is in, the Runn trainer reads it again (a recommendation the runner already acted on
// is kept), a session changed in Auto mode goes to the watch, and today's dish can be queued.
//
// Retries live in memory: a restart drops the pending ones, and the next sync starts them again.
// Settings (environment): RUNN_WELLNESS_RETRY_MS (120000 – the first wait; each next one is double).

import { USER_COLUMNS, type User } from './auth.ts';
import { get, getIntegration } from './db.ts';
import { getWellness, mergeWellness, syncWellness, wellnessSources } from './wellness.ts';
import { syncOuraWellness } from './oura.ts';
import { todayLocal } from './analytics/dates.ts';
import { dailyRecommendation, getRecommendation } from './runnTrainer.ts';
import { hasRunnTrainer } from './subscription.ts';
import { pushToGarmin } from './garmin/workouts.ts';
import { queueAfterMorningData } from './nutrition.ts';
import { asLang, withLang } from './i18n.ts';
import { logRequest, withLogContext } from './requestLog.ts';

export const WELLNESS_RETRIES = 5;
const FIRST_WAIT_MS = Math.max(0, Number(process.env.RUNN_WELLNESS_RETRY_MS ?? 2 * 60 * 1000));

/** The waits before each retry: 1×, 2×, 4×, 8×, 16× the first one. */
export const retryDelays = (first = FIRST_WAIT_MS, times = WELLNESS_RETRIES) => Array.from({ length: times }, (_, i) => first * 2 ** i);

/** What of last night is still missing: sleep and/or HRV (empty when both are in). */
export function missingNight(userId: string, today = todayLocal()): ('sleep' | 'hrv')[] {
  const row = mergeWellness(getWellness(userId, today, today), getWellness(userId, today, today, 'oura'))[0];
  const missing: ('sleep' | 'hrv')[] = [];
  if (row?.sleepS == null) missing.push('sleep');
  if (row?.hrvMs == null) missing.push('hrv');
  return missing;
}

/** The sleep and recovery import from every connected source (Garmin, Oura). Throws only when all of them failed. */
export async function syncAllWellness(userId: string): Promise<void> {
  const sources = wellnessSources(userId);
  const results = await Promise.allSettled(sources.map((s) => (s === 'oura' ? syncOuraWellness(userId) : syncWellness(userId))));
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (sources.length && failed.length === sources.length) throw failed[0].reason;
}

export interface RetryDeps {
  delays: number[];
  wait: (ms: number) => Promise<void>;
  /** One retry of the import; `retry` is its number (1 = the first retry). */
  sync: (userId: string, retry: number) => Promise<unknown>;
  missing: (userId: string) => ('sleep' | 'hrv')[];
  /** Called once when the night came in on a retry. */
  arrived: (runner: User) => Promise<void>;
  log: (msg: string) => void;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Retries the sleep and recovery import until today's sleep and HRV are both in, or the retries run
 * out. Returns how many retries it took (0 when nothing was missing) and whether everything came in.
 */
export async function retryUntilNight(runner: User, deps: RetryDeps): Promise<{ tries: number; complete: boolean }> {
  const before = deps.missing(runner.id);
  if (!before.length) return { tries: 0, complete: true };
  let tries = 0;
  let missing = before;
  for (const ms of deps.delays) {
    await deps.wait(ms);
    if (!wellnessSources(runner.id).length) return { tries, complete: false }; // disconnected meanwhile
    tries++;
    try {
      await deps.sync(runner.id, tries);
    } catch (err) {
      deps.log(`[wellness] retry ${tries}/${deps.delays.length} for ${runner.id} failed: ${message(err)}`);
    }
    const now = deps.missing(runner.id);
    if (now.length < missing.length) {
      missing = now;
      // Something new came in (sleep or HRV): let the trainer and the rest of the morning use it.
      await deps.arrived(runner).catch((err) => deps.log(`[wellness] after retry for ${runner.id}: ${message(err)}`));
    }
    if (!missing.length) {
      deps.log(`[wellness] ${runner.id}: last night's sleep and HRV came in on retry ${tries}`);
      return { tries, complete: true };
    }
  }
  deps.log(`[wellness] ${runner.id}: still no ${missing.join(' and ')} for today after ${tries} retries`);
  return { tries, complete: false };
}

/** The Runn trainer reads the new night; a session Auto mode changed goes to the watch; the dish can follow. */
async function nightArrived(runner: User) {
  const fresh = get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, runner.id) ?? runner;
  await withLang(asLang(fresh.language) ?? 'lt', async () => {
    if (hasRunnTrainer(fresh)) {
      const before = getRecommendation(fresh.id);
      // force: a recommendation still waiting for the runner is written again; one they acted on stays.
      const after = await dailyRecommendation(fresh, { force: true });
      if (after?.status === 'auto_applied' && before?.status !== 'auto_applied' && getIntegration(fresh.id, 'garmin')) await pushToGarmin(fresh.id);
    }
    queueAfterMorningData(fresh);
  });
}

const pending = new Set<string>();
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms).unref());

/**
 * Called after every sync. When the runner has Garmin or Oura and today's sleep or HRV is missing, starts
 * the retries in the background (once per runner at a time). Returns true when it started them.
 */
export function scheduleWellnessRetry(runner: User, today = todayLocal()): boolean {
  if (!wellnessSources(runner.id).length) return false;
  if (pending.has(runner.id)) return false;
  if (!missingNight(runner.id, today).length) return false;
  pending.add(runner.id);
  const startedMissing = missingNight(runner.id, today);
  const started = performance.now();
  const trigger = 'sleep & HRV retry';
  withLogContext({ userId: runner.id, trigger }, () =>
    retryUntilNight(runner, {
      delays: retryDelays(),
      wait: sleep,
      // Each retry's Garmin and Oura requests are logged with its number; so is what the Runn trainer does with the night.
      sync: (id, retry) => withLogContext({ retry }, () => syncAllWellness(id)),
      // The day can turn over during the retries: keep asking about the morning they started for.
      missing: (id) => missingNight(id, today),
      arrived: nightArrived,
      log: (m) => console.log(m),
    }),
  )
    .then(({ tries, complete }) => {
      const stillMissing = missingNight(runner.id, today);
      // One summary row for the admin log: how many retries this morning took and how it ended.
      logRequest({
        kind: 'sync',
        service: wellnessSources(runner.id).join('+') || 'garmin',
        operation: 'Sleep & HRV retries',
        userId: runner.id,
        trigger,
        retry: tries,
        attempts: tries,
        ok: complete,
        durationMs: performance.now() - started,
        request: { day: today, missingAtStart: startedMissing, maxRetries: WELLNESS_RETRIES },
        response: { retries: tries, complete, stillMissing },
        error: complete ? null : stillMissing.length ? `still missing: ${stillMissing.join(', ')}` : 'stopped (Garmin/Oura disconnected)',
      });
    })
    .catch((err) => console.error('[wellness] retry', runner.id, message(err)))
    .finally(() => pending.delete(runner.id));
  return true;
}
