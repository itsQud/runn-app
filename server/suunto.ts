import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { all, deleteIntegration, getIntegration, saveIntegration } from './db.ts';
import { loggedFetch, withLogContext } from './requestLog.ts';
import { t } from './i18n.ts';

// Suunto Cloud API (apizone.suunto.com). Access is for organisations only: the app needs a Suunto
// partner agreement, an API Zone subscription key and an OAuth client, all set on the server.
//
//   OAuth:  cloudapi-oauth.suunto.com (Basic auth with the client id + secret, no subscription key)
//   Data:   cloudapi.suunto.com, Bearer token + Ocp-Apim-Subscription-Key on every call
//   Pushes: webhooks (WORKOUT_CREATED, SUUNTO_247_SLEEP_CREATED, SUUNTO_247_RECOVERY_CREATED…),
//           signed with X-HMAC-SHA256-Signature. Suunto asks partners not to poll, and the
//           Developer API allows only 10 calls a minute and 200 a week for the whole app.

export interface SuuntoAppConfig {
  clientId: string;
  clientSecret: string;
  subscriptionKey: string;
  webhookSecret?: string;
}

export interface SuuntoConnection {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix seconds
  /** Suunto App username (the token's `user` claim); webhooks name the runner by it. */
  username: string;
  /** Refreshes that failed in a row; Suunto has sent false invalid_grant answers before. */
  refreshFailures?: number;
  /** Set after the first import (four months of workouts, four weeks of sleep). */
  synced?: boolean;
}

const OAUTH = 'https://cloudapi-oauth.suunto.com/oauth';
const API = 'https://cloudapi.suunto.com';

export function suuntoApp(): SuuntoAppConfig | undefined {
  const { SUUNTO_CLIENT_ID: clientId, SUUNTO_CLIENT_SECRET: clientSecret, SUUNTO_SUBSCRIPTION_KEY: subscriptionKey } = process.env;
  if (!clientId || !clientSecret || !subscriptionKey) return undefined;
  return { clientId, clientSecret, subscriptionKey, webhookSecret: process.env.SUUNTO_WEBHOOK_SECRET || undefined };
}

// ---------- OAuth ----------

const pendingStates = new Map<string, { userId: string; created: number }>();
const STATE_TTL_MS = 10 * 60 * 1000;

export function suuntoAuthorizeUrl(userId: string, redirectUri: string): string {
  const app = suuntoApp();
  if (!app) throw new Error('Suunto is not set up yet.');
  for (const [k, v] of pendingStates) if (Date.now() - v.created > STATE_TTL_MS) pendingStates.delete(k);
  const state = randomUUID();
  pendingStates.set(state, { userId, created: Date.now() });
  const params = new URLSearchParams({ response_type: 'code', client_id: app.clientId, redirect_uri: redirectUri, state });
  return `${OAUTH}/authorize?${params}`;
}

/** Returns the user who started this OAuth flow, if the state is valid. */
export function consumeSuuntoState(state: string | undefined): string | undefined {
  if (!state) return undefined;
  const entry = pendingStates.get(state);
  pendingStates.delete(state);
  return entry && Date.now() - entry.created < STATE_TTL_MS ? entry.userId : undefined;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  user?: string;
}

/** Reads the JWT's claims without checking the signature: the token came straight from Suunto over TLS. */
export function jwtClaims(token: string): { user?: string; exp?: number } {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { user?: string; exp?: number };
  } catch {
    return {};
  }
}

export class SuuntoTokenError extends Error {}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const app = suuntoApp();
  if (!app) throw new Error('Suunto is not set up yet.');
  const { res, text } = await loggedFetch(
    'suunto',
    `${OAUTH}/token`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${app.clientId}:${app.clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(body),
    },
    { logBody: { grant_type: body.grant_type }, logResponse: false },
  );
  if (!res.ok) {
    if (res.status === 400 || res.status === 401) throw new SuuntoTokenError(`Suunto rejected the sign-in (${res.status}).`);
    throw new Error(`Suunto token request failed (${res.status}).`);
  }
  return JSON.parse(text) as TokenResponse;
}

const expiry = (tok: TokenResponse) => jwtClaims(tok.access_token).exp ?? Math.floor(Date.now() / 1000) + (tok.expires_in ?? 86400);

