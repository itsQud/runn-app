import { cancelRequestsForRunner } from '../planSwitch.ts';
import { levelInfo, LEVELS, setLevel } from '../runnerLevel.ts';
import { hiddenSections } from '../admin.ts';
import { getProfile } from '../onboarding.ts';

const profileState = (id: string) => {
  const p = getProfile(id);
  return { completed: Boolean(p?.completedAt), dismissed: Boolean(p?.dismissedAt), started: Boolean(p) };
};
import { randomBytes } from 'node:crypto';
import { Router, type Request } from 'express';
import {
  createSession,
  hashPassword,
  destroySession,
  HttpError,
  newInviteCode,
  publicUser,
  requireRole,
  requireUser,
  USER_COLUMNS,
  verifyPassword,
  type User,
} from '../auth.ts';
import { get, run } from '../db.ts';
import { authAttempts, loginFailures } from '../rateLimit.ts';
import { createAccount } from '../accounts.ts';
import { num, route, str } from './util.ts';
import { asLang, currentLang, t } from '../i18n.ts';
import { runnCoachAvailable } from '../adaptiveCoach/access.ts';
import { stillPaying, subscriptionInfo } from '../subscription.ts';
import { setPlanEmails, unsubscribe, wantsPlanEmails } from '../email.ts';

export const authRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function meResponse(user: User) {
  const coach = user.coach_id ? get<{ id: string; name: string; email: string }>('SELECT id, name, email FROM users WHERE id = ?', user.coach_id) : undefined;
  const runnTrainer = user.role === 'runner' ? subscriptionInfo(user) : null;
  // aiCoach exposes the legacy Claude draft flow only outside the single self-coached RUNN coach.
  const level = user.role === 'runner' ? levelInfo(user.id) : null;
  return { user: { ...publicUser(user), runnCoachEnabled: runnCoachAvailable(user), aiCoach: Boolean(runnTrainer?.active && !user.coach_id && !runnCoachAvailable(user)), runnTrainer, stillPaying: stillPaying(user.id), level, hiddenSections: hiddenSections(user), profile: user.role === 'runner' ? profileState(user.id) : null, emailUpdates: wantsPlanEmails(user.id), planId: user.role === 'runner' ? (get<{ plan_id: string | null }>('SELECT plan_id FROM users WHERE id = ?', user.id)?.plan_id ?? null) : null }, coach: coach ?? null };
}

/** Stops guessing: too many attempts from one address (any account) get a "wait" answer. */
function checkAttempts(req: Request) {
  const ip = req.ip ?? 'unknown';
  const wait = authAttempts.blockedFor(ip);
  if (wait) throw new HttpError(429, t('Too many attempts. Try again in {min} min.', { min: Math.ceil(wait / 60) }));
  authAttempts.hit(ip);
  return ip;
}

// Compared against when the email has no account, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = hashPassword(randomBytes(16).toString('hex'));

authRouter.post(
  '/auth/signup',
  route((req, res) => {
    checkAttempts(req);
    const name = str(req.body?.name, 'Name', { max: 80 });
    const email = str(req.body?.email, 'Email', { max: 200 }).toLowerCase();
    const password = str(req.body?.password, 'Password', { max: 200 });
    const role = req.body?.role === 'trainer' ? 'trainer' : 'runner';
    if (!EMAIL_RE.test(email)) throw new HttpError(400, t('Enter a valid email address.'));
    if (password.length < 8) throw new HttpError(400, t('Use at least 8 characters for your password.'));
    if (get('SELECT 1 FROM users WHERE email = ?', email)) throw new HttpError(409, t('An account with this email already exists. Sign in instead.'));

    const user = createAccount({ name, email, password, role, language: asLang(req.body?.language) ?? currentLang() });
    createSession(res, user.id);
    res.status(201).json(meResponse(user));
  }),
);

authRouter.post(
  '/auth/login',
  route((req, res) => {
    const ip = checkAttempts(req);
    const email = str(req.body?.email, 'Email', { max: 200 }).toLowerCase();
    const password = str(req.body?.password, 'Password', { max: 200 });
    const key = `${ip}|${email}`;
    const wait = loginFailures.blockedFor(key);
    if (wait) throw new HttpError(429, t('Too many attempts. Try again in {min} min.', { min: Math.ceil(wait / 60) }));
    const row = get<User & { password_hash: string }>(`SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = ?`, email);
    const ok = verifyPassword(password, row?.password_hash ?? DUMMY_HASH);
    if (!row || !ok) {
      loginFailures.hit(key);
      throw new HttpError(401, t('Email or password is not right.'));
    }
    loginFailures.reset(key);
    createSession(res, row.id);
    res.json(meResponse(row));
  }),
);

