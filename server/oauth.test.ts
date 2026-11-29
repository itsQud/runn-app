import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import express from 'express';
import { appleClientSecret, appleNameFromForm, authorizeUrl, identityFromClaims, OAuthError, pkceChallenge } from './oauth.ts';
import { oauthRouter } from './routes/oauth.ts';
import { get } from './db.ts';

const claims = (over: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com',
  aud: 'client-123',
  exp: 2_000_000_000,
  nonce: 'n-1',
  sub: 'google-sub-1',
  email: 'Ieva@Example.com',
  email_verified: true,
  name: 'Ieva Runner',
  ...over,
});

test('ID token claims: valid ones give the identity, bad ones are rejected', () => {
  const id = identityFromClaims('google', claims(), { audience: 'client-123', nonce: 'n-1', now: 1_900_000_000 });
  assert.deepEqual(id, { provider: 'google', sub: 'google-sub-1', email: 'ieva@example.com', emailVerified: true, name: 'Ieva Runner' });
  const bad = (over: Record<string, unknown>, nonce = 'n-1') =>
    assert.throws(() => identityFromClaims('google', claims(over), { audience: 'client-123', nonce, now: 1_900_000_000 }), OAuthError);
  bad({ iss: 'https://evil.example' });
  bad({ aud: 'someone-else' });
  bad({ exp: 1_800_000_000 });
  bad({}, 'other-nonce');
  bad({ email: undefined });
  // Apple sends email_verified as a string and its own issuer.
  const apple = identityFromClaims('apple', claims({ iss: 'https://appleid.apple.com', email_verified: 'true', name: undefined }), { audience: 'client-123', nonce: 'n-1', now: 1_900_000_000 });
  assert.equal(apple.emailVerified, true);
  assert.equal(apple.name, null);
});

test('Apple client secret is an ES256 JWT that verifies with the key', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const jwt = appleClientSecret({ servicesId: 'lt.runn.web', teamId: 'TEAM123', keyId: 'KEY123', privateKey: pem }, 1_700_000_000);
  const [h, p, s] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url').toString()), { alg: 'ES256', kid: 'KEY123', typ: 'JWT' });
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  assert.equal(payload.iss, 'TEAM123');
  assert.equal(payload.sub, 'lt.runn.web');
  assert.equal(payload.aud, 'https://appleid.apple.com');
  assert.ok(payload.exp > payload.iat);
  assert.ok(verify('sha256', Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
});

test('Apple name form field and Google authorize URL', () => {
  assert.equal(appleNameFromForm(JSON.stringify({ name: { firstName: 'Ieva', lastName: 'Kazlauskė' } })), 'Ieva Kazlauskė');
  assert.equal(appleNameFromForm('not json'), null);
  process.env.GOOGLE_CLIENT_ID = 'client-123';
  process.env.GOOGLE_CLIENT_SECRET = 'secret';
  const url = new URL(authorizeUrl('google', { redirectUri: 'http://localhost:5173/api/auth/oauth/google/callback', state: 's', verifier: 'v'.repeat(48), nonce: 'n' }));
  assert.equal(url.hostname, 'accounts.google.com');
  assert.equal(url.searchParams.get('code_challenge'), pkceChallenge('v'.repeat(48)));
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('scope'), 'openid email profile');
});

// ---------- full Google flow against a fake token endpoint ----------

let base = '';
let server: ReturnType<express.Express['listen']>;
const realFetch = globalThis.fetch;
let nextIdToken = '';