export async function exchangeSuuntoCode(userId: string, code: string, redirectUri: string) {
  const tok = await withLogContext({ userId, trigger: 'connect' }, () => tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }));
  const username = jwtClaims(tok.access_token).user ?? tok.user;
  if (!username || !tok.refresh_token) throw new Error('Suunto did not say who signed in.');
  // One Suunto account belongs to one runner: webhooks are matched by the username.
  const other = runnerForSuuntoUser(username);
  if (other && other !== userId) deleteIntegration(other, 'suunto');
  const connection: SuuntoConnection = { accessToken: tok.access_token, refreshToken: tok.refresh_token, expiresAt: expiry(tok), username };
  saveIntegration(userId, 'suunto', connection);
}

// Only one refresh per runner at a time: Suunto may invalidate a refresh token once it is used.
const refreshing = new Map<string, Promise<SuuntoConnection>>();

async function freshConnection(userId: string): Promise<SuuntoConnection> {
  const stored = getIntegration<SuuntoConnection>(userId, 'suunto');
  if (!stored) throw new Error('Suunto is not connected.');
  const { connectedAt, ...s } = stored;
  if (s.expiresAt - 120 > Date.now() / 1000) return s;
  let pending = refreshing.get(userId);
  if (!pending) {
    pending = (async () => {
      try {
        const tok = await tokenRequest({ grant_type: 'refresh_token', refresh_token: s.refreshToken });
        // Always keep the newest refresh token; keep the old one if none came back.
        const next: SuuntoConnection = { ...s, accessToken: tok.access_token, refreshToken: tok.refresh_token ?? s.refreshToken, expiresAt: expiry(tok), refreshFailures: 0 };
        saveIntegration(userId, 'suunto', next, connectedAt);
        return next;
      } catch (err) {
        // Keep the tokens: Suunto has answered with false invalid_grant errors during outages.
        // After several failures in a row the runner is asked to connect again.
        if (err instanceof SuuntoTokenError) {
          const failures = (s.refreshFailures ?? 0) + 1;
          saveIntegration(userId, 'suunto', { ...s, refreshFailures: failures }, connectedAt);
          if (failures >= 5) throw new Error(t('Suunto sign-in expired. Connect Suunto again in Settings → Data sources.'));
        }
        throw err;
      } finally {
        refreshing.delete(userId);
      }
    })();
    refreshing.set(userId, pending);
  }
  return pending;
}

// ---------- API ----------

/** GET from the Suunto API as this runner, refreshing the token when needed. */
export async function suuntoGet<T>(userId: string, path: string): Promise<T> {
  const app = suuntoApp();
  if (!app) throw new Error('Suunto is not set up yet.');
  const { res, text } = await withLogContext({ userId }, () =>
    loggedFetch('suunto', `${API}${path}`, async () => {
      const s = await freshConnection(userId);
      return { headers: { Authorization: `Bearer ${s.accessToken}`, 'Ocp-Apim-Subscription-Key': app.subscriptionKey } };
    }),
  );
  if (!res.ok) {
    // 429, a quota 403 and 503 mean "slow down", not a bad token.
    if (res.status === 429 || res.status === 503 || (res.status === 403 && /quota/i.test(text)) || /RateLimitExceeded/i.test(text)) {
      throw new Error(t('Suunto is busy or the app reached its request limit. Try again later.'));
    }
    if (res.status === 401 && /subscription key/i.test(text)) throw new Error('The server’s Suunto subscription key is missing or wrong.');
    throw new Error(`Suunto API ${path.split('?')[0]} failed (${res.status}).`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

export async function disconnectSuunto(userId: string) {
  const app = suuntoApp();
  const s = getIntegration<SuuntoConnection>(userId, 'suunto');
  // Suunto keeps showing the service as connected in its app unless the partner deauthorizes.
  if (app && s) {
    await fetch(`${OAUTH}/deauthorize?client_id=${encodeURIComponent(app.clientId)}`, { headers: { Authorization: `Bearer ${s.accessToken}` } }).catch(() => {});
  }
  deleteIntegration(userId, 'suunto');
}

export function runnerForSuuntoUser(username: string): string | undefined {
  for (const row of all<{ user_id: string; data: string }>("SELECT user_id, data FROM integrations WHERE provider = 'suunto'")) {
    if ((JSON.parse(row.data) as SuuntoConnection).username === username) return row.user_id;
  }
  return undefined;
}

// ---------- Webhooks ----------

/** Checks X-HMAC-SHA256-Signature: hex HMAC-SHA256 of the raw body with the notification secret. */
export function verifySuuntoSignature(raw: Buffer, signature: string | undefined, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac('sha256', secret).update(raw).digest('hex');
  const given = signature.trim().toLowerCase();
  return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