authRouter.post(
  '/auth/logout',
  route((req, res) => {
    destroySession(req, res);
    res.json({ ok: true });
  }),
);

authRouter.get(
  '/me',
  requireUser,
  route((req, res) => res.json(meResponse(req.user!))),
);

authRouter.patch(
  '/me',
  requireUser,
  route((req, res) => {
    const u = req.user!;
    const name = req.body?.name !== undefined ? str(req.body.name, 'Name', { max: 80 }) : u.name;
    const units = req.body?.units === 'mi' ? 'mi' : req.body?.units === 'km' ? 'km' : u.units;
    const maxHr = req.body?.maxHr !== undefined ? num(req.body.maxHr, 'Max heart rate', { min: 120, max: 230, optional: true }) : u.max_hr;
    if (req.body?.autoMode !== undefined) {
      if (u.role !== 'runner') throw new HttpError(400, t('Auto mode is for runners.'));
      run('UPDATE users SET auto_mode = ? WHERE id = ?', req.body.autoMode ? 1 : 0, u.id);
    }
    if (req.body?.emailUpdates !== undefined) setPlanEmails(u.id, Boolean(req.body.emailUpdates));
    if (req.body?.level !== undefined) {
      if (u.role !== 'runner') throw new HttpError(400, t('Only runners have a running level.'));
      const lv = req.body.level;
      if (lv !== 'auto' && !(LEVELS as readonly string[]).includes(lv)) throw new HttpError(400, t('Pick a running level.'));
      setLevel(u.id, lv);
    }
    const language = asLang(req.body?.language) ?? u.language;
    run('UPDATE users SET name = ?, units = ?, max_hr = ?, language = ? WHERE id = ?', name, units, maxHr, language, u.id);
    res.json(meResponse(get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, u.id)!));
  }),
);

authRouter.post(
  '/me/coach',
  requireUser,
  requireRole('runner'),
  route((req, res) => {
    const code = str(req.body?.inviteCode, 'Invite code').toUpperCase().replace(/\s+/g, '');
    const normalized = code.includes('-') ? code : `${code.slice(0, 4)}-${code.slice(4)}`;
    const trainer = get<{ id: string }>("SELECT id FROM users WHERE role = 'trainer' AND invite_code = ?", normalized);
    if (!trainer) throw new HttpError(404, t('No trainer has that invite code. Check it with your trainer.'));
    run('UPDATE users SET coach_id = ? WHERE id = ?', trainer.id, req.user!.id);
    cancelRequestsForRunner(req.user!.id);
    res.json(meResponse(get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, req.user!.id)!));
  }),
);

authRouter.delete(
  '/me/coach',
  requireUser,
  requireRole('runner'),
  route((req, res) => {
    run('UPDATE users SET coach_id = NULL WHERE id = ?', req.user!.id);
    cancelRequestsForRunner(req.user!.id);
    res.json(meResponse(get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, req.user!.id)!));
  }),
);

authRouter.post(
  '/me/invite-code',
  requireUser,
  requireRole('trainer'),
  route((req, res) => {
    run('UPDATE users SET invite_code = ? WHERE id = ?', newInviteCode(), req.user!.id);
    res.json(meResponse(get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, req.user!.id)!));
  }),
);

// The "turn these emails off" link in every plan email: works without signing in (a per-user token).
// POST is the one-click unsubscribe mail apps send (List-Unsubscribe-Post).
const unsubscribePage = (ok: boolean) => `<!doctype html><html lang="lt"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Runn</title>
<body style="font-family:Arial,Helvetica,sans-serif;background:#f6f4fb;color:#1c1b20;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0">
<div style="background:#fff;border-radius:16px;padding:28px;max-width:420px;text-align:center">
<p style="font-size:18px;font-weight:bold;margin:0 0 8px">${ok ? t('Done: no more plan emails.') : t('This link doesn’t work any more.')}</p>
<p style="font-size:14px;color:#48454e;margin:0 0 20px">${t('You can turn them back on in Settings.')}</p>
<a href="/#/settings/profile" style="display:inline-block;background:#673de6;color:#fff;text-decoration:none;font-weight:bold;font-size:14px;padding:12px 22px;border-radius:999px">${t('Open Runn')}</a>
</div></body></html>`;
const handleUnsubscribe = route((req, res) => {
  const ok = unsubscribe(String(req.query.u ?? ''), String(req.query.t ?? ''));
  res.type('html').send(unsubscribePage(ok));
});
authRouter.get('/email/unsubscribe', handleUnsubscribe);
authRouter.post('/email/unsubscribe', handleUnsubscribe);
