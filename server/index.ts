import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { HttpError } from './auth.ts';
import { GarminAuthError } from './garmin/auth.ts';
import { migrateLegacyAppSettings } from './legacy.ts';
import { authRouter } from './routes/auth.ts';
import { adminRouter } from './routes/admin.ts';
import { onboardingRouter } from './routes/onboarding.ts';
import { translationsRouter } from './routes/translations.ts';
import { applyServerOverrides } from './translations.ts';
import { integrationsRouter, mcpRouter } from './routes/integrations.ts';
import { suuntoWebhookRouter } from './suuntoWebhook.ts';
import { runnersRouter } from './routes/runners.ts';
import { aiCoachRouter } from './routes/aiCoach.ts';
import { adaptiveCoachRouter } from './routes/adaptiveCoach.ts';
import { recordingsRouter } from './routes/recordings.ts';
import { plansRouter } from './routes/plans.ts';
import { planSwitchRouter } from './routes/planSwitch.ts';
import { startPlanRequestJobs } from './planSwitch.ts';
import { oauthRouter } from './routes/oauth.ts';
import { calendarFeedPublicRouter, calendarFeedRouter } from './routes/calendarFeed.ts';
import { langMiddleware, t } from './i18n.ts';
import { runnTrainerRouter, stripeWebhookRouter } from './routes/runnTrainer.ts';
import { startDailyUpdate } from './dailyUpdate.ts';
import { startNutritionQueue } from './nutrition.ts';
import { aiConfigured } from './claude.ts';
import { startBackups } from './backup.ts';
import { ensureDemoAccounts } from './seed.ts';
import { adjustPendingFlags } from './availabilityPlan.ts';
import { versionLabel } from './version.ts';
import { ensureAdaptivePlan, migrateRunnersToAdaptivePlan } from './adaptivePlan.ts';

try {
  process.loadEnvFile('.env.local');
} catch {
  // optional
}

// Hosting platforms set PORT; locally the API runs on 8787 behind Vite.
const PORT = Number((process.env.NODE_ENV === 'production' ? process.env.PORT : undefined) ?? process.env.API_PORT ?? 8787);
// Public address of the web app (Vite proxies /api and /mcp here in development).
const APP_ORIGIN = process.env.APP_ORIGIN ?? 'http://localhost:5173';

migrateLegacyAppSettings();

const app = express();
app.disable('x-powered-by');
// Behind the host's HTTPS proxy: trust it so secure cookies and req.protocol work.
app.set('trust proxy', 1);
// Security headers: HTTPS only from now on (production), no sniffing, no framing by other sites,
// no full URLs leaked to other sites, and nothing from the API kept in caches.
app.use((req, res, next) => {
  if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});
// Stripe needs the raw body to check its signature, so it comes before the JSON parser.
app.use('/api', stripeWebhookRouter());
// Suunto signs its notifications over the raw body too.
app.use('/api', suuntoWebhookRouter());
// GPS uploads have a bounded, authenticated JSON parser scoped to this route.
app.use('/api/recordings', langMiddleware, recordingsRouter);
app.use(express.json({ limit: '200kb' }));
app.use(langMiddleware);

app.use('/api', authRouter);
app.use('/api', adminRouter);
app.use('/api', onboardingRouter);
app.use('/api', translationsRouter);
app.use('/api', oauthRouter(APP_ORIGIN));
// Public calendar feed (secret link) must come before routers that require a signed-in user.
app.use('/api', calendarFeedPublicRouter(APP_ORIGIN));
app.use('/api', calendarFeedRouter(APP_ORIGIN));
app.use('/api', integrationsRouter(APP_ORIGIN));
app.use('/api', runnersRouter);
app.use('/api', aiCoachRouter);
app.use('/api', planSwitchRouter);
app.use('/api', adaptiveCoachRouter);
app.use('/api', plansRouter);
app.use('/api', runnTrainerRouter(APP_ORIGIN));
app.use(mcpRouter);

app.use('/api', (_req, res) => res.status(404).json({ error: t('Not found.') }));

// Production: the built web app (npm run build → dist/). Hashed assets are cached for a year;
// index.html never, so a new deploy shows up right away. The app uses #/ routes, so "/" is enough.
const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (existsSync(join(DIST, 'index.html'))) {
  app.use('/assets', express.static(join(DIST, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(DIST, { index: false, maxAge: '1h', extensions: ['html'] })); // /privacy → privacy.html
  app.get(/^\/(?!api\/|mcp).*/, (_req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.sendFile(join(DIST, 'index.html'));
  });
}

// Plain errors from lower layers that are meant for the user (kept in English in code, translated here).
const USER_ERRORS = [
  'Strava is not set up yet.',
  'Strava is not connected.',
  'Garmin is not connected.',
  'Strava rejected the app credentials or the sign-in code.',
  'Suunto is not set up yet.',
  'Suunto is not connected.',
  'The race needs to be at least two weeks away to build a plan.',
];

app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  void next;
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof GarminAuthError) {
    console.warn('[garmin]', err.message);
    return res.status(400).json({ error: err.message });
  }
  if (err instanceof Error && USER_ERRORS.includes(err.message)) return res.status(400).json({ error: t(err.message) });
  console.error(err);
  res.status(500).json({ error: t('Something went wrong on the server. Please try again.') });
});

if (!process.env.ANTHROPIC_API_KEY) {
  console.warn(
    aiConfigured()
      ? '[runn-trainer] Using the Anthropic key saved by an earlier version. Move it to ANTHROPIC_API_KEY in .env.local.'
      : '[runn-trainer] ANTHROPIC_API_KEY is not set: Runn trainer features will answer "not available".',
  );
}
applyServerOverrides();
ensureDemoAccounts();
migrateRunnersToAdaptivePlan();
ensureAdaptivePlan();
adjustPendingFlags();
startDailyUpdate();
startPlanRequestJobs();
startNutritionQueue();
startBackups();

app.listen(PORT, () => console.log(`Runn ${versionLabel()} listening on port ${PORT}${process.env.NODE_ENV === 'production' ? ` (${APP_ORIGIN})` : ''}`));
