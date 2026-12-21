import { runnCoachAvailable } from '../adaptiveCoach/access.ts';
import { Router } from 'express';
import { HttpError, requireRole, requireUser } from '../auth.ts';
import { getIntegration } from '../db.ts';
import { cleanAnswers, finishOnboarding, getProfile, planRequestFromAnswers, saveAnswers, suggestions } from '../onboarding.ts';
import { levelInfo } from '../runnerLevel.ts';
import { t } from '../i18n.ts';
import { route } from './util.ts';

function answersFor(user: Parameters<typeof runnCoachAvailable>[0], input: unknown) {
  const answers=cleanAnswers(input);
  if(runnCoachAvailable(user)) delete answers.injury; // Use the separate opt-in check-in instead.
  return answers;
}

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
    res.json({ profile: saveAnswers(req.user!.id, answersFor(req.user!,req.body?.answers), Boolean(req.body?.dismissed)) });
  }),
);

onboardingRouter.post(
  '/me/onboarding/finish',
  route((req, res) => {
    res.json(finishOnboarding(req.user!, answersFor(req.user!,req.body?.answers)));
  }),
);

// "Build plan" in the calendar: the same first-plan settings as at the end of the wizard, from the
// saved answers and the runner's current level.
onboardingRouter.get(
  '/me/onboarding/plan-request',
  route((req, res) => {
    const u = req.user!;
    if (runnCoachAvailable(u)) throw new HttpError(409, t('Use the RUNN coach to build your weekly plan.'));
    const p = getProfile(u.id);
    if (!p?.completedAt) throw new HttpError(409, t('Answer a few questions first, then the Runn trainer can write your plan.'));
    res.json({ request: planRequestFromAnswers(p.answers, levelInfo(u.id).level) });
  }),
);
