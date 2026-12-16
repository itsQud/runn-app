import { getIntegration, saveIntegration } from '../db.ts';
import { exchangeOAuth2, refreshDiToken, type GarminTokens } from './auth.ts';
import { nativeHeaders, USER_AGENT } from './http.ts';
import { loggedFetch, withLogContext } from '../requestLog.ts';

const API = 'https://connectapi.garmin.com';

export interface GarminConnection {
  tokens: GarminTokens;
  displayName: string;
  fullName?: string;
  mcpToken: string; // bearer token protecting this runner's Garmin MCP endpoint
}

/** Fresh tokens (refreshed when about to expire) and the headers that go with them. */
async function authorize(tokens: GarminTokens, onRefresh?: (t: GarminTokens) => void): Promise<Record<string, string>> {
  const now = Date.now() / 1000;
  if (tokens.di) {
    let di = tokens.di;
    if (di.expires_at - 15 * 60 < now) {
      di = await refreshDiToken(di);
      onRefresh?.({ di });
    }
    return nativeHeaders({ Authorization: `Bearer ${di.access_token}`, Accept: 'application/json' });
  }
  if (!tokens.oauth1 || !tokens.oauth2) throw new Error('Garmin is not connected.');
  let oauth2 = tokens.oauth2;
  if (oauth2.expires_at - 60 < now) {
    oauth2 = await exchangeOAuth2(tokens.oauth1);
    onRefresh?.({ ...tokens, oauth2 });
  }
  return { Authorization: `Bearer ${oauth2.access_token}`, 'User-Agent': USER_AGENT };
}

/** Calls the Garmin Connect API with the given tokens, refreshing the access token when it is about to expire. */
export async function garminGet<T>(path: string, tokens: GarminTokens, onRefresh?: (t: GarminTokens) => void): Promise<T> {
  const { res, text } = await loggedFetch('garmin', `${API}${path}`, async () => ({ headers: await authorize(tokens, onRefresh) }));
  if (!res.ok) throw new Error(`Garmin API ${path} failed (${res.status}).`);
  return JSON.parse(text) as T;
}

/** Same as garminGet but uses (and updates) the runner's stored connection. */
export function userGarminGet<T>(userId: string, path: string): Promise<T> {
  const garmin = getIntegration<GarminConnection>(userId, 'garmin');
  if (!garmin) throw new Error('Garmin is not connected.');
  const { connectedAt, ...data } = garmin;
  return withLogContext({ userId }, () => garminGet<T>(path, data.tokens, (tokens) => saveIntegration(userId, 'garmin', { ...data, tokens }, connectedAt)));
}

/** Writes to the runner's Garmin Connect account (create/schedule/delete workouts). Returns parsed JSON or null. */
export async function userGarminRequest<T = unknown>(userId: string, method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T | null> {
  const garmin = getIntegration<GarminConnection>(userId, 'garmin');
  if (!garmin) throw new Error('Garmin is not connected.');
  const { connectedAt, ...data } = garmin;
  const { res, text } = await withLogContext({ userId }, () =>
    loggedFetch(
      'garmin',
      `${API}${path}`,
      async () => ({
        method,
        headers: {
          ...(await authorize(data.tokens, (tokens) => saveIntegration(userId, 'garmin', { ...data, tokens }, connectedAt))),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      }),
      { logBody: body },
    ),
  );
  if (!res.ok && !(method === 'DELETE' && res.status === 404)) throw new Error(`Garmin API ${method} ${path} failed (${res.status}).`);
  return text ? (JSON.parse(text) as T) : null;
}

export interface GarminProfile {
  displayName: string;
  fullName?: string;
}
