import { Router, type Request } from 'express';
import { HttpError, isAdmin, requireAdmin, requireRole, requireUser } from '../auth.ts';
import {
  canAuthorPlans,
  approvePlan,
  balancedStyle,
  catalog,
  choosePlan,
  createPlan,
  daysOnPlan,
  defaultStyle,
  deletePlan,
  getPlan,
  listAllPlans,
  listMyPlans,
  ratePlan,
  RATING_AFTER_DAYS,
  rejectPlan,
  setPlanHidden,
  submitPlan,
  updatePlan,
  type Plan,
} from '../plans.ts';
import { cleanTestRunner, previewPlan } from '../planPreview.ts';
import { aiConfigured } from '../claude.ts';
import { getGoal } from '../runnerData.ts';
import { levelInfo } from '../runnerLevel.ts';
import { get } from '../db.ts';
import { t } from '../i18n.ts';
import { param, route, str } from './util.ts';

export const plansRouter = Router();
plansRouter.use('/plans', requireUser);

const forEditor = (p: Plan) => p;

/** Catalog: approved plans, with ratings and whether each fits the runner's goal. */
plansRouter.get(
  '/plans',
  route((req, res) => {
    const u = req.user!;
    // A trainer looking for a plan for one of their runners: goal fit is the runner's.
    const forRunner = u.role === 'trainer' && typeof req.query.runner === 'string' ? get<{ id: string }>('SELECT id FROM users WHERE id = ? AND coach_id = ?', req.query.runner, u.id)?.id : undefined;
    const goal = u.role === 'runner' ? getGoal(u.id) : forRunner ? getGoal(forRunner) : undefined;
    const current = get<{ plan_id: string | null }>('SELECT plan_id FROM users WHERE id = ?', forRunner ?? u.id)?.plan_id ?? null;
    const days = u.role === 'runner' ? daysOnPlan(u.id) : null;
    res.json({
      plans: catalog(u, goal?.distanceM ?? null),
      balanced: balancedStyle(),
      currentPlanId: current,
      canRate: current != null && days != null && days >= RATING_AFTER_DAYS,
      rateAfterDays: RATING_AFTER_DAYS,
      hasGoal: Boolean(goal),
    });
  }),
);

plansRouter.get('/plans/defaults', route((_req, res) => res.json({ style: defaultStyle() })));
plansRouter.get('/plans/mine', route((req, res) => res.json({ plans: listMyPlans(req.user!).map(forEditor), aiConfigured: aiConfigured() })));

plansRouter.get(
  '/plans/:planId',
  route((req, res) => {
    const p = getPlan(param(req, 'planId'));
    const u = req.user!;
    if (!p || (p.authorId !== u.id && !isAdmin(u) && (!p.live || p.hidden))) throw new HttpError(404, t('That plan no longer exists.'));
    // Runners who don't own it only see the approved copy.
    if (p.authorId !== u.id && !isAdmin(u)) return res.json({ plan: { ...p, style: p.live, status: 'approved', reviewNote: null } });
    res.json({ plan: forEditor(p), aiConfigured: aiConfigured() });
  }),
);

plansRouter.post('/plans', route((req, res) => res.json({ plan: createPlan(req.user!, req.body?.style) })));
plansRouter.put('/plans/:planId', route((req, res) => res.json({ plan: updatePlan(req.user!, param(req, 'planId'), req.body?.style) })));
plansRouter.post('/plans/:planId/submit', route((req, res) => res.json({ plan: submitPlan(req.user!, param(req, 'planId')) })));
plansRouter.delete(
  '/plans/:planId',
  route((req, res) => {
    deletePlan(req.user!, param(req, 'planId'));
    res.json({ ok: true });
  }),
);

// Sample preview: 4 weeks for a test runner, from the settings in the form (not saved).
const previewing = new Set<string>();
plansRouter.post(
  '/plans/preview',
  route(async (req, res) => {
    const u = req.user!;
    if (!canAuthorPlans(u)) throw new HttpError(403, t('Only trainers can create plans.'));
    if (!aiConfigured()) throw new HttpError(503, t('Writing plans is not set up on this server.'));
    if (previewing.has(u.id)) throw new HttpError(409, t('A preview is already being written. Give it a moment.'));
    const runner = cleanTestRunner(req.body?.runner);
    previewing.add(u.id);
    try {
      res.json({ preview: await previewPlan(u, req.body?.style, runner) });
    } finally {
      previewing.delete(u.id);
    }
  }),
);

// The runner's choice: a catalog plan, or null for the Runn trainer's balanced default.
plansRouter.put(
  '/me/plan',
  requireUser,
  requireRole('runner'),
  route((req, res) => {
    const id = req.body?.planId == null || req.body.planId === '' ? null : str(req.body.planId, 'Plan', { max: 64 });
    choosePlan(req.user!, id);
    res.json({ ok: true, planId: id });
  }),
);

plansRouter.post(
  '/plans/:planId/rating',
  requireRole('runner'),
  route((req, res) => {
    const u = req.user!;
    res.json({ rating: ratePlan(u, param(req, 'planId'), Number(req.body?.stars), levelInfo(u.id).level) });
  }),
);

// ---------- Admin review ----------

const adminPlan = (req: Request) => param(req, 'planId');
plansRouter.get('/admin/plans', requireUser, requireAdmin, route((_req, res) => res.json({ plans: listAllPlans() })));
plansRouter.post('/admin/plans/:planId/approve', requireUser, requireAdmin, route((req, res) => res.json({ plan: approvePlan(adminPlan(req)) })));
plansRouter.post(
  '/admin/plans/:planId/reject',
  requireUser,
  requireAdmin,
  route((req, res) => res.json({ plan: rejectPlan(adminPlan(req), str(req.body?.note, 'Note', { max: 500, optional: true })) })),
);
plansRouter.post(
  '/admin/plans/:planId/hidden',
  requireUser,
  requireAdmin,
  route((req, res) => res.json({ plan: setPlanHidden(adminPlan(req), req.body?.hidden === true) })),
);
