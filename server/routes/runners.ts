import { maxHrConfidence, validProfileMaxHr, type MaxHrSettings } from '../adaptiveCoach/maxHeartRate.ts';
import { cancelRequestsForRunner } from '../planSwitch.ts';
import { runnCoachAvailable } from '../adaptiveCoach/access.ts';
import { Router, type Request } from 'express';
import { assertRunnerAccess, HttpError, randomUUID, requireRole, requireUser, USER_COLUMNS, type User } from '../auth.ts';
import { all, get, getIntegration, run, tx } from '../db.ts';
import { listActivities } from '../activities.ts';
import { evaluateRange, labelActivity, type WorkoutKind } from '../analytics/compliance.ts';
import { addDays, daysBetween, isDate, todayLocal } from '../analytics/dates.ts';
import { generatePlan } from '../analytics/planGenerator.ts';
import { buildInsights, getAvailability, getGoal, getWorkouts, getPlanCoverage, rosterSummary } from '../runnerData.ts';
import { num, param, route, str } from './util.ts';
import { pushToGarmin, syncStatus } from '../garmin/workouts.ts';
import { getActivityDetails } from '../activityDetails.ts';
import { paceAtFraction } from '../analytics/fitness.ts';
import { t } from '../i18n.ts';
import { wellnessOverview, wellnessSources } from '../wellness.ts';
import { clearAvailability, setAvailability } from '../availabilityPlan.ts';
import { lastSync, syncEverything } from '../syncAll.ts';
import { getProfile } from '../onboarding.ts';
import { ownerRaceForecast, recordOwnerRaceForecast, removeVerifiedRaceFinish, saveVerifiedRaceFinish, validRaceFinish } from '../raceForecastData.ts';

export const runnersRouter = Router();
runnersRouter.use(requireUser);

const KINDS: WorkoutKind[] = ['easy', 'long', 'tempo', 'intervals', 'recovery', 'race', 'rest'];

function runnerFor(req: Request): User {
  return assertRunnerAccess(req.user!, param(req, 'id'));
}

/** The runner's trainer edits the plan; a runner without a trainer can coach themselves. */
function assertPlanEditor(req: Request, runner: User) {
  const u = req.user!;
  if (u.role === 'trainer' && runner.coach_id === u.id) return;
  if (u.id === runner.id && !runner.coach_id) return;
  throw new HttpError(403, u.role === 'runner' ? t('Your trainer manages your plan and goal.') : t("You can't edit this runner's plan."));
}


// ---------- Roster (trainer) ----------

runnersRouter.get(
  '/runners',
  requireRole('trainer'),
  route((req, res) => {
    const runners = all<User>(`SELECT ${USER_COLUMNS} FROM users WHERE coach_id = ? ORDER BY name`, req.user!.id);
    res.json({ runners: runners.map((r) => rosterSummary(r)) });
  }),
);

runnersRouter.delete(
  '/runners/:id/coach',
  requireRole('trainer'),
  route((req, res) => {
    const runner = runnerFor(req);
    run('UPDATE users SET coach_id = NULL WHERE id = ?', runner.id);
    cancelRequestsForRunner(runner.id);
    res.json({ ok: true });
  }),
);

// ---------- Runner overview ----------

runnersRouter.get(
  '/runners/:id',
  route((req, res) => {
    const runner = runnerFor(req);
    const coach = runner.coach_id ? get<{ id: string; name: string }>('SELECT id, name FROM users WHERE id = ?', runner.coach_id) : null;
    res.json({
      runner: {
        id: runner.id,
        name: runner.name,
        email: runner.email,
        units: runner.units,
        isDemo: Boolean(runner.is_demo),
        lastSyncAt: runner.last_sync_at,
        connections: {
          garmin: Boolean(getIntegration(runner.id, 'garmin')),
          strava: Boolean(getIntegration(runner.id, 'strava')),
          suunto: Boolean(getIntegration(runner.id, 'suunto')),
          whoop: Boolean(getIntegration(runner.id, 'whoop')),
          oura: Boolean(getIntegration(runner.id, 'oura')),
        },
        // Answers from the new-runner wizard, for the trainer's summary.
        profile: getProfile(runner.id)?.completedAt ? getProfile(runner.id)!.answers : null,
      },
      coach,
      canEditPlan: (req.user!.role === 'trainer' && runner.coach_id === req.user!.id) || (req.user!.id === runner.id && !runner.coach_id),
      canEditAvailability: req.user!.id === runner.id,
    });
  }),
);

