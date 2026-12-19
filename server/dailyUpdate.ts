// The daily update: once a day, at one set time, every runner is brought up to date in one queue.
//
// For each runner, in turn (a "waterfall"): import runs, sleep and recovery from Garmin/Strava, let
// the Runn trainer read them and check today's session (Auto mode may change it), refresh the
// calendar insight, send the next days to the Garmin watch, and email the runner if the plan changed.
//
// Why one queue: all Garmin traffic leaves from one server address and all Claude calls share one key.
// A small number of workers with a pause between runners keeps both under their limits however many
// runners there are; more runners only make the queue take longer, nothing else slows down.
// Opening the app no longer starts imports or Claude calls; the "Sync" button still works on demand.
//
// Settings (environment): RUNN_DAILY_HOUR (7), RUNN_TZ (Europe/Vilnius), RUNN_DAILY_WORKERS (2),
// RUNN_DAILY_GAP_MS (3000 – pause each worker takes after a runner).

import { USER_COLUMNS, type User } from './auth.ts';
import { all, get, getIntegration, run } from './db.ts';
import { syncEverything } from './syncAll.ts';
import { calendarInsight, getRecommendation, type DailyRecommendation } from './runnTrainer.ts';
import { hasRunnTrainer } from './subscription.ts';
import { emailConfigured, sendPlanEmail, wantsPlanEmails } from './email.ts';
import { asLang, t, withLang } from './i18n.ts';
import { withLogContext } from './requestLog.ts';

run(`CREATE TABLE IF NOT EXISTS daily_update_runs (
  day TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  total INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  emailed INTEGER NOT NULL DEFAULT 0
)`);
run(`CREATE TABLE IF NOT EXISTS daily_update_done (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL
)`);

const HOUR = Number(process.env.RUNN_DAILY_HOUR ?? 7);
const TZ = process.env.RUNN_TZ ?? 'Europe/Vilnius';
const WORKERS = Math.max(1, Number(process.env.RUNN_DAILY_WORKERS ?? 2));
const GAP_MS = Math.max(0, Number(process.env.RUNN_DAILY_GAP_MS ?? 3000));

