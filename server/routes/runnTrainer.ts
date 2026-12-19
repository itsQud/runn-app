import { adaptiveCoachAllowed } from '../adaptiveCoach/access.ts';
import express, { Router, type Request } from 'express';
import { assertRunnerAccess, HttpError, requireRole, requireUser, type User } from '../auth.ts';
import { get, getIntegration } from '../db.ts';
import { pushToGarmin } from '../garmin/workouts.ts';
import { IMAGE_DIR, recentRecipes } from '../nutrition.ts';
import { join } from 'node:path';
import { todayLocal } from '../analytics/dates.ts';
import {
  activityInsight,
  applyRecommendation,
  cachedActivityInsight,
  cachedCalendarInsight,
  calendarInsight,
  dailyRecommendation,
  dismissRecommendation,
  getRecommendation,
  undoRecommendation,
} from '../runnTrainer.ts';
import {
  billingMode,
  billingPortalUrl,
  cancelTestSubscription,
  checkoutUrl,
  startTrial,
  trialAvailable,
  handleStripeEvent,
  leaveRunnTrainer,
  rejoinRunnTrainer,
  hasRunnTrainer,
  requireRunnTrainer,
  startTestSubscription,
  subscriptionInfo,
  verifyStripeSignature,
} from '../subscription.ts';
import { aiConfigured } from '../claude.ts';
import { param, route } from './util.ts';
import { t } from '../i18n.ts';

/** Stripe calls this with the raw body; mount before express.json(). */
export function stripeWebhookRouter() {
  const router = Router();
  router.post(
    '/stripe/webhook',
    express.raw({ type: 'application/json', limit: '1mb' }),
    route((req, res) => {
      const secret = process.env.STRIPE_WEBHOOK_SECRET;
      if (!secret) throw new HttpError(503, 'Webhook secret not configured.');
      if (!verifyStripeSignature(req.body as Buffer, req.header('stripe-signature'), secret)) throw new HttpError(400, 'Bad signature.');
      handleStripeEvent(JSON.parse((req.body as Buffer).toString('utf8')));
      res.json({ received: true });
    }),
  );
  return router;
}