runnersRouter.post(
  '/runners/:id/sync',
  route(async (req, res) => {
    const runner = runnerFor(req);
    res.json(await syncEverything(runner));
  }),
);

runnersRouter.get(
  '/runners/:id/sync',
  route((req, res) => {
    const runner = runnerFor(req);
    res.json({ last: lastSync(runner.id), lastSyncAt: runner.last_sync_at });
  }),
);

// ---------- Activities ----------

runnersRouter.get(
  '/runners/:id/activities',
  route((req, res) => {
    const runner = runnerFor(req);
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 200);
    const activities = listActivities(runner.id, { limit });
    const today = todayLocal();
    const from = activities.length ? activities[activities.length - 1].date : today;
    const to = activities.length ? activities[0].date : today;
    const days = new Map(
      evaluateRange(from, to, today, getWorkouts(runner.id, from, to), listActivities(runner.id, { from, to }), getAvailability(runner.id, from, to), getPlanCoverage(runner.id)).map(
        (d) => [d.date, d],
      ),
    );
    const workouts = new Map(getWorkouts(runner.id, from, to).map((w) => [w.date, w]));
    res.json({
      activities: activities.map((a) => ({ ...a, plan: { ...labelActivity(a, days.get(a.date)), planned: workouts.get(a.date)?.title ?? null } })),
    });
  }),
);

runnersRouter.get(
  '/runners/:id/activities/:activityId',
  route(async (req, res) => {
    const runner = runnerFor(req);
    const activityId = param(req, 'activityId');
    const activity = listActivities(runner.id).find((a) => a.id === activityId);
    if (!activity) throw new HttpError(404, t('Activity not found.'));
    const details = await getActivityDetails(runner.id, activityId, Boolean(runner.is_demo));
    const insights = buildInsights(runner);
    // No activity peak (including a repeated historical peak) defines a user's zones.
    // The adaptive coach's confirmation is private to the runner.
    let maxHr = validProfileMaxHr(runner.max_hr)?runner.max_hr:null;
    if(req.user!.id===runner.id){
      const onboarding=getProfile(runner.id)?.confirmedMaxHr;
      const saved=get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='adaptive_coach_events'")
        ?get<{payload:string;known_at:string}>("SELECT payload,known_at FROM adaptive_coach_events WHERE runner_id=? AND kind='profile' ORDER BY known_at DESC,rowid DESC LIMIT 1",runner.id):undefined;
      const profile=saved?JSON.parse(saved.payload) as MaxHrSettings:undefined;
      const settings=onboarding&&(!saved||onboarding.knownAt>saved.known_at||profile?.maxHr===undefined)?onboarding:profile;
      if(settings?.maxHr!==undefined)maxHr=maxHrConfidence(settings)==='measured'?settings.maxHr!:null;
    }
    // The runner's own pace zones (s/km), so the pace chart can show easy / tempo / fast.
    const vdot = insights.fitness?.vdot ?? null;
    const paces = vdot
      ? { easySlow: Math.round(paceAtFraction(vdot, 0.59)), easyFast: Math.round(paceAtFraction(vdot, 0.74)), tempo: Math.round(paceAtFraction(vdot, 0.83)), threshold: Math.round(paceAtFraction(vdot, 0.88)), interval: Math.round(paceAtFraction(vdot, 0.97)) }
      : null;
    res.json({ activity, details, maxHr, vdot: vdot ? Math.round(vdot * 10) / 10 : null, paces });
  }),
);

// ---------- Sleep and recovery ----------

