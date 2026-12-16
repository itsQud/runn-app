import { randomUUID } from 'node:crypto';
import { deleteIntegration, getIntegration, getSetting, saveIntegration, setSetting } from './db.ts';
import { loggedFetch, withLogContext } from './requestLog.ts';

// Strava OAuth. The client secret never leaves this server.

export interface StravaAppConfig {
  clientId: string;
  clientSecret: string;
}

export interface StravaConnection {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix seconds
  athlete: { id: number; name: string };
}

const pendingStates = new Map<string, { userId: string; created: number }>();
const STATE_TTL_MS = 10 * 60 * 1000;

export function stravaApp(): StravaAppConfig | undefined {
  if (process.env.STRAVA_CLIENT_ID && process.env.STRAVA_CLIENT_SECRET) {
    return { clientId: process.env.STRAVA_CLIENT_ID, clientSecret: process.env.STRAVA_CLIENT_SECRET };
  }
  return getSetting<StravaAppConfig>('stravaApp');
}

export function saveStravaApp(app: StravaAppConfig) {
  setSetting('stravaApp', app);
}

export function authorizeUrl(userId: string, redirectUri: string): string {
  const app = stravaApp();
  if (!app) throw new Error('Strava is not set up yet.');
  const state = randomUUID();
  pendingStates.set(state, { userId, created: Date.now() });
  const params = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    approval_prompt: 'auto',
    scope: 'read,activity:read_all',
    state,
  });
  return `https://www.strava.com/oauth/authorize?${params}`;
}

/** Returns the user who started this OAuth flow, if the state is valid. */
export function consumeState(state: string | undefined): string | undefined {
  if (!state) return undefined;
  const entry = pendingStates.get(state);
  pendingStates.delete(state);
  return entry && Date.now() - entry.created < STATE_TTL_MS ? entry.userId : undefined;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: { id: number; firstname?: string; lastname?: string; username?: string };
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const app = stravaApp();
  if (!app) throw new Error('Strava is not set up yet.');
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, ...body }),
  });
  if (!res.ok) {
    if (res.status === 400 || res.status === 401) throw new Error('Strava rejected the app credentials or the sign-in code.');
    throw new Error(`Strava token request failed (${res.status}).`);
  }
  return (await res.json()) as TokenResponse;
}

export async function exchangeCode(userId: string, code: string) {
  const t = await tokenRequest({ code, grant_type: 'authorization_code' });
  const a = t.athlete;
  const name = [a?.firstname, a?.lastname].filter(Boolean).join(' ') || a?.username || 'Strava athlete';
  const connection: StravaConnection = {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: t.expires_at,
    athlete: { id: a?.id ?? 0, name },
  };
  saveIntegration(userId, 'strava', connection);
}

/** Checks the Client ID + Secret look right by asking Strava with a dummy code. */
export async function verifyAppCredentials(app: StravaAppConfig): Promise<boolean> {
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, code: 'invalid', grant_type: 'authorization_code' }),
  });
  const body = (await res.json().catch(() => ({}))) as { errors?: { resource?: string; field?: string }[] };
  // Good credentials + dummy code -> error about the code. Bad credentials -> error on the "Application"
  // resource (or the client_id / client_secret fields).
  return !(body.errors ?? []).some(
    (e) => e.resource === 'Application' || e.field === 'client_id' || e.field === 'client_secret',
  );
}

/** GET from the Strava API as this runner, refreshing the token when needed. */
export async function stravaGet<T>(userId: string, path: string): Promise<T> {
  const stored = getIntegration<StravaConnection>(userId, 'strava');
  if (!stored) throw new Error('Strava is not connected.');
  const { connectedAt, ...s } = stored;
  const { res, text } = await withLogContext({ userId }, () =>
    loggedFetch('strava', `https://www.strava.com/api/v3${path}`, async () => {
      if (s.expiresAt - 60 < Date.now() / 1000) {
        const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: s.refreshToken });
        Object.assign(s, { accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: t.expires_at });
        saveIntegration(userId, 'strava', s, connectedAt);
      }
      return { headers: { Authorization: `Bearer ${s.accessToken}` } };
    }),
  );
  if (!res.ok) throw new Error(`Strava API ${path} failed (${res.status}).`);
  return JSON.parse(text) as T;
}

export async function disconnectStrava(userId: string) {
  const s = getIntegration<StravaConnection>(userId, 'strava');
  if (s) {
    await fetch('https://www.strava.com/oauth/deauthorize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ access_token: s.accessToken }),
    }).catch(() => {});
  }
  deleteIntegration(userId, 'strava');
}
