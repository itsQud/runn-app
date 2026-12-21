import { runnCoachAvailable } from '../adaptiveCoach/access.ts';
import { Router, type Request } from 'express';
import { HttpError, randomUUID, requireRole, requireUser, type User } from '../auth.ts';
import { all, get, run, tx } from '../db.ts';
import { existingPlanCount, QUALITIES, requestAiPlan, SIMPLE_MODEL, type AiPlan, type AiPlanRequest } from '../aiCoach.ts';
import { hasRunnTrainer } from '../subscription.ts';
import { chooseScheduleCount, PLAN_COUNTS, scheduleNumbers, WEEKDAYS_MON0 } from '../../src/lib/schedulePreferences.ts';
import { aiConfigured } from '../claude.ts';
import { getGoal } from '../runnerData.ts';
import { num, param, route, str } from './util.ts';
import { t } from '../i18n.ts';
import { todayLocal } from '../analytics/dates.ts';

export const aiCoachRouter = Router();
aiCoachRouter.use('/ai-coach', requireUser, requireRole('runner'));
aiCoachRouter.use('/runners/:id/ai-coach', requireUser, requireRole('runner'));

interface PlanRow {
  id: string;
  status: 'draft' | 'applied' | 'discarded';
  from_date: string;
  to_date: string;
  request: string;
  result: string;
  model: string;
  created_at: string;
  applied_at: string | null;
}

const toPlan = (r: PlanRow, runnerId: string) => ({
  id: r.id,
  status: r.status,
  from: r.from_date,
  to: r.to_date,
  request: { engine: 'ai', quality: 'mixed', ...(JSON.parse(r.request) as Partial<AiPlanRequest>) } as AiPlanRequest,
  engine: r.model === SIMPLE_MODEL ? 'simple' : 'ai',
  ...(JSON.parse(r.result) as AiPlan),
  model: r.model,
  createdAt: r.created_at,
  appliedAt: r.applied_at,
  replacesCount: r.status === 'draft' ? existingPlanCount(runnerId, r.from_date, r.to_date) : 0,
});

/** The runner themselves, with the Runn trainer subscription. A personal trainer owns the plan when there is one. */
function aiRunner(req: Request): User {
  const u = req.user!;
  if (param(req, 'id') !== u.id) throw new HttpError(403, t('You can only use your own Runn trainer.'));
  if (!hasRunnTrainer(u)) throw new HttpError(402, t('Plans from the Runn trainer need the subscription ({price} € a month).', { price: '8,90' }));
  if (u.coach_id) throw new HttpError(403, t('Your personal trainer writes your plan. The Runn trainer still gives you insights and daily advice.'));
  return u;
}

const generating = new Set<string>();

aiCoachRouter.get(
  '/runners/:id/ai-coach',
  route((req, res) => {
    const u = req.user!;
    if (param(req, 'id') !== u.id) throw new HttpError(403, t('You can only see your own AI coach.'));
    if (runnCoachAvailable(u)) {
      return res.json({
        enabled: false,
        configured: aiConfigured(),
        hasGoal: Boolean(getGoal(u.id)),
        generating: false,
        draft: null,
        current: null,
      });
    }
    const rows = all<PlanRow>(
      `SELECT * FROM ai_plans WHERE runner_id = ? AND status != 'discarded' ORDER BY created_at DESC LIMIT 5`,
      u.id,
    );
    const draft = rows.find((r) => r.status === 'draft');
    const current = rows.find((r) => r.status === 'applied');
    res.json({
      enabled: !runnCoachAvailable(u) && hasRunnTrainer(u) && !u.coach_id,
      configured: aiConfigured(),
      hasGoal: Boolean(getGoal(u.id)),
      generating: generating.has(u.id),
      draft: draft ? toPlan(draft, u.id) : null,
      current: current ? toPlan(current, u.id) : null,
    });
  }),
);

