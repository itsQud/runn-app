import express, { Router, type Request } from 'express';
import { assertRunnerAccess, HttpError, requireRole, requireUser, USER_COLUMNS, type User } from '../auth.ts';
import { get } from '../db.ts';
import { syncActivities } from '../activities.ts';
import { getIntegration } from '../db.ts';
import { todayLocal } from '../analytics/dates.ts';
import {
  activityInsight,
  applyRecommendation,
  autoModeRunners,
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
  hasRunnTrainer,
  requireRunnTrainer,
  startTestSubscription,
  subscriptionInfo,
  verifyStripeSignature,
} from '../subscription.ts';
import { aiConfigured } from '../claude.ts';
import { param, route } from './util.ts';
import { asLang, t, withLang } from '../i18n.ts';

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
      const active = hasRunnTrainer(runner);
      const autoMode = Boolean(get<{ auto_mode: number }>('SELECT auto_mode FROM users WHERE id = ?', runner.id)?.auto_mode);
      if (!active) return res.json({ active, autoMode, recommendation: null });
      // The runner opening the app writes today's recommendation; the trainer sees what exists.
      let recommendation = getRecommendation(runner.id);
      let error: string | null = null;
      if (!recommendation && req.user!.id === runner.id) {
        try {
          recommendation = await dailyRecommendation(runner);
        } catch (err) {
          error = err instanceof HttpError ? err.message : t('The Runn trainer is not available right now. Try again later.');
        }
      }
      res.json({ active, autoMode, recommendation, error });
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
      const self = req.user!.id === runner.id;
      const today = todayLocal();
      if (action === 'apply' && self) applyRecommendation(runner.id, today, 'applied');
      else if (action === 'dismiss' && self) dismissRecommendation(runner.id, today);
      else if (action === 'undo') undoRecommendation(runner.id, today); // runner or their trainer
      else throw new HttpError(403, t('Only the runner can do that.'));
      res.json({ recommendation: getRecommendation(runner.id, today) });
    }),
  );

  // ---------- Calendar insights ----------

  router.get(
    '/runners/:id/calendar-insight',
    requireUser,
    route(async (req, res) => {
      const runner = assertRunnerAccess(req.user!, param(req, 'id'));
      if (!hasRunnTrainer(runner)) return res.json({ active: false, insight: null });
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
      res.json({ active: true, insight: await calendarInsight(runner, true) });
    }),
  );

  return router;
}

/**
 * Auto mode, every 20 minutes between 6:00 and 12:00 server time: refresh the runner's Garmin
 * data if it's older than an hour, then write (and apply) today's recommendation once.
 */
export function startMorningJob() {
  const tick = async () => {
    const hour = new Date().getHours();
    if (hour < 6 || hour >= 12) return;
    for (const runner of autoModeRunners()) {
      if (!hasRunnTrainer(runner) || getRecommendation(runner.id)) continue;
      try {
        const fresh = get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, runner.id)!;
        const stale = !fresh.last_sync_at || Date.now() - Date.parse(fresh.last_sync_at) > 3600_000;
        if (stale && getIntegration(runner.id, 'garmin')) await syncActivities(runner.id);
        // Wait for last night's data until 9:00; after that, decide with what there is.
        const hasNight = Boolean(get('SELECT 1 FROM wellness WHERE user_id = ? AND date = ?', runner.id, todayLocal()));
        if (!hasNight && hour < 9) continue;
        await withLang(asLang(fresh.language) ?? 'lt', () => dailyRecommendation(fresh));
      } catch (err) {
        console.error('[auto-mode]', runner.id, err instanceof Error ? err.message : err);
      }
    }
  };
  setInterval(() => void tick(), 20 * 60 * 1000).unref();
  setTimeout(() => void tick(), 30_000).unref();
}
