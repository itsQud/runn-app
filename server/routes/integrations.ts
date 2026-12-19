import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { requireRole, requireUser } from '../auth.ts';
import { all, deleteIntegration, getIntegration, saveIntegration } from '../db.ts';
import { syncActivities } from '../activities.ts';
import { startLogin, submitMfa, type GarminTokens } from '../garmin/auth.ts';
import { garminGet, type GarminConnection, type GarminProfile } from '../garmin/api.ts';
import { createGarminMcpServer } from '../garmin/mcp.ts';
import {
  authorizeUrl,
  consumeState,
  disconnectStrava,
  exchangeCode,
  saveStravaApp,
  stravaApp,
  verifyAppCredentials,
  type StravaConnection,
} from '../strava.ts';
import { consumeSuuntoState, disconnectSuunto, exchangeSuuntoCode, suuntoApp, suuntoAuthorizeUrl, type SuuntoConnection } from '../suunto.ts';
import {
  consumeOuraState,
  disconnectOura,
  exchangeOuraCode,
  ouraApp,
  ouraAuthorizeUrl,
  saveOuraApp,
  verifyOuraCredentials,
  type OuraConnection,
} from '../oura.ts';
import { consumeWhoopState, disconnectWhoop, exchangeWhoopCode, whoopApp, whoopAuthorizeUrl, type WhoopConnection } from '../whoop.ts';
import { HttpError } from '../auth.ts';
import { route, str } from './util.ts';
import { t } from '../i18n.ts';

