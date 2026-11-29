// "Continue with Google / Apple" — OpenID Connect authorization-code flow with PKCE and a nonce.
//
// Configuration (.env.local, never committed):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
//   APPLE_SERVICES_ID, APPLE_TEAM_ID, APPLE_KEY_ID, and APPLE_PRIVATE_KEY (the .p8 contents, \n allowed)
//   or APPLE_PRIVATE_KEY_FILE (path to the .p8 file)
// Redirect URIs to register: {APP_ORIGIN}/api/auth/oauth/google/callback and …/apple/callback.
//
// ID tokens are taken straight from the provider's token endpoint over TLS, which OpenID Connect
// allows instead of checking the token signature (OIDC Core §3.1.3.7). Issuer, audience, expiry and
// nonce are still checked.

import { createHash, createPrivateKey, randomBytes, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

export type Provider = 'google' | 'apple';
export const PROVIDERS: Provider[] = ['google', 'apple'];

export class OAuthError extends Error {
  code: string;
  constructor(code: string, message = code) {
    super(message);
    this.code = code;
  }
}

// ---------- configuration ----------

interface GoogleConfig {
  clientId: string;
  clientSecret: string;
}
interface AppleConfig {
  servicesId: string;
  teamId: string;
  keyId: string;
  privateKey: string;
}

export function googleConfig(env = process.env): GoogleConfig | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function appleConfig(env = process.env): AppleConfig | null {
  const servicesId = env.APPLE_SERVICES_ID?.trim();
  const teamId = env.APPLE_TEAM_ID?.trim();
  const keyId = env.APPLE_KEY_ID?.trim();
  let privateKey = env.APPLE_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  if (!privateKey && env.APPLE_PRIVATE_KEY_FILE) {
    try {
      privateKey = readFileSync(env.APPLE_PRIVATE_KEY_FILE, 'utf8').trim();
    } catch {
      privateKey = undefined;
    }
  }
  return servicesId && teamId && keyId && privateKey ? { servicesId, teamId, keyId, privateKey } : null;
}

export const providerStatus = () => ({ google: Boolean(googleConfig()), apple: Boolean(appleConfig()) });

// ---------- PKCE, nonce ----------

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

// ---------- authorize URL ----------

export function authorizeUrl(provider: Provider, o: { redirectUri: string; state: string; verifier: string; nonce: string }): string {
  if (provider === 'google') {
    const cfg = googleConfig();
    if (!cfg) throw new OAuthError('not_configured');
    const q = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: o.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: o.state,
      nonce: o.nonce,
      code_challenge: pkceChallenge(o.verifier),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  }
  const cfg = appleConfig();
  if (!cfg) throw new OAuthError('not_configured');
  const q = new URLSearchParams({
    client_id: cfg.servicesId,
    redirect_uri: o.redirectUri,
    response_type: 'code',
    response_mode: 'form_post', // required by Apple when asking for name/email
    scope: 'name email',
    state: o.state,
    nonce: o.nonce,
    code_challenge: pkceChallenge(o.verifier),
    code_challenge_method: 'S256',
  });
  return `https://appleid.apple.com/auth/authorize?${q}`;
}

// ---------- Apple client secret (ES256 JWT signed with the .p8 key) ----------

const b64url = (v: object | Buffer) => (Buffer.isBuffer(v) ? v : Buffer.from(JSON.stringify(v))).toString('base64url');

export function appleClientSecret(cfg: AppleConfig, now = Math.floor(Date.now() / 1000)): string {
  const header = { alg: 'ES256', kid: cfg.keyId, typ: 'JWT' };
  const claims = { iss: cfg.teamId, iat: now, exp: now + 5 * 60, aud: 'https://appleid.apple.com', sub: cfg.servicesId };
  const input = `${b64url(header)}.${b64url(claims)}`;
  const signature = sign('sha256', Buffer.from(input), { key: createPrivateKey(cfg.privateKey), dsaEncoding: 'ieee-p1363' });
  return `${input}.${b64url(signature)}`;
}

// ---------- token exchange + ID token ----------

export interface Identity {
  provider: Provider;
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
}

export function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const part = jwt.split('.')[1];
  if (!part) throw new OAuthError('bad_token');
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new OAuthError('bad_token');
  }
}

/** Checks issuer, audience, expiry and nonce, and returns the identity. */
export function identityFromClaims(provider: Provider, claims: Record<string, unknown>, o: { audience: string; nonce: string; now?: number }): Identity {
  const now = o.now ?? Math.floor(Date.now() / 1000);
  const issuers = provider === 'google' ? ['https://accounts.google.com', 'accounts.google.com'] : ['https://appleid.apple.com'];
  const aud = claims.aud;
  const audOk = Array.isArray(aud) ? aud.includes(o.audience) : aud === o.audience;
  if (!issuers.includes(String(claims.iss))) throw new OAuthError('bad_token', 'issuer');
  if (!audOk) throw new OAuthError('bad_token', 'audience');
  if (typeof claims.exp !== 'number' || claims.exp < now - 60) throw new OAuthError('bad_token', 'expired');
  if (claims.nonce !== o.nonce) throw new OAuthError('bad_token', 'nonce');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new OAuthError('bad_token', 'subject');
  const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
  if (!email) throw new OAuthError('no_email');
  // Apple sends email_verified as a string.
  const emailVerified = claims.email_verified === true || claims.email_verified === 'true';
  const name = typeof claims.name === 'string' && claims.name.trim() ? claims.name.trim() : null;
  return { provider, sub: claims.sub, email, emailVerified, name };
}

async function postForm(url: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(body) });
  } catch {
    throw new OAuthError('network');
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new OAuthError('exchange_failed', String(json.error ?? res.status));
  return json;
}

export async function exchangeCode(provider: Provider, o: { code: string; verifier: string; redirectUri: string; nonce: string }): Promise<Identity> {
  if (provider === 'google') {
    const cfg = googleConfig();
    if (!cfg) throw new OAuthError('not_configured');
    const tok = await postForm('https://oauth2.googleapis.com/token', {
      code: o.code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: o.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: o.verifier,
    });
    if (typeof tok.id_token !== 'string') throw new OAuthError('bad_token', 'missing id_token');
    return identityFromClaims('google', decodeJwtPayload(tok.id_token), { audience: cfg.clientId, nonce: o.nonce });
  }
  const cfg = appleConfig();
  if (!cfg) throw new OAuthError('not_configured');
  const tok = await postForm('https://appleid.apple.com/auth/token', {
    code: o.code,
    client_id: cfg.servicesId,
    client_secret: appleClientSecret(cfg),
    redirect_uri: o.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: o.verifier,
  });
  if (typeof tok.id_token !== 'string') throw new OAuthError('bad_token', 'missing id_token');
  return identityFromClaims('apple', decodeJwtPayload(tok.id_token), { audience: cfg.servicesId, nonce: o.nonce });
}

/** Apple sends the user's name only on the very first sign-in, as a JSON form field. */
export function appleNameFromForm(user: unknown): string | null {
  if (typeof user !== 'string') return null;
  try {
    const parsed = JSON.parse(user) as { name?: { firstName?: string; lastName?: string } };
    const name = [parsed.name?.firstName, parsed.name?.lastName].filter(Boolean).join(' ').trim();
    return name || null;
  } catch {
    return null;
  }
}
