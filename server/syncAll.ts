import { adaptiveCoachAllowed } from './adaptiveCoach/access.ts';
// "Sync" in three steps, each reported on its own so the runner sees what happened:
//   1. import    – runs (Garmin, Strava, Suunto) plus sleep and recovery (Garmin or Suunto)
//   2. plan      – the Runn trainer reads the new data and recommends today (may change it in Auto mode)
//   3. garmin    – the next days of the plan are sent to the Garmin watch
// The last result is kept per runner and shown as three icons with details on hover.

import { handleMissedSessions } from './missedSessions.ts';
import type { User } from './auth.ts';
import { get, getIntegration, run } from './db.ts';
import { syncActivities } from './activities.ts';
import { pushToGarmin } from './garmin/workouts.ts';
import { dailyRecommendation } from './runnTrainer.ts';
import { hasRunnTrainer } from './subscription.ts';
import { t } from './i18n.ts';
import { queueAfterMorningData } from './nutrition.ts';
import { scheduleWellnessRetry } from './wellnessRetry.ts';
import { logContext, withLogContext } from './requestLog.ts';

run('CREATE TABLE IF NOT EXISTS sync_runs (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, at TEXT NOT NULL, data TEXT NOT NULL)');

export type StepState = 'ok' | 'error' | 'skipped';
export interface SyncStep {
  state: StepState;
  /** Short line for the tooltip, in the runner's language. */
  detail: string;
}
export interface SyncRun {
  at: string;
  import: SyncStep & { imported: number; sources: string[] };
  plan: SyncStep;
  garmin: SyncStep & { created: number; updated: number; removed: number };
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function lastSync(userId: string): SyncRun | null {
  const row = get<{ data: string }>('SELECT data FROM sync_runs WHERE user_id = ?', userId);
  return row ? (JSON.parse(row.data) as SyncRun) : null;
}

/** One sync. Every Garmin, Strava, WHOOP, Oura and Claude request it makes goes to the admin request log under this runner. */
export function syncEverything(runner: User): Promise<SyncRun> {
  return withLogContext({ userId: runner.id, trigger: logContext().trigger ?? 'manual sync', retry: 0 }, () => syncSteps(runner));
}

async function syncSteps(runner: User): Promise<SyncRun> {
  const adaptive = adaptiveCoachAllowed(runner);
  const garminOn = Boolean(getIntegration(runner.id, 'garmin'));
  const stravaOn = Boolean(getIntegration(runner.id, 'strava'));
  const suuntoOn = Boolean(getIntegration(runner.id, 'suunto'));
  const whoopOn = Boolean(getIntegration(runner.id, 'whoop'));
  const ouraOn = Boolean(getIntegration(runner.id, 'oura'));
  const sources = [garminOn && 'Garmin', suuntoOn && 'Suunto', stravaOn && 'Strava', whoopOn && 'WHOOP', ouraOn && 'Oura'].filter(Boolean) as string[];

  // 1. Import
  let imp: SyncRun['import'];
  if (!sources.length) {
    imp = { state: 'skipped', detail: t('Garmin, Suunto, Strava, WHOOP or Oura is not connected.'), imported: 0, sources };
  } else {
    const r = await syncActivities(runner.id);
    imp = r.errors.length
      ? { state: 'error', detail: r.errors.map((e) => e.message).join('; '), imported: r.imported, sources }
      : {
          state: 'ok',
          detail: garminOn || suuntoOn || whoopOn || ouraOn
            ? t('Runs, sleep and recovery imported from {sources}.', { sources: sources.join(' + ') })
            : t('Runs imported from {sources}.', { sources: sources.join(' + ') }),
          imported: r.imported,
          sources,
        };
  }

  // Missed sessions on a catalog plan: moved or skipped by the plan creator's rules (server/missedSessions.ts).
  if (!adaptive && hasRunnTrainer(runner) && !runner.coach_id) {
    try {
      handleMissedSessions(runner.id);
    } catch (err) {
      console.error('[sync] missed sessions', runner.id, err instanceof Error ? err.message : err);
    }
  }

  // 2. Plan: the Runn trainer reads the new data (once a day; Auto mode may change today's session).
  let plan: SyncStep;
  if (adaptive) {
    plan = { state: 'skipped', detail: t('Open the adaptive coach in Calendar.') };
  } else if (!hasRunnTrainer(runner)) {
    plan = { state: 'skipped', detail: runner.coach_id ? t('Your trainer updates the plan.') : t('The plan is updated by the Runn trainer, which isn’t on.') };
  } else {
    try {
      const rec = await dailyRecommendation(runner);
      plan = !rec
        ? { state: 'ok', detail: t('Plan checked: nothing to change today.') }
        : rec.status === 'auto_applied'
          ? { state: 'ok', detail: t('Today’s session was changed: {why}', { why: rec.headline }) }
          : rec.decision === 'keep'
            ? { state: 'ok', detail: t('Plan checked: keep today’s session.') }
            : { state: 'ok', detail: t('Recommendation for today: {why}', { why: rec.headline }) };
    } catch (err) {
      plan = { state: 'error', detail: message(err) };
    }
  }

  // 3. Send the next days to the Garmin watch.
  let garmin: SyncRun['garmin'];
  if (adaptive) {
    garmin = { state: 'skipped', detail: t('The adaptive coach does not send workouts to Garmin.'), created: 0, updated: 0, removed: 0 };
  } else if (!garminOn) {
    garmin = { state: 'skipped', detail: t('Connect Garmin to get the plan on your watch.'), created: 0, updated: 0, removed: 0 };
  } else {
    try {
      const r = await pushToGarmin(runner.id);
      const changed = r.created + r.updated + r.removed;
      garmin = r.errors.length
        ? { state: 'error', detail: r.errors.map((e) => `${e.date}: ${e.message}`).join('; '), created: r.created, updated: r.updated, removed: r.removed }
        : {
            state: 'ok',
            detail: changed ? t('Sent to the watch: {n} new, {u} changed, {r} removed.', { n: r.created, u: r.updated, r: r.removed }) : t('The watch already has the latest plan.'),
            created: r.created,
            updated: r.updated,
            removed: r.removed,
          };
    } catch (err) {
      garmin = { state: 'error', detail: message(err), created: 0, updated: 0, removed: 0 };
    }
  }

  // Morning data in: today's dish follows 10 minutes later.
  if (imp.state !== 'error') queueAfterMorningData(runner);
  // Garmin, WHOOP or Oura may not have last night's sleep or HRV yet: try again a few times in the background.
  if (garminOn || whoopOn || ouraOn) scheduleWellnessRetry(runner);

  const result: SyncRun = { at: new Date().toISOString(), import: imp, plan, garmin };
  run(
    'INSERT INTO sync_runs (user_id, at, data) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET at = excluded.at, data = excluded.data',
    runner.id,
    result.at,
    JSON.stringify(result),
  );
  return result;
}