/** The hour and date in the app's time zone (the server itself runs on UTC). */
export function zonedNow(now = new Date(), tz = TZ): { day: string; hour: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/**
 * Who is in today's queue, in order: runners whose session Auto mode may change come first (they
 * need it before they run), then other Runn trainer users, then everyone with a connected service.
 * Demo accounts without a connected watch and runners with nothing to update are left out, and so is
 * anyone already done today.
 */
export function dailyQueue(day: string): User[] {
  const runners = all<User & { auto_mode: number }>(`SELECT ${USER_COLUMNS}, auto_mode FROM users WHERE role = 'runner' ORDER BY created_at`);
  const done = new Set(all<{ user_id: string }>('SELECT user_id FROM daily_update_done WHERE day = ?', day).map((r) => r.user_id));
  const rank = (u: User & { auto_mode: number }) => {
    const trainer = hasRunnTrainer(u);
    if (trainer && u.auto_mode) return 0;
    if (trainer) return 1;
    return 2;
  };
  return runners
    .filter((u) => !done.has(u.id))
    .filter((u) => {
      const connected = Boolean(getIntegration(u.id, 'garmin') || getIntegration(u.id, 'strava') || getIntegration(u.id, 'suunto') || getIntegration(u.id, 'whoop') || getIntegration(u.id, 'oura'));
      // A demo account joins only once someone connected a real watch to it.
      return u.is_demo ? connected : connected || hasRunnTrainer(u);
    })
    .sort((a, b) => rank(a) - rank(b));
}

const km = (m?: number | null) => (m ? ` ${(m / 1000).toFixed(1).replace('.', ',')} km` : '');

/** The email to send after the update, or null when the plan didn't change and nothing is suggested. */
export function planEmailFor(before: DailyRecommendation | null, after: DailyRecommendation | null) {
  if (!after || after.decision === 'keep') return null;
  const changedNow = after.status === 'auto_applied' && before?.status !== 'auto_applied';
  const suggestedNow = after.status === 'suggested' && !before;
  if (!changedNow && !suggestedNow) return null;
  const from = after.planned ? `${after.planned.title}${km(after.planned.distanceM)}` : null;
  const to = after.decision === 'rest' ? t('Rest') : after.todayWorkout ? `${after.todayWorkout.title}${after.todayWorkout.distanceKm ? km(after.todayWorkout.distanceKm * 1000) : ''}` : null;
  return { changed: changedNow, headline: after.headline, reason: after.reason, change: from && to ? `${from} → ${to}` : null };
}

/** One runner's update. Never throws: a failure is logged and the queue moves on. */
async function updateRunner(runner: User, day: string): Promise<{ ok: boolean; emailed: boolean }> {
  const fresh = get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, runner.id);
  if (!fresh) return { ok: true, emailed: false };
  return withLogContext({ userId: fresh.id, trigger: 'daily update' }, () => withLang(asLang(fresh.language) ?? 'lt', async () => {
    let ok = true;
    let emailed = false;
    try {
      const before = getRecommendation(fresh.id);
      const result = await syncEverything(fresh);
      ok = [result.import, result.plan, result.garmin].every((s) => s.state !== 'error');
      if (hasRunnTrainer(fresh)) {
        // Written now, so opening the calendar later doesn't have to wait for the Runn trainer.
        await calendarInsight(fresh).catch((err) => console.error('[daily] calendar insight', fresh.id, err instanceof Error ? err.message : err));
        const mail = planEmailFor(before, getRecommendation(fresh.id));
        if (mail && wantsPlanEmails(fresh.id)) {
          emailed = await sendPlanEmail(fresh, mail).catch((err) => {
            console.error('[daily] email', fresh.id, err instanceof Error ? err.message : err);
            return false;
          });
          if (!emailed && !emailConfigured()) console.log('[daily] email not set up (SMTP_HOST), skipped for', fresh.id);
        }
      }
    } catch (err) {
      ok = false;
      console.error('[daily]', fresh.id, err instanceof Error ? err.message : err);
    }
    run('INSERT INTO daily_update_done (user_id, day) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET day = excluded.day', fresh.id, day);
    return { ok, emailed };
  }));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let running = false;

/** Runs (or resumes) today's queue. Safe to call often: it does nothing while a run is going or after it finished. */
export async function runDailyUpdate(day = zonedNow().day, opts: { workers?: number; gapMs?: number } = {}) {
  if (running) return;
  const existing = get<{ finished_at: string | null }>('SELECT finished_at FROM daily_update_runs WHERE day = ?', day);
  if (existing?.finished_at) return;
  running = true;
  try {
    const queue = dailyQueue(day);
    if (!existing) run('INSERT INTO daily_update_runs (day, started_at, total) VALUES (?, ?, ?)', day, new Date().toISOString(), queue.length);
    else run('UPDATE daily_update_runs SET total = done + ? WHERE day = ?', queue.length, day);
    console.log(`[daily] ${day}: ${queue.length} runners, ${opts.workers ?? WORKERS} at a time`);
    const gap = opts.gapMs ?? GAP_MS;
    const worker = async () => {
      for (let runner = queue.shift(); runner; runner = queue.shift()) {
        const r = await updateRunner(runner, day);
        run('UPDATE daily_update_runs SET done = done + 1, failed = failed + ?, emailed = emailed + ? WHERE day = ?', r.ok ? 0 : 1, r.emailed ? 1 : 0, day);
        if (queue.length && gap) await sleep(gap);
      }
    };
    await Promise.all(Array.from({ length: opts.workers ?? WORKERS }, worker));
    run('UPDATE daily_update_runs SET finished_at = ? WHERE day = ?', new Date().toISOString(), day);
    const s = get<{ done: number; failed: number; emailed: number }>('SELECT done, failed, emailed FROM daily_update_runs WHERE day = ?', day)!;
    console.log(`[daily] ${day} finished: ${s.done} done, ${s.failed} with errors, ${s.emailed} emails`);
  } finally {
    running = false;
  }
}

/** Last runs, for the admin overview. */
export function dailyUpdateRuns(limit = 7) {
  return all<{ day: string; started_at: string; finished_at: string | null; total: number; done: number; failed: number; emailed: number }>(
    'SELECT day, started_at, finished_at, total, done, failed, emailed FROM daily_update_runs ORDER BY day DESC LIMIT ?',
    limit,
  );
}

/** Checks every 5 minutes; the first check at or after the set hour starts the day's run (and resumes it after a restart). */
export function startDailyUpdate() {
  const tick = () => {
    const { day, hour } = zonedNow();
    if (hour >= HOUR) runDailyUpdate(day).catch((err) => console.error('[daily]', err));
  };
  setInterval(tick, 5 * 60 * 1000).unref();
  setTimeout(tick, 30_000).unref();
  console.log(`[daily] update every day at ${HOUR}:00 (${TZ}), ${WORKERS} at a time`);
}
