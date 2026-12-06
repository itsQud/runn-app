import { createHmac, randomUUID } from 'node:crypto';
import OAuth from 'oauth-1.0a';
import { CookieSession, MOBILE_USER_AGENT, nativeHeaders } from './http.ts';
import { t } from '../i18n.ts';

// Garmin Connect sign-in, following the flow used by the open-source `garth`
// library (MIT). Garmin offers no public OAuth for individuals, so this signs in
// the way the Garmin Connect mobile app does. The password is sent to Garmin
// once and never stored; we keep only the resulting tokens.

const DOMAIN = 'garmin.com';
const SSO = `https://sso.${DOMAIN}/sso`;
const SSO_EMBED = `${SSO}/embed`;
const OAUTH_BASE = `https://connectapi.${DOMAIN}/oauth-service/oauth`;
const CONSUMER_URL = 'https://thegarth.s3.amazonaws.com/oauth_consumer.json';

const EMBED_PARAMS = new URLSearchParams({ id: 'gauth-widget', embedWidget: 'true', gauthHost: SSO });
const SIGNIN_PARAMS = new URLSearchParams({
  id: 'gauth-widget',
  embedWidget: 'true',
  gauthHost: SSO_EMBED,
  service: SSO_EMBED,
  source: SSO_EMBED,
  redirectAfterAccountLoginUrl: SSO_EMBED,
  redirectAfterAccountCreationUrl: SSO_EMBED,
});

export interface OAuth1Token {
  oauth_token: string;
  oauth_token_secret: string;
  mfa_token?: string;
}

export interface OAuth2Token {
  access_token: string;
  refresh_token: string;
  expires_at: number; // unix seconds
}

/** 2026 sign-in: a DI OAuth2 token from diauth.garmin.com (about a day) plus a rotating refresh token. */
export interface DiToken {
  access_token: string;
  refresh_token: string;
  client_id: string;
  expires_at: number; // unix seconds
}

/** Either the current DI token, or (connections made before December 2026) the older OAuth1 + OAuth2 pair. */
export interface GarminTokens {
  di?: DiToken;
  oauth1?: OAuth1Token;
  oauth2?: OAuth2Token;
}

export type LoginResult = { kind: 'done'; tokens: GarminTokens } | { kind: 'mfa'; loginId: string };

export class GarminAuthError extends Error {}

// ---- OAuth 1 consumer (shared Garmin Connect app key published by garth) ----

let consumerPromise: Promise<{ key: string; secret: string }> | undefined;
function getConsumer() {
  consumerPromise ??= fetch(CONSUMER_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`consumer ${r.status}`);
      return r.json() as Promise<{ consumer_key: string; consumer_secret: string }>;
    })
    .then((c) => ({ key: c.consumer_key, secret: c.consumer_secret }))
    .catch((err) => {
      consumerPromise = undefined;
      throw err;
    });
  return consumerPromise;
}

async function oauthClient() {
  const consumer = await getConsumer();
  return new OAuth({
    consumer,
    signature_method: 'HMAC-SHA1',
    hash_function: (base, key) => createHmac('sha1', key).update(base).digest('base64'),
  });
}

// ---- Sign-in steps ----

