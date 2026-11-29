import { Router, type Request } from 'express';
import { assertRunnerAccess, HttpError, requireUser, USER_COLUMNS, type User } from '../auth.ts';
import { get, run } from '../db.ts';
import { asLang, t, withLang } from '../i18n.ts';
import { buildIcs, feedWindow } from '../calendarFeed.ts';
import { randomToken } from '../oauth.ts';
import { getWorkouts } from '../runnerData.ts';
import { param, route } from './util.ts';

/** Public: the calendar app fetches the plan with the secret token (no cookie). */
export function calendarFeedPublicRouter(appOrigin: string) {
  const router = Router();
  router.get(
    '/calendar/:file',
    route((req, res) => {
      const token = param(req, 'file').replace(/\.ics$/, '');
      const runner = token.length >= 20 ? get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE calendar_token = ? AND role = 'runner'`, token) : undefined;
      if (!runner) throw new HttpError(404, t('Not found.'));
      const { from, to } = feedWindow();
      const ics = withLang(asLang(runner.language) ?? 'lt', () =>
        buildIcs({ calendarName: t('Runn · {name}’s training plan', { name: runner.name }), workouts: getWorkouts(runner.id, from, to), appUrl: `${appOrigin}/#/calendar` }),
      );
      res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, no-cache', 'Content-Disposition': 'inline; filename="runn.ics"' });
      res.send(ics);
    }),
  );
  return router;
}

/** Signed-in runner: get, renew or turn off their private calendar link. */
export function calendarFeedRouter(appOrigin: string) {
  const router = Router();
  const self = (req: Request) => {
    const runner = assertRunnerAccess(req.user!, param(req, 'id'));
    if (req.user!.id !== runner.id) throw new HttpError(403, t('Only the runner can manage their calendar link.'));
    return runner;
  };
  const links = (token: string | null) => {
    if (!token) return { enabled: false };
    const url = `${appOrigin}/api/calendar/${token}.ics`;
    return {
      enabled: true,
      url,
      webcalUrl: url.replace(/^https?:/, 'webcal:'),
      googleUrl: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(url.replace(/^https?:/, 'webcal:'))}`,
      publiclyReachable: !/\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(appOrigin),
    };
  };
  const tokenOf = (id: string) => get<{ calendar_token: string | null }>('SELECT calendar_token FROM users WHERE id = ?', id)?.calendar_token ?? null;

  router.get(
    '/runners/:id/calendar-feed',
    requireUser,
    route((req, res) => res.json(links(tokenOf(self(req).id)))),
  );
  router.post(
    '/runners/:id/calendar-feed',
    requireUser,
    route((req, res) => {
      const runner = self(req);
      // Creating it again replaces the link: the old one stops working (use this if it leaked).
      run('UPDATE users SET calendar_token = ? WHERE id = ?', randomToken(24), runner.id);
      res.json(links(tokenOf(runner.id)));
    }),
  );
  router.delete(
    '/runners/:id/calendar-feed',
    requireUser,
    route((req, res) => {
      run('UPDATE users SET calendar_token = NULL WHERE id = ?', self(req).id);
      res.json(links(null));
    }),
  );
  return router;
}
