import { Router } from 'express';
import {
  createSession,
  destroySession,
  hashPassword,
  HttpError,
  newInviteCode,
  publicUser,
  randomUUID,
  requireRole,
  requireUser,
  USER_COLUMNS,
  verifyPassword,
  type User,
} from '../auth.ts';
import { get, run } from '../db.ts';
import { claimLegacyConnections } from '../legacy.ts';
import { num, route, str } from './util.ts';
import { asLang, currentLang, t } from '../i18n.ts';

export const authRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function meResponse(user: User) {
  const coach = user.coach_id ? get<{ id: string; name: string; email: string }>('SELECT id, name, email FROM users WHERE id = ?', user.coach_id) : undefined;
  return { user: publicUser(user), coach: coach ?? null };
}

authRouter.post(
  '/auth/signup',
  route((req, res) => {
    const name = str(req.body?.name, 'Name', { max: 80 });
    const email = str(req.body?.email, 'Email', { max: 200 }).toLowerCase();
    const password = str(req.body?.password, 'Password', { max: 200 });
    const role = req.body?.role === 'trainer' ? 'trainer' : 'runner';
    if (!EMAIL_RE.test(email)) throw new HttpError(400, t('Enter a valid email address.'));
    if (password.length < 8) throw new HttpError(400, t('Use at least 8 characters for your password.'));
    if (get('SELECT 1 FROM users WHERE email = ?', email)) throw new HttpError(409, t('An account with this email already exists. Sign in instead.'));

    const id = randomUUID();
    const isFirstRealRunner = role === 'runner' && !get("SELECT 1 FROM users WHERE role = 'runner' AND is_demo = 0");
    run(
      'INSERT INTO users (id, email, name, role, password_hash, invite_code, language, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      email,
      name,
      role,
      hashPassword(password),
      role === 'trainer' ? newInviteCode() : null,
      asLang(req.body?.language) ?? currentLang(),
      new Date().toISOString(),
    );
    if (isFirstRealRunner) claimLegacyConnections(id);
    createSession(res, id);
    res.status(201).json(meResponse(get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, id)!));
  }),
);

authRouter.post(
  '/auth/login',
  route((req, res) => {
    const email = str(req.body?.email, 'Email').toLowerCase();
    const password = str(req.body?.password, 'Password');
    const row = get<User & { password_hash: string }>(`SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = ?`, email);
    if (!row || !verifyPassword(password, row.password_hash)) throw new HttpError(401, t('Email or password is not right.'));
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
    let aiCoach = u.ai_coach;
    if (req.body?.aiCoach !== undefined) {
      if (u.role !== 'runner') throw new HttpError(400, t('The Runn coach is for runners.'));
      if (req.body.aiCoach && u.coach_id) throw new HttpError(400, t('Leave your trainer first; the Runn coach replaces a human trainer.'));
      aiCoach = req.body.aiCoach ? 1 : 0;
    }
    const language = asLang(req.body?.language) ?? u.language;
    run('UPDATE users SET name = ?, units = ?, max_hr = ?, ai_coach = ?, language = ? WHERE id = ?', name, units, maxHr, aiCoach, language, u.id);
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
    run('UPDATE users SET coach_id = ?, ai_coach = 0 WHERE id = ?', trainer.id, req.user!.id);
    res.json(meResponse(get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, req.user!.id)!));
  }),
);

authRouter.delete(
  '/me/coach',
  requireUser,
  requireRole('runner'),
  route((req, res) => {
    run('UPDATE users SET coach_id = NULL WHERE id = ?', req.user!.id);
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