before(async () => {
  process.env.GOOGLE_CLIENT_ID = 'client-123';
  process.env.GOOGLE_CLIENT_SECRET = 'secret';
  const app = express();
  app.use(express.json());
  app.use('/api', oauthRouter('http://app.test'));
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input) === 'https://oauth2.googleapis.com/token') {
      const body = new URLSearchParams(String(init?.body));
      assert.equal(body.get('grant_type'), 'authorization_code');
      assert.ok(body.get('code_verifier'), 'PKCE verifier is sent');
      return new Response(JSON.stringify({ id_token: nextIdToken }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return realFetch(input, init);
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
  server.close();
});

const jwt = (payload: object) => `e30.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`;
async function startFlow(query: string) {
  const res = await realFetch(`${base}/api/auth/oauth/google/start?${query}`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  const to = new URL(res.headers.get('location')!);
  return { state: to.searchParams.get('state')!, nonce: to.searchParams.get('nonce')! };
}
const callback = (q: Record<string, string>) => realFetch(`${base}/api/auth/oauth/google/callback?${new URLSearchParams(q)}`, { redirect: 'manual' });

test('new Google user from the login page chooses a role, then signs in again directly', async () => {
  const { state, nonce } = await startFlow('mode=login&lang=en');
  nextIdToken = jwt(claims({ nonce, sub: 'g-new', email: 'new.runner@example.com', name: 'New Runner' }));
  const cb = await callback({ state, code: 'abc' });
  assert.equal(cb.status, 303);
  const pendingUrl = cb.headers.get('location')!;
  assert.match(pendingUrl, /^http:\/\/app\.test\/#\/signup\?oauth=/);
  const token = pendingUrl.split('oauth=')[1];

  const info = (await (await realFetch(`${base}/api/auth/oauth/pending/${token}`)).json()) as { email: string };
  assert.equal(info.email, 'new.runner@example.com');

  const done = await realFetch(`${base}/api/auth/oauth/complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, role: 'trainer' }) });
  assert.equal(done.status, 201);
  assert.match(done.headers.get('set-cookie') ?? '', /runn_session=/);
  const user = get<{ role: string; google_sub: string; language: string }>("SELECT role, google_sub, language FROM users WHERE email = 'new.runner@example.com'");
  assert.deepEqual({ ...user }, { role: 'trainer', google_sub: 'g-new', language: 'en' });

  // The pending link is single use.
  assert.equal((await realFetch(`${base}/api/auth/oauth/pending/${token}`)).status, 410);

  // Next time: straight in.
  const again = await startFlow('mode=login');
  nextIdToken = jwt(claims({ nonce: again.nonce, sub: 'g-new', email: 'new.runner@example.com' }));
  const cb2 = await callback({ state: again.state, code: 'def' });
  assert.equal(cb2.headers.get('location'), 'http://app.test/#/');
  assert.match(cb2.headers.get('set-cookie') ?? '', /runn_session=/);
});

test('sign-up page with a role creates the account immediately', async () => {
  const { state, nonce } = await startFlow('mode=signup&role=runner');
  nextIdToken = jwt(claims({ nonce, sub: 'g-direct', email: 'direct@example.com' }));
  const cb = await callback({ state, code: 'x' });
  assert.equal(cb.headers.get('location'), 'http://app.test/#/');
  assert.equal(get<{ role: string }>("SELECT role FROM users WHERE email = 'direct@example.com'")?.role, 'runner');
});

test('state is single use, wrong nonce and cancellations are refused', async () => {
  const { state, nonce } = await startFlow('mode=login');
  nextIdToken = jwt(claims({ nonce: 'not-the-nonce' }));
  assert.equal((await callback({ state, code: 'x' })).headers.get('location'), 'http://app.test/#/login?oauth_error=bad_token');
  // The same state cannot be replayed.
  nextIdToken = jwt(claims({ nonce }));
  assert.equal((await callback({ state, code: 'x' })).headers.get('location'), 'http://app.test/#/login?oauth_error=expired');
  // Forged state.
  assert.equal((await callback({ state: 'made-up', code: 'x' })).headers.get('location'), 'http://app.test/#/login?oauth_error=expired');
  // User pressed cancel at Google.
  const s2 = await startFlow('mode=login');
  assert.equal((await callback({ state: s2.state, error: 'access_denied' })).headers.get('location'), 'http://app.test/#/login?oauth_error=cancelled');
});
