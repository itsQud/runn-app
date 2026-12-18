// Oura Ring (API v2, OAuth 2). The client secret never leaves this server.
//
// What Runn imports:
//   - sleep (time, stages, score), lowest heart rate in the night, average HRV and the Oura readiness
//     score with the body temperature deviation, into the same "mornings" as Garmin (see wellness.ts)
//   - workouts (runs, walks, rides …) as activities, merged with the same workout from Garmin or Strava
//
// Oura's refresh tokens are single use: every refresh returns a new one, which is saved at once, and
// two requests for the same runner never refresh at the same time.

import { randomUUID } from 'node:crypto';
import { deleteIntegration, get, getIntegration, getSetting, saveIntegration, setSetting } from './db.ts';
import { loggedFetch, withLogContext } from './requestLog.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import { saveWellness, type WellnessDay } from './wellness.ts';

const AUTHORIZE_URL = 'https://cloud.ouraring.com/oauth/authorize';
const TOKEN_URL = 'https://api.ouraring.com/oauth/token';
const REVOKE_URL = 'https://api.ouraring.com/oauth/revoke';
const API = 'https://api.ouraring.com/v2/usercollection';
export const OURA_SCOPES = 'email personal daily workout';

export interface OuraAppConfig {
  clientId: string;
  clientSecret: string;
}

export interface OuraConnection {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix seconds
  user: { id: string; email: string | null };
}

const pendingStates = new Map<string, { userId: string; created: number }>();
const STATE_TTL_MS = 10 * 60 * 1000;

export function ouraApp(): OuraAppConfig | undefined {
  if (process.env.OURA_CLIENT_ID && process.env.OURA_CLIENT_SECRET) {
    return { clientId: process.env.OURA_CLIENT_ID, clientSecret: process.env.OURA_CLIENT_SECRET };
  }
  return getSetting<OuraAppConfig>('ouraApp');
}

export function saveOuraApp(app: OuraAppConfig) {
  setSetting('ouraApp', app);
}

export function ouraAuthorizeUrl(userId: string, redirectUri: string): string {
  const app = ouraApp();
  if (!app) throw new Error('Oura is not set up yet.');
  const state = randomUUID();
  pendingStates.set(state, { userId, created: Date.now() });
  const params = new URLSearchParams({ client_id: app.clientId, redirect_uri: redirectUri, response_type: 'code', scope: OURA_SCOPES, state });
  return `${AUTHORIZE_URL}?${params}`;
}

/** Returns the user who started this OAuth flow, if the state is valid. */
export function consumeOuraState(state: string | undefined): string | undefined {
  if (!state) return undefined;
  const entry = pendingStates.get(state);
  pendingStates.delete(state);
  return entry && Date.now() - entry.created < STATE_TTL_MS ? entry.userId : undefined;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const app = ouraApp();
  if (!app) throw new Error('Oura is not set up yet.');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, ...body }),
  });
  if (!res.ok) {
    if (res.status === 400 || res.status === 401) throw new Error('Oura rejected the app credentials or the sign-in code.');
    throw new Error(`Oura token request failed (${res.status}).`);
  }
  return (await res.json()) as TokenResponse;
}

const expiry = (expiresIn: number) => Math.floor(Date.now() / 1000) + (expiresIn || 86400);

export async function exchangeOuraCode(userId: string, code: string, redirectUri: string) {
  const tk = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri });
  const connection: OuraConnection = { accessToken: tk.access_token, refreshToken: tk.refresh_token, expiresAt: expiry(tk.expires_in), user: { id: '', email: null } };
  saveIntegration(userId, 'oura', connection);
  // Who signed in (needs the "personal"/"email" scopes; the connection works without it).
  const me = await ouraGet<{ id?: string; email?: string | null }>(userId, '/personal_info').catch(() => null);
  if (me) {
    const stored = getIntegration<OuraConnection>(userId, 'oura');
    if (stored) {
      const { connectedAt, ...c } = stored;
      saveIntegration(userId, 'oura', { ...c, user: { id: me.id ?? '', email: me.email ?? null } }, connectedAt);
    }
  }
}

/** Checks the Client ID + Secret look right by asking Oura with a dummy code: only bad credentials say "invalid_client". */
export async function verifyOuraCredentials(app: OuraAppConfig): Promise<boolean> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, code: 'invalid', grant_type: 'authorization_code', redirect_uri: 'https://invalid.example' }),
  });
  if (res.status === 401) return false;
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return body.error !== 'invalid_client';
}

// One refresh at a time per runner: Oura refresh tokens work only once.
const refreshing = new Map<string, Promise<void>>();

async function freshToken(userId: string): Promise<string> {
  const pending = refreshing.get(userId);
  if (pending) await pending;
  const stored = getIntegration<OuraConnection>(userId, 'oura');
  if (!stored) throw new Error('Oura is not connected.');
  if (stored.expiresAt - 120 > Date.now() / 1000) return stored.accessToken;
  const job = (async () => {
    const { connectedAt, ...c } = stored;
    const tk = await tokenRequest({ grant_type: 'refresh_token', refresh_token: c.refreshToken });
    saveIntegration(userId, 'oura', { ...c, accessToken: tk.access_token, refreshToken: tk.refresh_token ?? c.refreshToken, expiresAt: expiry(tk.expires_in) }, connectedAt);
  })();
  refreshing.set(userId, job);
  try {
    await job;
  } finally {
    refreshing.delete(userId);
  }
  return getIntegration<OuraConnection>(userId, 'oura')!.accessToken;
}

