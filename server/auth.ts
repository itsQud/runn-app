import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { get, run } from './db.ts';
import { t } from './i18n.ts';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'runner' | 'trainer';
  units: 'km' | 'mi';
  invite_code: string | null;
  coach_id: string | null;
  max_hr: number | null;
  ai_coach: number;
  language: 'lt' | 'en';
  is_demo: number;
  is_admin?: number;
  last_sync_at: string | null;
  created_at: string;
}

export const USER_COLUMNS = 'id, email, name, role, units, invite_code, coach_id, max_hr, ai_coach, language, is_demo, is_admin, last_sync_at, created_at';

const COOKIE = 'runn_session';
const SESSION_DAYS = 30;

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ---- Passwords ----

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltB64, hashB64] = stored.split('$');
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

// ---- Invite codes: short, readable, no look-alike characters ----

export function newInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) code += alphabet[bytes[i] % alphabet.length];
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

// ---- Sessions ----

export function createSession(res: Response, userId: string) {
  const token = randomBytes(32).toString('base64url');
  const expires = Date.now() + SESSION_DAYS * 86400_000;
  run('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', token, userId, expires);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: SESSION_DAYS * 86400_000, path: '/' });
}

export function destroySession(req: Request, res: Response) {
  const token = readCookie(req);
  if (token) run('DELETE FROM sessions WHERE token = ?', token);
  res.clearCookie(COOKIE, { path: '/' });
}

function readCookie(req: Request): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

export function userFromRequest(req: Request): User | undefined {
  const token = readCookie(req);
  if (!token) return undefined;
  return get<User>(
    `SELECT ${USER_COLUMNS.split(', ').map((c) => `u.${c}`).join(', ')}
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > ?`,
    token,
    Date.now(),
  );
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: User;
  }
}

export function requireUser(req: Request, _res: Response, next: NextFunction) {
  const user = userFromRequest(req);
  if (!user) return next(new HttpError(401, t('Please sign in.')));
  req.user = user;
  next();
}

/** Admins: marked in the database, or listed in RUNN_ADMIN_EMAILS (comma-separated). */
export function isAdmin(u: Pick<User, 'email' | 'is_admin'>): boolean {
  if (u.is_admin) return true;
  const list = (process.env.RUNN_ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  return list.includes(u.email.toLowerCase());
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user || !isAdmin(req.user)) return next(new HttpError(403, t('Only admins can do this.')));
  next();
}

export function requireRole(role: User['role']) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (req.user?.role !== role) return next(new HttpError(403, role === 'trainer' ? t('Only trainers can do this.') : t('Only runners can do this.')));
    next();
  };
}

/** A runner can access themselves; a trainer can access the runners linked to them. */
export function assertRunnerAccess(user: User, runnerId: string): User {
  const runner = get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ? AND role = 'runner'`, runnerId);
  if (!runner) throw new HttpError(404, t('Runner not found.'));
  if (user.id === runner.id) return runner;
  if (user.role === 'trainer' && runner.coach_id === user.id) return runner;
  throw new HttpError(403, t("You don't have access to this runner."));
}

export function publicUser(u: User) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    units: u.units,
    inviteCode: u.role === 'trainer' ? u.invite_code : undefined,
    coachId: u.coach_id,
    maxHr: u.max_hr,
    aiCoach: u.role === 'runner' && !u.coach_id && Boolean(u.ai_coach),
    language: u.language,
    isDemo: Boolean(u.is_demo),
    isAdmin: isAdmin(u),
    lastSyncAt: u.last_sync_at,
  };
}

export { randomUUID };
