// WHOOP: OAuth 2.0 plus the official developer API (v2). One WHOOP app for the whole of Runn: its
// Client ID and Secret come from WHOOP_CLIENT_ID / WHOOP_CLIENT_SECRET on the server (developer.whoop.com).
//
// What Runn reads, per runner:
//   sleep     – /v2/activity/sleep   (time asleep, stages, sleep performance %)
//   recovery  – /v2/recovery         (recovery %, resting heart rate, HRV RMSSD)
//   cycles    – /v2/cycle            (day strain 0–21)
//   workouts  – /v2/activity/workout (sport, time, heart rate, distance, strain)
// WHOOP rotates the refresh token on every refresh, so refreshes for one runner never run in parallel.

import { randomBytes } from 'node:crypto';
import { deleteIntegration, getIntegration, saveIntegration } from './db.ts';
import { loggedFetch, withLogContext } from './requestLog.ts';

const AUTH_URL = 'https://api.prod.whoop.com/oauth/oauth2/auth';
const TOKEN_URL = 'https://api.prod.whoop.com/oauth/oauth2/token';
const API = 'https://api.prod.whoop.com/developer';
export const WHOOP_SCOPES = 'offline read:profile read:recovery read:sleep read:cycles read:workout read:body_measurement';

export interface WhoopConnection {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix seconds
  user: { id: number; name: string };
}

export function whoopApp(): { clientId: string; clientSecret: string } | undefined {
  const clientId = process.env.WHOOP_CLIENT_ID;
  const clientSecret = process.env.WHOOP_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

// ---------- OAuth ----------

const pendingStates = new Map<string, { userId: string; created: number }>();
const STATE_TTL_MS = 10 * 60 * 1000;

export function whoopAuthorizeUrl(userId: string, redirectUri: string): string {
  const app = whoopApp();
  if (!app) throw new Error('WHOOP is not set up on this server yet.');
  for (const [k, v] of pendingStates) if (Date.now() - v.created > STATE_TTL_MS) pendingStates.delete(k);
  const state = randomBytes(16).toString('base64url'); // WHOOP wants at least 8 characters
  pendingStates.set(state, { userId, created: Date.now() });
  const params = new URLSearchParams({ client_id: app.clientId, redirect_uri: redirectUri, response_type: 'code', scope: WHOOP_SCOPES, state });
  return `${AUTH_URL}?${params}`;
}

/** Returns the runner who started this sign-in, if the state is valid (single use). */
export function consumeWhoopState(state: string | undefined): string | undefined {
  if (!state) return undefined;
  const entry = pendingStates.get(state);
  pendingStates.delete(state);
  return entry && Date.now() - entry.created < STATE_TTL_MS ? entry.userId : undefined;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const app = whoopApp();
  if (!app) throw new Error('WHOOP is not set up on this server yet.');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, ...body }),
  });
  if (!res.ok) {
    if (res.status === 400 || res.status === 401) throw new Error('WHOOP rejected the sign-in. Please connect WHOOP again.');
    throw new Error(`WHOOP token request failed (${res.status}).`);
  }
  return (await res.json()) as TokenResponse;
}

interface WhoopProfile {
  user_id: number;
  first_name?: string;
  last_name?: string;
}

export async function exchangeWhoopCode(userId: string, code: string, redirectUri: string) {
  const t = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri });
  if (!t.refresh_token) throw new Error('WHOOP did not grant offline access.');
  const connection: WhoopConnection = {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Math.floor(Date.now() / 1000) + t.expires_in,
    user: { id: 0, name: 'WHOOP member' },
  };
  saveIntegration(userId, 'whoop', connection);
  try {
    const p = await whoopGet<WhoopProfile>(userId, '/v2/user/profile/basic');
    const name = [p.first_name, p.last_name].filter(Boolean).join(' ');
    const latest = getIntegration<WhoopConnection>(userId, 'whoop');
    if (latest) {
      const { connectedAt, ...rest } = latest;
      saveIntegration(userId, 'whoop', { ...rest, user: { id: p.user_id, name: name || rest.user.name } }, connectedAt);
    }
  } catch (err) {
    console.error('[whoop] profile', err instanceof Error ? err.message : err);
  }
}

// One refresh at a time per runner: WHOOP invalidates the old refresh token once it's used.
const refreshing = new Map<string, Promise<WhoopConnection & { connectedAt: string }>>();

async function freshConnection(userId: string): Promise<WhoopConnection & { connectedAt: string }> {
  const stored = getIntegration<WhoopConnection>(userId, 'whoop');
  if (!stored) throw new Error('WHOOP is not connected.');
  if (stored.expiresAt - 60 > Date.now() / 1000) return stored;
  let p = refreshing.get(userId);
  if (!p) {
    p = (async () => {
      const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: stored.refreshToken, scope: 'offline' });
      const { connectedAt, ...rest } = stored;
      const next: WhoopConnection = {
        ...rest,
        accessToken: t.access_token,
        refreshToken: t.refresh_token ?? stored.refreshToken,
        expiresAt: Math.floor(Date.now() / 1000) + t.expires_in,
      };
      saveIntegration(userId, 'whoop', next, connectedAt);
      return { ...next, connectedAt };
    })().finally(() => refreshing.delete(userId));
    refreshing.set(userId, p);
  }
  return p;
}

/** GET from the WHOOP API as this runner (path from /v2…), refreshing the token when needed. */
export async function whoopGet<T>(userId: string, path: string): Promise<T> {
  const { res, text } = await withLogContext({ userId }, () =>
    loggedFetch('whoop', `${API}${path}`, async () => {
      const s = await freshConnection(userId);
      return { headers: { Authorization: `Bearer ${s.accessToken}` } };
    }),
  );
  if (!res.ok) throw new Error(`WHOOP API ${path.split('?')[0]} failed (${res.status}).`);
  return JSON.parse(text) as T;
}

interface Page<T> {
  records: T[];
  next_token?: string | null;
}

/** Every record of a WHOOP collection from `start` on (25 per page, at most `maxPages` pages). */
export async function whoopCollection<T>(userId: string, path: string, start: Date, maxPages = 10): Promise<T[]> {
  const out: T[] = [];
  let next: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const q = new URLSearchParams({ limit: '25', start: start.toISOString() });
    if (next) q.set('nextToken', next);
    const body = await whoopGet<Page<T>>(userId, `${path}?${q}`);
    out.push(...(body.records ?? []));
    next = body.next_token ?? undefined;
    if (!next) break;
  }
  return out;
}

export async function disconnectWhoop(userId: string) {
  if (getIntegration(userId, 'whoop')) {
    // Revoke Runn's access on WHOOP's side too; the connection is removed here either way.
    try {
      const s = await freshConnection(userId);
      await fetch(`${API}/v2/user/access`, { method: 'DELETE', headers: { Authorization: `Bearer ${s.accessToken}` } });
    } catch {
      // already revoked or expired
    }
  }
  deleteIntegration(userId, 'whoop');
}

// ---------- Times ----------

/** WHOOP gives UTC times plus the member's offset ("+02:00", "-0500", "Z"): the local "YYYY-MM-DDTHH:mm:ss". */
export function whoopLocal(utc: string, offset: string | undefined): string {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(offset ?? '');
  const minutes = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  return new Date(Date.parse(utc) + minutes * 60000).toISOString().slice(0, 19);
}