runnersRouter.get(
  '/runners/:id/wellness',
  route((req, res) => {
    const runner = runnerFor(req);
    res.json({ ...wellnessOverview(runner), garminConnected: Boolean(getIntegration(runner.id, 'garmin')), sources: wellnessSources(runner.id) });
  }),
);

// ---------- Calendar ----------

runnersRouter.get(
  '/runners/:id/calendar',
  route((req, res) => {
    const runner = runnerFor(req);
    const from = String(req.query.from ?? '');
    const to = String(req.query.to ?? '');
    if (!isDate(from) || !isDate(to) || to < from || daysBetween(from, to) > 120) throw new HttpError(400, t('Pick a date range of up to 120 days.'));
    const today = todayLocal();
    const workouts = getWorkouts(runner.id, from, to);
    const availability = getAvailability(runner.id, from, to);
    const activities = listActivities(runner.id, { from, to });
    const results = evaluateRange(from, to, today, workouts, activities, availability, getPlanCoverage(runner.id));
    const w = new Map(workouts.map((x) => [x.date, x]));
    const av = new Map(availability.map((x) => [x.date, x]));
    res.json({
      today,
      days: results.map((d) => ({
        date: d.date,
        workout: w.get(d.date) ?? null,
        availability: av.get(d.date) ?? null,
        activities: activities.filter((a) => a.date === d.date),
        status: d.status ?? null,
        detail: d.detail ?? null,
      })),
    });
  }),
);

// ---------- Plan (trainer, or self-coached runner) ----------

runnersRouter.put(
  '/runners/:id/workouts/:date',
  route((req, res) => {
    const runner = runnerFor(req);
    assertPlanEditor(req, runner);
    const date = param(req, 'date');
    if (!isDate(date)) throw new HttpError(400, t('Invalid date.'));
    const kind = req.body?.kind as WorkoutKind;
    if (!KINDS.includes(kind)) throw new HttpError(400, t('Pick a workout type.'));
    const title = str(req.body?.title, 'Title', { max: 80, optional: true }) || defaultTitle(kind);
    const distanceM = kind === 'rest' ? null : num(req.body?.distanceM, 'Distance', { min: 100, max: 200_000, optional: true });
    const durationS = kind === 'rest' ? null : num(req.body?.durationS, 'Duration', { min: 60, max: 86_400, optional: true });
    const paceSPerKm = kind === 'rest' ? null : num(req.body?.paceSPerKm, 'Pace', { min: 120, max: 900, optional: true });
    const notes = str(req.body?.notes, 'Notes', { max: 1000, optional: true }) || null;
    run(
      `INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(runner_id, date) DO UPDATE SET kind = excluded.kind, title = excluded.title, distance_m = excluded.distance_m,
         duration_s = excluded.duration_s, pace_s_per_km = excluded.pace_s_per_km, notes = excluded.notes, updated_at = excluded.updated_at`,
      randomUUID(),
      runner.id,
      date,
      kind,
      title,
      distanceM,
      durationS,
      paceSPerKm,
      notes,
      new Date().toISOString(),
    );
    res.json({ workout: getWorkouts(runner.id, date, date)[0] });
  }),
);

runnersRouter.delete(
  '/runners/:id/workouts/:date',
  route((req, res) => {
    const runner = runnerFor(req);
    assertPlanEditor(req, runner);
    run('DELETE FROM workouts WHERE runner_id = ? AND date = ?', runner.id, param(req, 'date'));
    res.json({ ok: true });
  }),
);

