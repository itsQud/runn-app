// Switching plans: the calendar header, "try it on", switching, and requests to the runner's trainer.
import { Router } from 'express';
import { HttpError, requireRole, requireUser, type User } from '../auth.ts';
import { runnCoachAvailable } from '../adaptiveCoach/access.ts';
import { aiConfigured } from '../claude.ts';
import { hasRunnTrainer } from '../subscription.ts';
import {
  answerRequest,
  applySwitch,
  cancelRequest,
  createRequest,
  discardPreview,
  enforceRequest,
  getPreview,
  planStatus,
  previewSwitch,
  trainerRequests,
  type StartChoice,
} from '../planSwitch.ts';
import { t } from '../i18n.ts';
import { param, route, str } from './util.ts';

export const planSwitchRouter = Router();

function assertSingleRunnCoach(user:User,runnerId:string){
  if(user.id===runnerId&&runnCoachAvailable(user))throw new HttpError(409,t('Use the RUNN coach to build your weekly plan.'));
}
planSwitchRouter.use('/runners/:id/plan', requireUser);
planSwitchRouter.use('/plan-requests', requireUser);
planSwitchRouter.use('/coach/plan-requests', requireUser);

planSwitchRouter.get(
  '/runners/:id/plan',
  route((req, res) => res.json(planStatus(req.user!, param(req, 'id')))),
);

planSwitchRouter.post(
  '/runners/:id/plan/preview',
  route(async (req, res) => {
    const u = req.user!;
    assertSingleRunnCoach(u,param(req,'id'));
    if (!aiConfigured()) throw new HttpError(503, t('The Runn trainer is not set up on this server.'));
    // A runner on their own needs the Runn trainer; with a personal trainer, the trainer approves the weeks.
    if (u.role === 'runner' && !u.coach_id && !hasRunnTrainer(u))
      throw new HttpError(402, t('Plans from the Runn trainer need the subscription ({price} € a month).', { price: '8,90' }));
    const planId = req.body?.planId == null || req.body.planId === '' ? null : str(req.body.planId, 'Plan', { max: 64 });
    const start: StartChoice = req.body?.start === 'tomorrow' ? 'tomorrow' : 'monday';
    res.json({ preview: await previewSwitch(u, param(req, 'id'), planId, start) });
  }),
);

planSwitchRouter.get(
  '/runners/:id/plan/preview/:draftId',
  route((req, res) => {assertSingleRunnCoach(req.user!,param(req,'id'));res.json({ preview: getPreview(req.user!, param(req, 'id'), param(req, 'draftId')) });}),
);

planSwitchRouter.delete(
  '/runners/:id/plan/preview/:draftId',
  route((req, res) => {
    assertSingleRunnCoach(req.user!,param(req,'id'));
    discardPreview(req.user!, param(req, 'id'), param(req, 'draftId'));
    res.json({ ok: true });
  }),
);

planSwitchRouter.post(
  '/runners/:id/plan/apply',
  route((req, res) => {assertSingleRunnCoach(req.user!,param(req,'id'));res.json(applySwitch(req.user!, param(req, 'id'), str(req.body?.draftId, 'Plan', { max: 64 })));}),
);

// ---------- Requests ----------

planSwitchRouter.post(
  '/plan-requests',
  requireRole('runner'),
  route((req, res) => res.json({ request: createRequest(req.user!, str(req.body?.draftId, 'Plan', { max: 64 }), str(req.body?.note, 'Note', { max: 500, optional: true })) })),
);

planSwitchRouter.get('/coach/plan-requests', requireRole('trainer'), route((req, res) => res.json({ requests: trainerRequests(req.user!) })));

planSwitchRouter.post(
  '/plan-requests/:requestId/approve',
  requireRole('trainer'),
  route((req, res) => res.json(answerRequest(req.user!, param(req, 'requestId'), { approve: true, workouts: req.body?.workouts }))),
);

planSwitchRouter.post(
  '/plan-requests/:requestId/decline',
  requireRole('trainer'),
  route((req, res) => res.json(answerRequest(req.user!, param(req, 'requestId'), { approve: false, reason: str(req.body?.reason, 'Reason', { max: 500 }) }))),
);

planSwitchRouter.post(
  '/plan-requests/:requestId/cancel',
  requireRole('runner'),
  route((req, res) => res.json({ request: cancelRequest(req.user!, param(req, 'requestId')) })),
);

planSwitchRouter.post(
  '/plan-requests/:requestId/enforce',
  requireRole('runner'),
  route((req, res) => res.json(enforceRequest(req.user!, param(req, 'requestId')))),
);