aiCoachRouter.post(
  '/runners/:id/ai-coach/plans',
  route(async (req, res) => {
    if (runnCoachAvailable(req.user!)) throw new HttpError(409, t('Use the RUNN coach to build your weekly plan.'));
    const runner = aiRunner(req);
    const request: AiPlanRequest = {
      engine: 'ai',
      quality: QUALITIES.includes(req.body?.quality) ? req.body.quality : 'mixed',
      weeks: num(req.body?.weeks, 'Weeks', { min: 1, max: 12 })!,
      daysPerWeek: num(req.body?.daysPerWeek, 'Training days', { min: 2, max: 7 })!,
      daysPerWeekOptions: scheduleNumbers(req.body?.daysPerWeekOptions,PLAN_COUNTS),
      longRunDay: num(req.body?.longRunDay, 'Long run day', { min: 0, max: 6, optional: true }),
      longRunDays: scheduleNumbers(req.body?.longRunDays,WEEKDAYS_MON0),
      notes: str(req.body?.notes, 'Note', { max: 500, optional: true }),
    };
    request.weeks = Math.round(request.weeks);
    request.daysPerWeek = Math.round(request.daysPerWeek);
    if(request.daysPerWeekOptions?.length&&request.daysPerWeek>=Math.min(...request.daysPerWeekOptions)){
      request.daysPerWeek=chooseScheduleCount(request.daysPerWeekOptions,request.daysPerWeek,request.daysPerWeek);
    }
    if(request.longRunDays!==undefined)request.longRunDay=request.longRunDays.length===1?request.longRunDays[0]:null;
    if (generating.has(runner.id)) throw new HttpError(409, t('The Runn trainer is already writing your plan.'));
    generating.add(runner.id);
    try {
      const { plan, from, to, model } = await requestAiPlan(runner, request);
      const id = randomUUID();
      tx(() => {
        run(`UPDATE ai_plans SET status = 'discarded' WHERE runner_id = ? AND status = 'draft'`, runner.id);
        run(
          `INSERT INTO ai_plans (id, runner_id, status, from_date, to_date, request, result, model, created_at) VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?)`,
          id,
          runner.id,
          from,
          to,
          JSON.stringify(request),
          JSON.stringify(plan),
          model,
          new Date().toISOString(),
        );
      });
      res.json({ draft: toPlan(get<PlanRow>('SELECT * FROM ai_plans WHERE id = ?', id)!, runner.id) });
    } finally {
      generating.delete(runner.id);
    }
  }),
);

function draftFor(req: Request, runner: User) {
  const row = get<PlanRow>('SELECT * FROM ai_plans WHERE id = ? AND runner_id = ?', param(req, 'planId'), runner.id);
  if (!row) throw new HttpError(404, t('That plan no longer exists.'));
  if (row.status !== 'draft') throw new HttpError(409, t('That plan was already applied or discarded.'));
  return row;
}

aiCoachRouter.post(
  '/runners/:id/ai-coach/plans/:planId/apply',
  route((req, res) => {
    if (runnCoachAvailable(req.user!)) throw new HttpError(409, t('Use the RUNN coach to build your weekly plan.'));
    const runner = aiRunner(req);
    const row = draftFor(req, runner);
    const plan = JSON.parse(row.result) as AiPlan;
    const timestamp = new Date();
    const now = timestamp.toISOString();
    const today = todayLocal(timestamp);
    const from = row.from_date > today ? row.from_date : today;
    const workouts = plan.workouts.filter((w) => w.date >= from && w.date <= row.to_date);
    if (!workouts.length) throw new HttpError(409, t('This draft has expired. Generate a new plan.'));
    tx(() => {
      run('DELETE FROM workouts WHERE runner_id = ? AND date >= ? AND date <= ?', runner.id, from, row.to_date);
      for (const w of workouts) {
        run(
          `INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          randomUUID(),
          runner.id,
          w.date,
          w.kind,
          w.title,
          w.distanceM ?? null,
          w.durationS ?? null,
          w.paceSPerKm ?? null,
          w.notes ?? null,
          now,
        );
      }
      run(`UPDATE ai_plans SET status = 'discarded' WHERE runner_id = ? AND status = 'applied'`, runner.id);
      run(`UPDATE ai_plans SET status = 'applied', applied_at = ?, from_date = ?, result = ? WHERE id = ?`, now, from, JSON.stringify({ ...plan, workouts }), row.id);
    });
    res.json({ applied: workouts.length, from, to: row.to_date });
  }),
);

aiCoachRouter.delete(
  '/runners/:id/ai-coach/plans/:planId',
  route((req, res) => {
    const runner = aiRunner(req);
    const row = draftFor(req, runner);
    run(`UPDATE ai_plans SET status = 'discarded' WHERE id = ?`, row.id);
    res.json({ ok: true });
  }),
);