runnersRouter.post(
  '/runners/:id/plan/generate',
  route((req, res) => {
    const runner = runnerFor(req);
    if (runner.id === req.user!.id && runnCoachAvailable(runner)) throw new HttpError(409, t('Use the RUNN coach to build your weekly plan.'));
    assertPlanEditor(req, runner);
    const goal = getGoal(runner.id);
    if (!goal) throw new HttpError(400, t('Set a goal race first; the plan is built toward it.'));
    const today = todayLocal();
    const startDate = isDate(req.body?.startDate) && req.body.startDate > today ? req.body.startDate : addDays(today, 1);
    const replace = req.body?.replace === true;
    const insights = buildInsights(runner, today);
    const drafts = generatePlan({
      startDate,
      raceDate: goal.raceDate,
      distanceM: goal.distanceM,
      targetTimeS: goal.targetTimeS,
      currentWeeklyKm: insights.avgWeeklyKm,
      availability: getAvailability(runner.id, startDate, goal.raceDate),
    });
    const existing = new Set(getWorkouts(runner.id, startDate, goal.raceDate).map((w) => w.date));
    let created = 0;
    tx(() => {
      if (replace) run('DELETE FROM workouts WHERE runner_id = ? AND date >= ? AND date <= ?', runner.id, startDate, goal.raceDate);
      for (const d of drafts) {
        if (!replace && existing.has(d.date)) continue;
        run(
          `INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          randomUUID(),
          runner.id,
          d.date,
          d.kind,
          d.title,
          d.distanceM ?? null,
          d.durationS ?? null,
          d.paceSPerKm ?? null,
          d.notes ?? null,
          new Date().toISOString(),
        );
        created++;
      }
    });
    res.json({ created, from: startDate, to: goal.raceDate });
  }),
);

runnersRouter.delete(
  '/runners/:id/plan',
  route((req, res) => {
    const runner = runnerFor(req);
    assertPlanEditor(req, runner);
    const from = isDate(req.query.from) ? String(req.query.from) : addDays(todayLocal(), 1);
    // Optional last day. A malformed one is refused, so it can never widen the delete to the whole plan.
    const to = req.query.to;
    if (to !== undefined && !isDate(to)) throw new HttpError(400, t('Invalid date.'));
    const result = to
      ? run('DELETE FROM workouts WHERE runner_id = ? AND date >= ? AND date <= ?', runner.id, from, String(to))
      : run('DELETE FROM workouts WHERE runner_id = ? AND date >= ?', runner.id, from);
    res.json({ deleted: Number(result.changes) });
  }),
);

// ---------- Send the plan to Garmin (the runner themselves) ----------

function garminRunner(req: Request): User {
  const runner = runnerFor(req);
  if (req.user!.id !== runner.id) throw new HttpError(403, t('Only the runner can send their plan to Garmin.'));
  return runner;
}

runnersRouter.get(
  '/runners/:id/garmin/plan-sync',
  route((req, res) => {
    res.json(syncStatus(garminRunner(req).id));
  }),
);

runnersRouter.post(
  '/runners/:id/garmin/plan-sync',
  route(async (req, res) => {
    const runner = garminRunner(req);
    if (runnCoachAvailable(runner)) throw new HttpError(409, t('The RUNN coach does not send workouts to Garmin.'));
    if (!getIntegration(runner.id, 'garmin')) throw new HttpError(400, t('Connect Garmin first.'));
    const result = await pushToGarmin(runner.id);
    res.json({ ...result, status: syncStatus(runner.id) });
  }),
);

// ---------- Availability (the runner themselves) ----------

runnersRouter.put(
  '/runners/:id/availability/:date',
  route((req, res) => {
    const runner = runnerFor(req);
    if (req.user!.id !== runner.id) throw new HttpError(403, t('Only the runner can set their availability.'));
    const date = param(req, 'date');
    if (!isDate(date)) throw new HttpError(400, t('Invalid date.'));
    if (date < todayLocal()) throw new HttpError(400, t('You can only change today or future days.'));
    const status = req.body?.status;
    if (status !== 'unavailable' && status !== 'low') throw new HttpError(400, t('Pick “Can’t train” or “Low intensity”.'));
    const note = str(req.body?.note, 'Note', { max: 300, optional: true }) || null;
    const change = setAvailability(runner.id, date, status, note);
    res.json({ availability: { date, status, note }, change });
  }),
);

runnersRouter.delete(
  '/runners/:id/availability/:date',
  route((req, res) => {
    const runner = runnerFor(req);
    if (req.user!.id !== runner.id) throw new HttpError(403, t('Only the runner can set their availability.'));
    clearAvailability(runner.id, param(req, 'date'));
    res.json({ ok: true });
  }),
);

// ---------- Insights & goal ----------

runnersRouter.get(
  '/runners/:id/insights',
  route((req, res) => {
    const runner = runnerFor(req);
    const insights = buildInsights(runner);
    // Forecast inputs and details always stay with the data owner.
    res.json(req.user!.id === runner.id ? {...insights, raceForecast: ownerRaceForecast(runner.id, insights.today, insights.goal?.raceDate)} : insights);
  }),
);

runnersRouter.post(
  '/runners/:id/race-forecast/observation',
  route((req, res) => {
    const runner = runnerFor(req);
    if (runner.id !== req.user!.id || runner.role !== 'runner') throw new HttpError(403, t('Only the runner can manage their confirmed finishes.'));
    recordOwnerRaceForecast(runner.id,todayLocal(),new Date().toISOString());
    res.status(204).end();
  }),
);

runnersRouter.post(
  '/runners/:id/race-forecast/finishes',
  route((req, res) => {
    const runner = runnerFor(req);
    if (runner.id !== req.user!.id || runner.role !== 'runner') throw new HttpError(403, t('Only the runner can manage their confirmed finishes.'));
    const { date, distanceM, seconds, confirmed } = req.body ?? {};
    if (confirmed !== true || typeof date !== 'string' || typeof distanceM !== 'number' || typeof seconds !== 'number'
      || !validRaceFinish(date, distanceM, seconds, todayLocal())) {
      throw new HttpError(400, t('Enter a valid finish date and official finish time.'));
    }
    saveVerifiedRaceFinish(runner.id,randomUUID(),date,distanceM,seconds,new Date().toISOString());
    res.status(204).end();
  }),
);

runnersRouter.delete(
  '/runners/:id/race-forecast/finishes/:finishId',
  route((req, res) => {
    const runner = runnerFor(req);
    if (runner.id !== req.user!.id || runner.role !== 'runner') throw new HttpError(403, t('Only the runner can manage their confirmed finishes.'));
    removeVerifiedRaceFinish(runner.id,param(req,'finishId'));
    res.status(204).end();
  }),
);

runnersRouter.put(
  '/runners/:id/goal',
  route((req, res) => {
    const runner = runnerFor(req);
    assertPlanEditor(req, runner);
    const raceName = str(req.body?.raceName, 'Race name', { max: 100 });
    const raceDate = String(req.body?.raceDate ?? '');
    if (!isDate(raceDate) || raceDate <= todayLocal()) throw new HttpError(400, t('Pick a race date in the future.'));
    const distanceM = num(req.body?.distanceM, 'Distance', { min: 1000, max: 250_000 })!;
    const targetTimeS = num(req.body?.targetTimeS, 'Target time', { min: 180, max: 86_400 })!;
    run(
      `INSERT INTO goals (runner_id, race_name, race_date, distance_m, target_time_s, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(runner_id) DO UPDATE SET race_name = excluded.race_name, race_date = excluded.race_date,
         distance_m = excluded.distance_m, target_time_s = excluded.target_time_s, updated_at = excluded.updated_at`,
      runner.id,
      raceName,
      raceDate,
      distanceM,
      targetTimeS,
      new Date().toISOString(),
    );
    res.json({ goal: getGoal(runner.id) });
  }),
);

runnersRouter.delete(
  '/runners/:id/goal',
  route((req, res) => {
    const runner = runnerFor(req);
    assertPlanEditor(req, runner);
    run('DELETE FROM goals WHERE runner_id = ?', runner.id);
    res.json({ ok: true });
  }),
);

function defaultTitle(kind: WorkoutKind) {
  return t({ easy: 'Easy run', long: 'Long run', tempo: 'Tempo run', intervals: 'Intervals', recovery: 'Recovery run', race: 'Race', rest: 'Rest' }[kind]);
}
