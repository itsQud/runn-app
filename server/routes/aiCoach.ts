import { Router, type Request } from 'express';
import { HttpError, randomUUID, requireRole, requireUser, type User } from '../auth.ts';
import { all, get, run, tx } from '../db.ts';
import { AI_PRICE, aiKeyStatus, buildSimplePlan, existingPlanCount, QUALITIES, removeAiKey, requestAiPlan, saveAiKey, SIMPLE_MODEL, type AiPlan, type AiPlanRequest } from '../aiCoach.ts';
import { getGoal } from '../runnerData.ts';
import { num, param, route, str } from './util.ts';
import { t } from '../i18n.ts';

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

/** Only the runner themselves, with the AI coach switched on and no human trainer. */
function aiRunner(req: Request): User {
  const u = req.user!;
  if (param(req, 'id') !== u.id) throw new HttpError(403, t('You can only use your own AI coach.'));
  if (u.coach_id) throw new HttpError(403, t('Your trainer manages your plan. Leave your trainer to use the AI coach.'));
  if (!u.ai_coach) throw new HttpError(400, t('Turn on the Runn coach in Settings first.'));
  return u;
}

const generating = new Set<string>();

aiCoachRouter.get(
  '/ai-coach/status',
  route((_req, res) => res.json({ ...aiKeyStatus(), aiPrice: { low: AI_PRICE.typicalLowUsd, high: AI_PRICE.typicalHighUsd } })),
);

aiCoachRouter.put(
  '/ai-coach/key',
  route(async (req, res) => {
    const key = str(req.body?.apiKey, 'API key', { max: 300 });
    if (!key.startsWith('sk-ant-')) throw new HttpError(400, t('Anthropic API keys start with “sk-ant-”.'));
    await saveAiKey(key);
    res.json(aiKeyStatus());
  }),
);

aiCoachRouter.delete(
  '/ai-coach/key',
  route((_req, res) => {
    removeAiKey();
    res.json(aiKeyStatus());
  }),
);

aiCoachRouter.get(
  '/runners/:id/ai-coach',
  route((req, res) => {
    const u = req.user!;
    if (param(req, 'id') !== u.id) throw new HttpError(403, t('You can only see your own AI coach.'));
    const rows = all<PlanRow>(
      `SELECT * FROM ai_plans WHERE runner_id = ? AND status != 'discarded' ORDER BY created_at DESC LIMIT 5`,
      u.id,
    );
    const draft = rows.find((r) => r.status === 'draft');
    const current = rows.find((r) => r.status === 'applied');
    res.json({
      enabled: Boolean(u.ai_coach) && !u.coach_id,
      ...aiKeyStatus(),
      aiPrice: { low: AI_PRICE.typicalLowUsd, high: AI_PRICE.typicalHighUsd },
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
    const runner = aiRunner(req);
    const request: AiPlanRequest = {
      engine: req.body?.engine === 'ai' ? 'ai' : 'simple',
      quality: QUALITIES.includes(req.body?.quality) ? req.body.quality : 'mixed',
      weeks: num(req.body?.weeks, 'Weeks', { min: 1, max: 12 })!,
      daysPerWeek: num(req.body?.daysPerWeek, 'Training days', { min: 2, max: 7 })!,
      longRunDay: num(req.body?.longRunDay, 'Long run day', { min: 0, max: 6, optional: true }),
      notes: str(req.body?.notes, 'Note', { max: 500, optional: true }),
    };
    request.weeks = Math.round(request.weeks);
    request.daysPerWeek = Math.round(request.daysPerWeek);
    if (request.engine === 'ai' && generating.has(runner.id)) throw new HttpError(409, t('Your AI coach is already writing a plan.'));
    if (request.engine === 'ai') generating.add(runner.id);
    try {
      const { plan, from, to, model } = request.engine === 'ai' ? await requestAiPlan(runner, request) : buildSimplePlan(runner, request);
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
    const runner = aiRunner(req);
    const row = draftFor(req, runner);
    const plan = JSON.parse(row.result) as AiPlan;
    const now = new Date().toISOString();
    tx(() => {
      run('DELETE FROM workouts WHERE runner_id = ? AND date >= ? AND date <= ?', runner.id, row.from_date, row.to_date);
      for (const w of plan.workouts) {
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
      run(`UPDATE ai_plans SET status = 'applied', applied_at = ? WHERE id = ?`, now, row.id);
    });
    res.json({ applied: plan.workouts.length, from: row.from_date, to: row.to_date });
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