export function runnTrainerRouter(appOrigin: string) {
  const router = Router();

  // ---------- Subscription (the runner themselves) ----------

  router.get(
    '/me/subscription',
    requireUser,
    requireRole('runner'),
    route((req, res) => res.json({ ...subscriptionInfo(req.user!), configured: aiConfigured() })),
  );
  router.post(
    '/me/subscription/checkout',
    requireUser,
    requireRole('runner'),
    route(async (req, res) => {
      if (hasRunnTrainer(req.user!)) throw new HttpError(409, t('You already have the Runn trainer.'));
      // New runners start with the free month; paying comes after it.
      if (trialAvailable(req.user!)) {
        startTrial(req.user!);
        return res.json({ activated: true, trial: true });
      }
      if (billingMode() === 'test') {
        startTestSubscription(req.user!);
        return res.json({ activated: true, test: true });
      }
      res.json({ url: await checkoutUrl(req.user!, appOrigin) });
    }),
  );
  router.post(
    '/me/runn-trainer/leave',
    requireUser,
    requireRole('runner'),
    route((req, res) => {
      const user = req.user!;
      const paid = subscriptionInfo(user).provider === 'stripe' && hasRunnTrainer(user);
      const { removed } = leaveRunnTrainer(user, { clearPlan: req.body?.clearPlan !== false, today: todayLocal() });
      // Take the removed sessions off the watch too (in the background).
      if (removed && !adaptiveCoachAllowed(user) && getIntegration(user.id, 'garmin')) pushToGarmin(user.id).catch((err) => console.error('[leave] garmin', err instanceof Error ? err.message : err));
      res.json({ left: true, removed, cancelPaymentUrl: paid ? '/api/me/subscription/cancel' : null });
    }),
  );
  router.post(
    '/me/runn-trainer/rejoin',
    requireUser,
    requireRole('runner'),
    route((req, res) => {
      rejoinRunnTrainer(req.user!.id);
      res.json({ ok: true });
    }),
  );
  router.post(
    '/me/subscription/cancel',
    requireUser,
    requireRole('runner'),
    route(async (req, res) => {
      if (billingMode() === 'stripe') return res.json({ url: await billingPortalUrl(req.user!, appOrigin) });
      cancelTestSubscription(req.user!);
      res.json({ canceled: true });
    }),
  );

  // ---------- Activity insights ----------

  const subscribedRunner = (req: Request): User => {
    const runner = assertRunnerAccess(req.user!, param(req, 'id'));
    requireRunnTrainer(runner);
    return runner;
  };

  router.get(
    '/runners/:id/activities/:activityId/insight',
    requireUser,
    route((req, res) => {
      const runner = assertRunnerAccess(req.user!, param(req, 'id'));
      res.json({ active: hasRunnTrainer(runner), insight: hasRunnTrainer(runner) ? cachedActivityInsight(param(req, 'activityId')) : null });
    }),
  );
  router.post(
    '/runners/:id/activities/:activityId/insight',
    requireUser,
    route(async (req, res) => {
      const runner = subscribedRunner(req);
      res.json({ active: true, insight: await activityInsight(runner, param(req, 'activityId'), Boolean(req.body?.refresh)) });
    }),
  );

  // ---------- Daily recommendation ----------

  router.get(
    '/runners/:id/daily',
    requireUser,
    route(async (req, res) => {
      const runner = assertRunnerAccess(req.user!, param(req, 'id'));
      if (adaptiveCoachAllowed(runner)) return res.json({ active: false, autoMode: false, recommendation: null });
      const active = hasRunnTrainer(runner);
      const autoMode = Boolean(get<{ auto_mode: number }>('SELECT auto_mode FROM users WHERE id = ?', runner.id)?.auto_mode);
      if (!active) return res.json({ active, autoMode, recommendation: null });
      // Written by the daily update (or the Sync button); opening the app only reads it.
      res.json({ active, autoMode, recommendation: getRecommendation(runner.id), error: null });
    }),
  );
  router.post(
    '/runners/:id/daily/refresh',
    requireUser,
    route(async (req, res) => {
      const runner = subscribedRunner(req);
      if (req.user!.id !== runner.id) throw new HttpError(403, t('Only the runner can ask for a new recommendation.'));
      res.json({ recommendation: await dailyRecommendation(runner, { force: true }) });
    }),
  );
  router.post(
    '/runners/:id/daily/:action',
    requireUser,
    route((req, res) => {
      const runner = subscribedRunner(req);
      const action = param(req, 'action');
      if (adaptiveCoachAllowed(runner) && action !== 'undo') throw new HttpError(409, t('Open the adaptive coach in Calendar.'));
      const self = req.user!.id === runner.id;
      const today = todayLocal();
      if (action === 'apply' && self) applyRecommendation(runner.id, today, 'applied');
      else if (action === 'dismiss' && self) dismissRecommendation(runner.id, today);
      else if (action === 'undo') undoRecommendation(runner.id, today); // runner or their trainer
      else throw new HttpError(403, t('Only the runner can do that.'));
      res.json({ recommendation: getRecommendation(runner.id, today) });
    }),
  );

  // ---------- Nutrition ----------

  router.get(
    '/runners/:id/nutrition',
    requireUser,
    route((req, res) => {
      const runner = assertRunnerAccess(req.user!, param(req, 'id'));
      if (!hasRunnTrainer(runner)) return res.json({ active: false, today: null, recipes: [] });
      const recipes = recentRecipes(runner.id);
      res.json({ active: true, today: recipes.find((r) => r.date === todayLocal()) ?? null, recipes });
    }),
  );
  // Dish photos: random file names, so they can be served without signing in (e.g. in <img>).
  router.get('/nutrition/images/:file', (req, res) => {
    const file = String(req.params.file);
    if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(file)) return res.status(404).end();
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(join(IMAGE_DIR, file), (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  });

  // ---------- Calendar insights ----------

  router.get(
    '/runners/:id/calendar-insight',
    requireUser,
    route(async (req, res) => {
      const runner = assertRunnerAccess(req.user!, param(req, 'id'));
      if (adaptiveCoachAllowed(runner) || !hasRunnTrainer(runner)) return res.json({ active: false, insight: null });
      let insight = cachedCalendarInsight(runner);
      let error: string | null = null;
      if (!insight) {
        try {
          insight = await calendarInsight(runner);
        } catch (err) {
          error = err instanceof HttpError ? err.message : t('The Runn trainer is not available right now. Try again later.');
        }
      }
      res.json({ active: true, insight, error });
    }),
  );
  router.post(
    '/runners/:id/calendar-insight',
    requireUser,
    route(async (req, res) => {
      const runner = subscribedRunner(req);
      if (adaptiveCoachAllowed(runner)) return res.json({ active: false, insight: null });
      res.json({ active: true, insight: await calendarInsight(runner, true) });
    }),
  );

  return router;
}

