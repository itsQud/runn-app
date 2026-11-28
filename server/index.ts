import express, { type NextFunction, type Request, type Response } from 'express';
import { HttpError } from './auth.ts';
import { GarminAuthError } from './garmin/auth.ts';
import { migrateLegacyAppSettings } from './legacy.ts';
import { authRouter } from './routes/auth.ts';
import { integrationsRouter, mcpRouter } from './routes/integrations.ts';
import { runnersRouter } from './routes/runners.ts';
import { aiCoachRouter } from './routes/aiCoach.ts';
import { langMiddleware, t } from './i18n.ts';

try {
  process.loadEnvFile('.env.local');
} catch {
  // optional
}

const PORT = Number(process.env.API_PORT ?? 8787);
// Public address of the web app (Vite proxies /api and /mcp here in development).
const APP_ORIGIN = process.env.APP_ORIGIN ?? 'http://localhost:5173';

migrateLegacyAppSettings();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '200kb' }));
app.use(langMiddleware);

app.use('/api', authRouter);
app.use('/api', integrationsRouter(APP_ORIGIN));
app.use('/api', runnersRouter);
app.use('/api', aiCoachRouter);
app.use(mcpRouter);

app.use('/api', (_req, res) => res.status(404).json({ error: t('Not found.') }));

// Plain errors from lower layers that are meant for the user (kept in English in code, translated here).
const USER_ERRORS = [
  'Strava is not set up yet.',
  'Strava is not connected.',
  'Garmin is not connected.',
  'Strava rejected the app credentials or the sign-in code.',
  'The race needs to be at least two weeks away to build a plan.',
];

app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  void next;
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof GarminAuthError) return res.status(400).json({ error: err.message });
  if (err instanceof Error && USER_ERRORS.includes(err.message)) return res.status(400).json({ error: t(err.message) });
  console.error(err);
  res.status(500).json({ error: t('Something went wrong on the server. Please try again.') });
});

app.listen(PORT, () => console.log(`API listening on http://localhost:${PORT}`));