export function integrationsRouter(appOrigin: string) {
  const r = Router();
  const runnerOnly = [requireUser, requireRole('runner')];

  // Sync in the background after connecting so the first view isn't empty.
  const backgroundSync = (userId: string) => {
    syncActivities(userId).catch((err) => console.error('[sync]', err));
  };

  r.get(
    '/integrations',
    ...runnerOnly,
    route((req, res) => {
      const id = req.user!.id;
      const garmin = getIntegration<GarminConnection>(id, 'garmin');
      const strava = getIntegration<StravaConnection>(id, 'strava');
      const suunto = getIntegration<SuuntoConnection>(id, 'suunto');
      const whoop = getIntegration<WhoopConnection>(id, 'whoop');
      const oura = getIntegration<OuraConnection>(id, 'oura');
      res.json({
        garmin: garmin
          ? {
              connected: true,
              displayName: garmin.fullName || garmin.displayName,
              connectedAt: garmin.connectedAt,
              mcpUrl: `${appOrigin}/mcp/garmin`,
              mcpToken: garmin.mcpToken,
            }
          : { connected: false },
        strava: strava
          ? { connected: true, configured: true, athlete: strava.athlete, connectedAt: strava.connectedAt }
          : { connected: false, configured: Boolean(stravaApp()) },
        suunto: suunto
          ? { connected: true, configured: true, username: suunto.username, connectedAt: suunto.connectedAt }
          : { connected: false, configured: Boolean(suuntoApp()) },
        whoop: whoop
          ? { connected: true, configured: true, user: whoop.user, connectedAt: whoop.connectedAt }
          : { connected: false, configured: Boolean(whoopApp()) },
        oura: oura
          ? { connected: true, configured: true, email: oura.user?.email ?? null, connectedAt: oura.connectedAt }
          : { connected: false, configured: Boolean(ouraApp()), redirectUri: `${appOrigin}/api/oura/callback` },
        lastSyncAt: req.user!.last_sync_at,
      });
    }),
  );

  // ---------- Garmin ----------

  async function saveGarmin(userId: string, tokens: GarminTokens) {
    const profile = await garminGet<GarminProfile>('/userprofile-service/socialProfile', tokens);
    const existing = getIntegration<GarminConnection>(userId, 'garmin');
    const data: GarminConnection = {
      tokens,
      displayName: profile.displayName,
      fullName: profile.fullName,
      mcpToken: existing?.mcpToken ?? randomBytes(24).toString('base64url'),
    };
    saveIntegration(userId, 'garmin', data);
    backgroundSync(userId);
    return { status: 'connected', displayName: profile.fullName || profile.displayName };
  }

  r.post(
    '/garmin/login',
    ...runnerOnly,
    route(async (req, res) => {
      const email = str(req.body?.email, 'Garmin email');
      const password = str(req.body?.password, 'Garmin password');
      const result = await startLogin(email, password);
      if (result.kind === 'mfa') return res.json({ status: 'mfa_required', loginId: result.loginId });
      res.json(await saveGarmin(req.user!.id, result.tokens));
    }),
  );

  r.post(
    '/garmin/mfa',
    ...runnerOnly,
    route(async (req, res) => {
      const loginId = str(req.body?.loginId, 'Sign-in');
      const code = str(req.body?.code, 'Code');
      res.json(await saveGarmin(req.user!.id, await submitMfa(loginId, code)));
    }),
  );

  r.delete(
    '/garmin',
    ...runnerOnly,
    route((req, res) => {
      deleteIntegration(req.user!.id, 'garmin');
      res.json({ ok: true });
    }),
  );

  // ---------- Strava ----------

  r.post(
    '/strava/app',
    ...runnerOnly,
    route(async (req, res) => {
      const clientId = str(req.body?.clientId, 'Client ID');
      const clientSecret = str(req.body?.clientSecret, 'Client Secret');
      if (!/^\d+$/.test(clientId) || clientSecret.length < 20) {
        throw new HttpError(400, t('Client ID should be a number and Client Secret a long code. Copy both from strava.com/settings/api.'));
      }
      if (!(await verifyAppCredentials({ clientId, clientSecret }))) {
        throw new HttpError(400, t('Strava did not recognise that Client ID and Client Secret.'));
      }
      saveStravaApp({ clientId, clientSecret });
      res.json({ ok: true });
    }),
  );

  r.get(
    '/strava/authorize',
    ...runnerOnly,
    route((req, res) => {
      res.json({ url: authorizeUrl(req.user!.id, `${appOrigin}/api/strava/callback`) });
    }),
  );

  // Strava redirects the browser here; the OAuth state says which runner started it.
  r.get(
    '/strava/callback',
    route(async (req, res) => {
      const back = (result: string) => res.redirect(`${appOrigin}/#/settings/data-sources?strava=${encodeURIComponent(result)}`);
      const { code, state, error } = req.query as Record<string, string | undefined>;
      const userId = consumeState(state);
      if (!userId) return back('expired');
      if (error) return back(error === 'access_denied' ? 'denied' : 'error');
      if (!code) return back('error');
      try {
        await exchangeCode(userId, code);
        backgroundSync(userId);
        back('connected');
      } catch (err) {
        console.error('[strava] token exchange failed', err);
        back('error');
      }
    }),
  );

  r.delete(
    '/strava',
    ...runnerOnly,
    route(async (req, res) => {
      await disconnectStrava(req.user!.id);
      res.json({ ok: true });
    }),
  );

  // ---------- Suunto ----------
  // The app's Suunto keys come from the server environment (Suunto partner program), so runners
  // only sign in. Suunto needs the same redirect URI on the authorize and the token request.

  const suuntoRedirect = `${appOrigin}/api/suunto/callback`;

  r.get(
    '/suunto/authorize',
    ...runnerOnly,
    route((req, res) => {
      res.json({ url: suuntoAuthorizeUrl(req.user!.id, suuntoRedirect) });
    }),
  );

  r.get(
    '/suunto/callback',
    route(async (req, res) => {
      const back = (result: string) => res.redirect(`${appOrigin}/#/settings/data-sources?suunto=${encodeURIComponent(result)}`);
      const { code, state, error } = req.query as Record<string, string | undefined>;
      const userId = consumeSuuntoState(state);
      if (!userId) return back('expired');
      if (error) return back(error === 'access_denied' ? 'denied' : 'error');
      if (!code) return back('error');
      try {
        await exchangeSuuntoCode(userId, code, suuntoRedirect);
        backgroundSync(userId);
        back('connected');
      } catch (err) {
        console.error('[suunto] token exchange failed', err);
        back('error');
      }
    }),
  );

  r.delete(
    '/suunto',
    ...runnerOnly,
    route(async (req, res) => {
      await disconnectSuunto(req.user!.id);
      res.json({ ok: true });
    }),
  );

  // ---------- WHOOP ----------
  // One WHOOP app for all of Runn (WHOOP_CLIENT_ID / WHOOP_CLIENT_SECRET); runners only sign in.

  const whoopRedirect = `${appOrigin}/api/whoop/callback`;

  r.get(
    '/whoop/authorize',
    ...runnerOnly,
    route((req, res) => {
      if (!whoopApp()) throw new HttpError(503, t('WHOOP is not set up on this server yet.'));
      res.json({ url: whoopAuthorizeUrl(req.user!.id, whoopRedirect) });
    }),
  );

  // WHOOP redirects the browser here; the OAuth state says which runner started it.
  r.get(
    '/whoop/callback',
    route(async (req, res) => {
      const back = (result: string) => res.redirect(`${appOrigin}/#/settings/data-sources?whoop=${encodeURIComponent(result)}`);
      const { code, state, error } = req.query as Record<string, string | undefined>;
      const userId = consumeWhoopState(state);
      if (!userId) return back('expired');
      if (error) return back(error === 'access_denied' ? 'denied' : 'error');
      if (!code) return back('error');
      try {
        await exchangeWhoopCode(userId, code, whoopRedirect);
        backgroundSync(userId);
        back('connected');
      } catch (err) {
        console.error('[whoop] token exchange failed', err);
        back('error');
      }
    }),
  );

  r.delete(
    '/whoop',
    ...runnerOnly,
    route(async (req, res) => {
      await disconnectWhoop(req.user!.id);
      res.json({ ok: true });
    }),
  );

  // ---------- Oura ----------

  const ouraRedirect = `${appOrigin}/api/oura/callback`;

  r.post(
    '/oura/app',
    ...runnerOnly,
    route(async (req, res) => {
      const clientId = str(req.body?.clientId, 'Client ID');
      const clientSecret = str(req.body?.clientSecret, 'Client Secret');
      if (clientId.length < 8 || clientSecret.length < 8) {
        throw new HttpError(400, t('Copy the Client ID and Client Secret from your application on developer.ouraring.com.'));
      }
      if (!(await verifyOuraCredentials({ clientId, clientSecret }))) {
        throw new HttpError(400, t('Oura did not recognise that Client ID and Client Secret.'));
      }
      saveOuraApp({ clientId, clientSecret });
      res.json({ ok: true });
    }),
  );

  r.get(
    '/oura/authorize',
    ...runnerOnly,
    route((req, res) => {
      res.json({ url: ouraAuthorizeUrl(req.user!.id, ouraRedirect) });
    }),
  );

  // Oura redirects the browser here; the OAuth state says which runner started it.
  r.get(
    '/oura/callback',
    route(async (req, res) => {
      const back = (result: string) => res.redirect(`${appOrigin}/#/settings/data-sources?oura=${encodeURIComponent(result)}`);
      const { code, state, error } = req.query as Record<string, string | undefined>;
      const userId = consumeOuraState(state);
      if (!userId) return back('expired');
      if (error) return back(error === 'access_denied' ? 'denied' : 'error');
      if (!code) return back('error');
      try {
        await exchangeOuraCode(userId, code, ouraRedirect);
        backgroundSync(userId);
        back('connected');
      } catch (err) {
        console.error('[oura] token exchange failed', err);
        back('error');
      }
    }),
  );

  r.delete(
    '/oura',
    ...runnerOnly,
    route(async (req, res) => {
      await disconnectOura(req.user!.id);
      res.json({ ok: true });
    }),
  );

  return r;
}

// ---------- Garmin MCP endpoint (bearer token identifies the runner) ----------

function runnerForMcpToken(req: Request): string | undefined {
  const given = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '';
  if (!given) return undefined;
  for (const row of all<{ user_id: string; data: string }>("SELECT user_id, data FROM integrations WHERE provider = 'garmin'")) {
    const expected = (JSON.parse(row.data) as GarminConnection).mcpToken;
    if (expected && expected.length === given.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return row.user_id;
  }
  return undefined;
}

export const mcpRouter = Router();
mcpRouter.all(
  '/mcp/garmin',
  route(async (req, res) => {
    const userId = runnerForMcpToken(req);
    if (!userId) return res.status(401).json({ error: 'Missing or invalid MCP token, or Garmin is not connected.' });
    const server = createGarminMcpServer(userId);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  }),
);
