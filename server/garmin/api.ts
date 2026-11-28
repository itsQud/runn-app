import { getIntegration, saveIntegration } from '../db.ts';
import { exchangeOAuth2, type GarminTokens } from './auth.ts';
import { USER_AGENT } from './http.ts';

const API = 'https://connectapi.garmin.com';

export interface GarminConnection {
  tokens: GarminTokens;
  displayName: string;
  fullName?: string;
  mcpToken: string; // bearer token protecting this runner's Garmin MCP endpoint
}

/** Calls the Garmin Connect API with the given tokens, refreshing the access token when it is about to expire. */
export async function garminGet<T>(path: string, tokens: GarminTokens, onRefresh?: (t: GarminTokens) => void): Promise<T> {
  let current = tokens;
  if (current.oauth2.expires_at - 60 < Date.now() / 1000) {
    current = { ...current, oauth2: await exchangeOAuth2(current.oauth1) };
    onRefresh?.(current);
  }
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${current.oauth2.access_token}`, 'User-Agent': USER_AGENT },
  });
  if (!res.ok) throw new Error(`Garmin API ${path} failed (${res.status}).`);
  return (await res.json()) as T;
}

/** Same as garminGet but uses (and updates) the runner's stored connection. */
export function userGarminGet<T>(userId: string, path: string): Promise<T> {
  const garmin = getIntegration<GarminConnection>(userId, 'garmin');
  if (!garmin) throw new Error('Garmin is not connected.');
  const { connectedAt, ...data } = garmin;
  return garminGet<T>(path, data.tokens, (tokens) => saveIntegration(userId, 'garmin', { ...data, tokens }, connectedAt));
}

export interface GarminProfile {
  displayName: string;
  fullName?: string;
}