/** GET from the Oura API as this runner, refreshing the token when needed. `path` starts after /v2/usercollection. */
export async function ouraGet<T>(userId: string, path: string): Promise<T> {
  const { res, text } = await withLogContext({ userId }, () =>
    loggedFetch('oura', `${API}${path}`, async () => ({ headers: { Authorization: `Bearer ${await freshToken(userId)}` } })),
  );
  if (!res.ok) throw new Error(`Oura API ${path.split('?')[0]} failed (${res.status}).`);
  return JSON.parse(text) as T;
}

/** Every page of a list endpoint (start_date inclusive; end_date is passed a day later so today is always in). */
export async function ouraList<T>(userId: string, collection: string, from: string, to: string): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = null;
  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({ start_date: from, end_date: addDays(to, 1) });
    if (next) params.set('next_token', next);
    const body: { data?: T[]; next_token?: string | null } = await ouraGet(userId, `/${collection}?${params}`);
    out.push(...(body.data ?? []));
    next = body.next_token ?? null;
    if (!next) break;
  }
  return out;
}

export async function disconnectOura(userId: string) {
  const c = getIntegration<OuraConnection>(userId, 'oura');
  if (c) {
    await fetch(`${REVOKE_URL}?${new URLSearchParams({ access_token: c.accessToken })}`, { method: 'POST' }).catch(() => {});
  }
  deleteIntegration(userId, 'oura');
}

// ---------- Parsing (pure, tested) ----------

export interface OuraSleepRaw {
  day: string;
  type?: string | null; // long_sleep, sleep, late_nap, rest, deleted
  total_sleep_duration?: number | null;
  deep_sleep_duration?: number | null;
  rem_sleep_duration?: number | null;
  light_sleep_duration?: number | null;
  awake_time?: number | null;
  average_hrv?: number | null;
  lowest_heart_rate?: number | null;
}
export interface OuraDailySleepRaw {
  day: string;
  score?: number | null;
}
export interface OuraReadinessRaw {
  day: string;
  score?: number | null;
  temperature_deviation?: number | null;
}

const pos = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The main night of each day (Oura dates a night by the morning it ended), with that day's scores. */
export function parseOuraWellness(dates: string[], sleeps: OuraSleepRaw[], dailySleep: OuraDailySleepRaw[], readiness: OuraReadinessRaw[]): WellnessDay[] {
  return dates.map((date) => {
    const nights = sleeps.filter((s) => s.day === date && s.type !== 'deleted' && s.type !== 'rest');
    // The long sleep counts; without one, the longest sleep period of the day (naps don't).
    const main =
      nights.find((s) => s.type === 'long_sleep') ??
      nights.filter((s) => s.type !== 'late_nap').sort((a, b) => (b.total_sleep_duration ?? 0) - (a.total_sleep_duration ?? 0))[0];
    const score = dailySleep.find((d) => d.day === date);
    const ready = readiness.find((d) => d.day === date);
    return {
      date,
      sleepS: pos(main?.total_sleep_duration),
      deepS: pos(main?.deep_sleep_duration),
      remS: pos(main?.rem_sleep_duration),
      lightS: pos(main?.light_sleep_duration),
      awakeS: pos(main?.awake_time),
      sleepScore: pos(score?.score),
      restingHr: pos(main?.lowest_heart_rate),
      hrvMs: pos(main?.average_hrv),
      hrvStatus: null,
      hrvBaselineLow: null,
      hrvBaselineHigh: null,
      bodyBattery: null,
      stressAvg: null,
      readinessScore: pos(ready?.score),
      tempDeviation: num(ready?.temperature_deviation),
    };
  });
}

// ---------- Import ----------

/**
 * Imports the last few mornings from Oura. The first import fetches four weeks so there is a personal
 * baseline to compare with; later ones refresh the last three days.
 */
export async function syncOuraWellness(userId: string, today = todayLocal()): Promise<number> {
  if (!getIntegration(userId, 'oura')) return 0;
  const known = get<{ c: number }>('SELECT COUNT(*) AS c FROM wellness_oura WHERE user_id = ? AND date >= ?', userId, addDays(today, -28))?.c ?? 0;
  const days = known >= 7 ? 3 : 28;
  const from = addDays(today, -(days - 1));
  const dates = Array.from({ length: days }, (_, i) => addDays(today, -i));
  const [sleeps, dailySleep, ready] = await Promise.all([
    ouraList<OuraSleepRaw>(userId, 'sleep', from, today),
    ouraList<OuraDailySleepRaw>(userId, 'daily_sleep', from, today).catch(() => []),
    ouraList<OuraReadinessRaw>(userId, 'daily_readiness', from, today).catch(() => []),
  ]);
  const out = parseOuraWellness(dates, sleeps, dailySleep, ready);
  saveWellness(userId, out, 'oura');
  return out.filter((d) => d.sleepS != null || d.hrvMs != null || d.readinessScore != null).length;
}
