import express, { Router, type Request, type Response } from 'express';
import { createSession, HttpError, USER_COLUMNS, type User } from '../auth.ts';
import { createAccount } from '../accounts.ts';
import { get, run } from '../db.ts';
import { asLang, currentLang, t } from '../i18n.ts';
import { appleNameFromForm, authorizeUrl, exchangeCode, OAuthError, PROVIDERS, providerStatus, randomToken, type Identity, type Provider } from '../oauth.ts';
import { param, route, str } from './util.ts';

const STATE_TTL_MS = 10 * 60 * 1000;
const PENDING_TTL_MS = 15 * 60 * 1000;

interface StateRow {
  state: string;
  provider: Provider;
  verifier: string;
  nonce: string;
  mode: 'login' | 'signup';
  role: 'runner' | 'trainer' | null;
  language: string;
  created_at: number;
}

export function oauthRouter(appOrigin: string) {
  const router = Router();
  const redirectUri = (p: Provider) => `${appOrigin}/api/auth/oauth/${p}/callback`;
  const toApp = (res: Response, hash: string) => res.redirect(303, `${appOrigin}/${hash}`);
  const fail = (res: Response, code: string) => toApp(res, `#/login?oauth_error=${encodeURIComponent(code)}`);

  router.get('/auth/providers', (_req, res) => res.json(providerStatus()));

  // 1. Start: remember state + PKCE verifier + nonce on the server, then send the browser to the provider.
  router.get(
    '/auth/oauth/:provider/start',
    route((req, res) => {
      const provider = param(req, 'provider') as Provider;
      if (!PROVIDERS.includes(provider)) throw new HttpError(404, t('Not found.'));
      if (!providerStatus()[provider]) return fail(res, 'not_configured');
      run('DELETE FROM oauth_states WHERE created_at < ?', Date.now() - STATE_TTL_MS);
      const row = {
        state: randomToken(),
        verifier: randomToken(48),
        nonce: randomToken(),
        mode: req.query.mode === 'signup' ? 'signup' : 'login',
        role: req.query.role === 'trainer' ? 'trainer' : req.query.role === 'runner' ? 'runner' : null,
        language: asLang(req.query.lang) ?? currentLang(),
      };
      run(
        'INSERT INTO oauth_states (state, provider, verifier, nonce, mode, role, language, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        row.state,
        provider,
        row.verifier,
        row.nonce,
        row.mode,
        row.role,
        row.language,
        Date.now(),
      );
      res.redirect(302, authorizeUrl(provider, { redirectUri: redirectUri(provider), state: row.state, verifier: row.verifier, nonce: row.nonce }));
    }),
  );

  // 2. Callback: Google returns with a GET, Apple with a form POST.
  async function callback(_req: Request, res: Response, provider: Provider, input: Record<string, unknown>) {
    const state = typeof input.state === 'string' ? input.state : '';
    const row = state ? get<StateRow>('SELECT * FROM oauth_states WHERE state = ? AND provider = ?', state, provider) : undefined;
    if (row) run('DELETE FROM oauth_states WHERE state = ?', state); // single use
    if (!row || Date.now() - row.created_at > STATE_TTL_MS) return fail(res, 'expired');
    if (input.error) return fail(res, input.error === 'access_denied' || input.error === 'user_cancelled_authorize' ? 'cancelled' : 'provider_error');
    if (typeof input.code !== 'string') return fail(res, 'provider_error');

    let identity: Identity;
    try {
      identity = await exchangeCode(provider, { code: input.code, verifier: row.verifier, redirectUri: redirectUri(provider), nonce: row.nonce });
    } catch (err) {
      if (err instanceof OAuthError) {
        console.error(`[oauth:${provider}]`, err.code, err.message);
        return fail(res, err.code);
      }
      throw err;
    }
    const name = identity.name ?? (provider === 'apple' ? appleNameFromForm(input.user) : null) ?? identity.email.split('@')[0];
    const column = provider === 'google' ? 'google_sub' : 'apple_sub';

    // Known identity → sign in. Otherwise link to an existing account with the same verified email.
    let user = get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE ${column} = ?`, identity.sub);
    if (!user && identity.emailVerified) {
      user = get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`, identity.email);
      if (user) run(`UPDATE users SET ${column} = ? WHERE id = ?`, identity.sub, user.id);
    }
    if (user) {
      createSession(res, user.id);
      return toApp(res, '#/');
    }
    if (!identity.emailVerified) return fail(res, 'unverified_email');

    // New person: create the account now if they chose a role on the sign-up page, else ask first.
    if (row.mode === 'signup' && row.role) {
      const created = createAccount({
        name,
        email: identity.email,
        role: row.role,
        language: asLang(row.language),
        [provider === 'google' ? 'googleSub' : 'appleSub']: identity.sub,
      });
      createSession(res, created.id);
      return toApp(res, '#/');
    }
    run('DELETE FROM oauth_pending WHERE created_at < ?', Date.now() - PENDING_TTL_MS);
    const token = randomToken();
    run(
      'INSERT INTO oauth_pending (token, provider, sub, email, name, language, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      token,
      provider,
      identity.sub,
      identity.email,
      name,
      row.language,
      Date.now(),
    );
    return toApp(res, `#/signup?oauth=${token}`);
  }

  router.get(
    '/auth/oauth/google/callback',
    route((req, res) => callback(req, res, 'google', req.query as Record<string, unknown>)),
  );
  router.post(
    '/auth/oauth/apple/callback',
    express.urlencoded({ extended: false, limit: '20kb' }),
    route((req, res) => callback(req, res, 'apple', (req.body ?? {}) as Record<string, unknown>)),
  );

  // 3. Finish sign-up for a new Google/Apple user (runner or trainer).
  interface PendingRow {
    token: string;
    provider: Provider;
    sub: string;
    email: string;
    name: string;
    language: string;
    created_at: number;
  }
  const pending = (token: unknown) => {
    const row = typeof token === 'string' ? get<PendingRow>('SELECT * FROM oauth_pending WHERE token = ?', token) : undefined;
    if (!row || Date.now() - row.created_at > PENDING_TTL_MS) throw new HttpError(410, t('This sign-in link has expired. Please start again.'));
    return row;
  };

  router.get(
    '/auth/oauth/pending/:token',
    route((req, res) => {
      const row = pending(param(req, 'token'));
      res.json({ provider: row.provider, email: row.email, name: row.name });
    }),
  );

  router.post(
    '/auth/oauth/complete',
    route((req, res) => {
      const row = pending(req.body?.token);
      const role = req.body?.role === 'trainer' ? 'trainer' : 'runner';
      const name = str(req.body?.name, 'Name', { max: 80, optional: true }) || row.name;
      const column = row.provider === 'google' ? 'google_sub' : 'apple_sub';
      run('DELETE FROM oauth_pending WHERE token = ?', row.token);
      // Someone may have created or linked the account in another tab meanwhile.
      const existing = get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE ${column} = ? OR email = ?`, row.sub, row.email);
      const user =
        existing ??
        createAccount({ name, email: row.email, role, language: asLang(row.language), [row.provider === 'google' ? 'googleSub' : 'appleSub']: row.sub });
      if (existing && !get(`SELECT 1 FROM users WHERE id = ? AND ${column} IS NOT NULL`, existing.id)) run(`UPDATE users SET ${column} = ? WHERE id = ?`, row.sub, existing.id);
      createSession(res, user.id);
      res.status(existing ? 200 : 201).json({ ok: true });
    }),
  );

  return router;
}