const csrfOf = (html: string) => /name="_csrf"\s+value="(.+?)"/.exec(html)?.[1];
const titleOf = (html: string) => /<title>(.+?)<\/title>/.exec(html)?.[1] ?? '';
const ticketOf = (html: string) => /embed\?ticket=([^"]+)"/.exec(html)?.[1];

interface PendingLogin {
  session: CookieSession;
  html: string;
  createdAt: number;
}
const pending = new Map<string, PendingLogin>();
const PENDING_TTL_MS = 5 * 60 * 1000;

function prunePending() {
  const now = Date.now();
  for (const [id, p] of pending) if (now - p.createdAt > PENDING_TTL_MS) pending.delete(id);
}

export async function startLogin(email: string, password: string): Promise<LoginResult> {
  const session = new CookieSession();
  await session.request(`${SSO_EMBED}?${EMBED_PARAMS}`);
  const signinPage = await session.request(`${SSO}/signin?${SIGNIN_PARAMS}`);
  const csrf = csrfOf(signinPage.text);
  if (!csrf) throw new GarminAuthError(t('Garmin sign-in page changed or is unavailable. Try again later.'));

  const res = await session.request(`${SSO}/signin?${SIGNIN_PARAMS}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: email, password, embed: 'true', _csrf: csrf }),
  });

  const title = titleOf(res.text);
  if (title.includes('MFA')) {
    prunePending();
    const loginId = randomUUID();
    pending.set(loginId, { session, html: res.text, createdAt: Date.now() });
    return { kind: 'mfa', loginId };
  }
  return { kind: 'done', tokens: await finish(res.text, title) };
}

export async function submitMfa(loginId: string, code: string): Promise<GarminTokens> {
  const p = pending.get(loginId);
  if (!p || Date.now() - p.createdAt > PENDING_TTL_MS) {
    pending.delete(loginId);
    throw new GarminAuthError(t('The sign-in timed out. Please start again.'));
  }
  const csrf = csrfOf(p.html);
  if (!csrf) throw new GarminAuthError(t('Garmin verification page changed. Please start again.'));

  const res = await p.session.request(`${SSO}/verifyMFA/loginEnterMfaCode?${SIGNIN_PARAMS}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ 'mfa-code': code, embed: 'true', _csrf: csrf, fromPage: 'setupEnterMfaCode' }),
  });
  const title = titleOf(res.text);
  if (title.includes('MFA')) {
    p.html = res.text; // wrong code: allow another try
    throw new GarminAuthError(t('That code did not work. Check it and try again.'));
  }
  pending.delete(loginId);
  return finish(res.text, title);
}

async function finish(html: string, title: string): Promise<GarminTokens> {
  if (title !== 'Success') {
    console.warn('[garmin] sign-in page title:', title.slice(0, 80));
    if (/locked/i.test(html)) throw new GarminAuthError(t('Your Garmin account is locked. Unlock it at connect.garmin.com, then try again.'));
    // Garmin (Cloudflare) sometimes blocks or rate-limits sign-ins, especially from cloud servers.
    if (/too many|rate limit|just a moment|cloudflare|access denied/i.test(`${title} ${html.slice(0, 4000)}`)) {
      throw new GarminAuthError(t('Garmin is temporarily refusing sign-ins from this server. Wait a few minutes and try again.'));
    }
    throw new GarminAuthError(t('Garmin did not accept that email and password.'));
  }
  const ticket = ticketOf(html);
  if (!ticket) throw new GarminAuthError(t('Garmin sign-in did not return a ticket. Try again.'));
  // Since 2026 Garmin refuses the older OAuth1 "preauthorized" step from many servers (429), so the
  // ticket goes to the DI token service first, as the current Garmin Connect app does. The ticket can
  // be used only once: if DI accepted it but failed later, there is no point trying the old way.
  try {
    return { di: await exchangeServiceTicket(ticket) };
  } catch (err) {
    console.warn('[garmin] DI token exchange failed, trying the older sign-in:', err instanceof Error ? err.message : err);
  }
  const oauth1 = await getOAuth1(ticket);
  const oauth2 = await exchangeOAuth2(oauth1);
  return { oauth1, oauth2 };
}

// ---- DI OAuth2 (current Garmin Connect app) ----

const DI_TOKEN_URL = 'https://diauth.garmin.com/di-oauth2-service/oauth/token';
const DI_GRANT_TYPE = 'https://connectapi.garmin.com/di-oauth2-service/oauth/grant/service_ticket';
const DI_CLIENT_IDS = ['GARMIN_CONNECT_MOBILE_ANDROID_DI_2025Q2', 'GARMIN_CONNECT_MOBILE_ANDROID_DI_2024Q4', 'GARMIN_CONNECT_MOBILE_ANDROID_DI', 'GARMIN_CONNECT_MOBILE_IOS_DI'];

function diPost(clientId: string, data: Record<string, string>) {
  return fetch(DI_TOKEN_URL, {
    method: 'POST',
    headers: nativeHeaders({
      Authorization: `Basic ${Buffer.from(`${clientId}:`).toString('base64')}`,
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cache-Control': 'no-cache',
    }),
    body: new URLSearchParams(data),
  });
}

/** The client id Garmin wrote into the token (it can differ from the one we asked with). */
function jwtClaims(token: string): { client_id?: string; exp?: number } {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
  } catch {
    return {};
  }
}

