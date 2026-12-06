import { Router } from 'express';
import { requireRole, requireUser } from '../auth.ts';
import { getIntegration } from '../db.ts';
import { cleanAnswers, finishOnboarding, getProfile, saveAnswers, suggestions } from '../onboarding.ts';
import { route } from './util.ts';

// The new-runner wizard (#/welcome): read and save answers, and finish into the first plan.
export const onboardingRouter = Router();
onboardingRouter.use('/me/onboarding', requireUser, requireRole('runner'));

onboardingRouter.get(
  '/me/onboarding',
  route((req, res) => {
    const u = req.user!;
    res.json({
      profile: getProfile(u.id),
      suggestions: suggestions(u),
      connected: { garmin: Boolean(getIntegration(u.id, 'garmin')), strava: Boolean(getIntegration(u.id, 'strava')) },
    });
  }),
);

onboardingRouter.put(
  '/me/onboarding',
  route((req, res) => {
    res.json({ profile: saveAnswers(req.user!.id, cleanAnswers(req.body?.answers), Boolean(req.body?.dismissed)) });
  }),
);

onboardingRouter.post(
  '/me/onboarding/finish',
  route((req, res) => {
    res.json(finishOnboarding(req.user!, cleanAnswers(req.body?.answers)));
  }),
);