function toDiToken(body: { access_token: string; refresh_token?: string; expires_in?: number }, clientId: string, previousRefresh?: string): DiToken {
  const claims = jwtClaims(body.access_token);
  const expiresAt = Number(claims.exp) || Math.floor(Date.now() / 1000) + (body.expires_in ?? 3600);
  return { access_token: body.access_token, refresh_token: body.refresh_token ?? previousRefresh ?? '', client_id: claims.client_id ?? clientId, expires_at: expiresAt };
}

/** Swaps the sign-in ticket for a DI OAuth2 token. The service URL must match the one the ticket was issued for. */
async function exchangeServiceTicket(ticket: string): Promise<DiToken> {
  for (const clientId of DI_CLIENT_IDS) {
    const res = await diPost(clientId, { client_id: clientId, service_ticket: ticket, grant_type: DI_GRANT_TYPE, service_url: SSO_EMBED });
    if (res.status === 429) throw new GarminAuthError(t('Garmin is temporarily refusing sign-ins from this server. Wait a few minutes and try again.'));
    if (!res.ok) continue;
    const body = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
    if (body.access_token) return toDiToken(body as { access_token: string }, clientId);
  }
  throw new GarminAuthError('Garmin DI token exchange failed for every client id.');
}

/** Gets a new DI access token with the refresh token (Garmin rotates the refresh token too). */
export async function refreshDiToken(di: DiToken): Promise<DiToken> {
  const res = await diPost(di.client_id, { grant_type: 'refresh_token', client_id: di.client_id, refresh_token: di.refresh_token });
  if (!res.ok) throw new GarminAuthError(t('Garmin sign-in has expired. Connect Garmin again.'));
  return toDiToken((await res.json()) as { access_token: string; refresh_token?: string; expires_in?: number }, di.client_id, di.refresh_token);
}

async function getOAuth1(ticket: string): Promise<OAuth1Token> {
  const oauth = await oauthClient();
  const url = `${OAUTH_BASE}/preauthorized?${new URLSearchParams({
    ticket,
    'login-url': SSO_EMBED,
    'accepts-mfa-tokens': 'true',
  })}`;
  // Garmin rate-limits this step (429), especially from cloud servers. Wait and try again a couple of
  // times before giving up; each attempt needs a freshly signed request.
  let res: Response | undefined;
  for (const wait of [0, 4000, 10000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    res = await fetch(url, {
      headers: { ...oauth.toHeader(oauth.authorize({ url, method: 'GET' })), 'User-Agent': MOBILE_USER_AGENT },
    });
    if (res.status !== 429) break;
    console.warn(`[garmin] token step rate-limited (429), ${wait ? 'retried' : 'will retry'}`);
  }
  if (res!.status === 429) throw new GarminAuthError(t('Garmin is temporarily refusing sign-ins from this server. Wait a few minutes and try again.'));
  if (!res!.ok) throw new GarminAuthError(t('Garmin sign-in failed at the last step ({status}). Try again.', { status: String(res!.status) }));
  const parsed = Object.fromEntries(new URLSearchParams(await res!.text()));
  return {
    oauth_token: parsed.oauth_token,
    oauth_token_secret: parsed.oauth_token_secret,
    mfa_token: parsed.mfa_token || undefined,
  };
}

/** Swaps the long-lived OAuth1 token for a short-lived OAuth2 access token. */
export async function exchangeOAuth2(oauth1: OAuth1Token): Promise<OAuth2Token> {
  const oauth = await oauthClient();
  const url = `${OAUTH_BASE}/exchange/user/2.0`;
  const data: Record<string, string> = oauth1.mfa_token ? { mfa_token: oauth1.mfa_token } : {};
  const auth = oauth.authorize({ url, method: 'POST', data }, { key: oauth1.oauth_token, secret: oauth1.oauth_token_secret });
  const res = await fetch(url, {
    method: 'POST',
    headers: { ...oauth.toHeader(auth), 'User-Agent': MOBILE_USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(data),
  });
  if (res.status === 429) throw new GarminAuthError(t('Garmin is temporarily refusing sign-ins from this server. Wait a few minutes and try again.'));
  if (!res.ok) throw new GarminAuthError(`Garmin token exchange failed (${res.status}).`);
  const tok = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number };
  return { access_token: tok.access_token, refresh_token: tok.refresh_token, expires_at: Math.floor(Date.now() / 1000) + tok.expires_in };
}
