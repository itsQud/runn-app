import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getLang, t } from '../i18n/i18n';
import { timeAgo as formatTimeAgo } from '../lib/format';

// All connection state lives on the backend (server/index.ts). This context
// mirrors it and exposes the actions the Connect wizards need.

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface GarminState {
  connected: boolean;
  displayName?: string;
  connectedAt?: string;
  mcpUrl?: string;
  mcpToken?: string;
  officialApi?: 'not-configured';
  adaptiveHistory?: 'unavailable';
  legacySignInAvailable?: boolean;
  storedRuns?: number;
  firstRunDate?: string | null;
  lastRunDate?: string | null;
  lastAttemptAt?: string | null;
  lastAttempt?: 'none' | 'responded' | 'not-authorized' | 'rate-limited' | 'failed';
}

export interface StravaState {
  connected: boolean;
  configured: boolean;
  athlete?: { id: number; name: string };
  connectedAt?: string;
}

export interface SuuntoState {
  connected: boolean;
  /** The server has the app's Suunto partner keys. */
  configured: boolean;
  username?: string;
  connectedAt?: string;
}

export interface WhoopState {
  connected: boolean;
  /** WHOOP_CLIENT_ID / WHOOP_CLIENT_SECRET are set on the server. */
  configured: boolean;
  user?: { id: number; name: string };
  connectedAt?: string;
}

export type GarminLoginResult = { status: 'connected' } | { status: 'mfa_required'; loginId: string };
export type StravaReturn = 'connected' | 'denied' | 'expired' | 'error';
export type WhoopReturn = StravaReturn;
export type OuraReturn = StravaReturn;

export interface OuraState {
  connected: boolean;
  configured: boolean;
  email?: string | null;
  connectedAt?: string;
  /** Administrators only: may register the app with Oura (one-time setup). */
  canSetUp?: boolean;
  /** The Redirect URI to register on developer.ouraring.com (shown in the one-time setup). */
  redirectUri?: string;
}

interface IntegrationsValue {
  loading: boolean;
  loadError?: string;
  garmin: GarminState;
  strava: StravaState;
  suunto: SuuntoState;
  /** Set once when the page is opened by Suunto's redirect back to the app. */
  suuntoReturn?: StravaReturn;
  clearSuuntoReturn: () => void;
  startSuuntoSignIn: () => Promise<void>;
  disconnectSuunto: () => Promise<void>;
  whoop: WhoopState;
  oura: OuraState;
  /** Set once when the page is opened by Oura's redirect back to the app. */
  ouraReturn?: OuraReturn;
  clearOuraReturn: () => void;
  saveOuraApp: (clientId: string, clientSecret: string) => Promise<void>;
  startOuraSignIn: () => Promise<void>;
  disconnectOura: () => Promise<void>;
  /** Set once when the page is opened by Strava's redirect back to the app. */
  stravaReturn?: StravaReturn;
  clearStravaReturn: () => void;
  /** Set once when the page is opened by WHOOP's redirect back to the app. */
  whoopReturn?: WhoopReturn;
  clearWhoopReturn: () => void;
  startWhoopSignIn: () => Promise<void>;
  disconnectWhoop: () => Promise<void>;
  refresh: () => Promise<void>;
  garminLogin: (email: string, password: string) => Promise<GarminLoginResult>;
  garminMfa: (loginId: string, code: string) => Promise<void>;
  disconnectGarmin: () => Promise<void>;
  saveStravaApp: (clientId: string, clientSecret: string) => Promise<void>;
  startStravaSignIn: () => Promise<void>;
  disconnectStrava: () => Promise<void>;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { 'X-Runn-Lang': getLang(), ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
    });
  } catch {
    throw new Error(t('Cannot reach the app server. Is it running (npm run dev)?'));
  }
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? t('Request failed ({status}).', { status: res.status }));
  return body;
}

function readReturn(key: 'strava' | 'suunto' | 'whoop' | 'oura'): StravaReturn | undefined {
  const [path, query] = window.location.hash.split('?');
  const value = new URLSearchParams(query).get(key);
  if (!value) return undefined;
  window.history.replaceState(null, '', `${window.location.pathname}${path}`);
  return (['connected', 'denied', 'expired'] as const).find((v) => v === value) ?? 'error';
}

const IntegrationsContext = createContext<IntegrationsValue | null>(null);

export function IntegrationsProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>();
  const [garmin, setGarmin] = useState<GarminState>({ connected: false });
  const [strava, setStrava] = useState<StravaState>({ connected: false, configured: false });
  const [suunto, setSuunto] = useState<SuuntoState>({ connected: false, configured: false });
  const [suuntoReturn, setSuuntoReturn] = useState<StravaReturn | undefined>(() => readReturn('suunto'));
  const [whoop, setWhoop] = useState<WhoopState>({ connected: false, configured: false });
  const [stravaReturn, setStravaReturn] = useState<StravaReturn | undefined>(() => readReturn('strava'));
  const [whoopReturn, setWhoopReturn] = useState<WhoopReturn | undefined>(() => readReturn('whoop'));
  const [oura, setOura] = useState<OuraState>({ connected: false, configured: false });
  const [ouraReturn, setOuraReturn] = useState<OuraReturn | undefined>(() => readReturn('oura'));

  const refresh = useCallback(async () => {
    try {
      const data = await api<{ garmin: GarminState; strava: StravaState; suunto?: SuuntoState; whoop?: WhoopState; oura?: OuraState }>('/api/integrations');
      setGarmin(data.garmin);
      setStrava(data.strava);
      if (data.suunto) setSuunto(data.suunto);
      if (data.whoop) setWhoop(data.whoop);
      if (data.oura) setOura(data.oura);
      setLoadError(undefined);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load: state is only set in the promise callbacks, after the fetch.
  useEffect(() => {
    let cancelled = false;
    api<{ garmin: GarminState; strava: StravaState; suunto?: SuuntoState; whoop?: WhoopState; oura?: OuraState }>('/api/integrations')
      .then((data) => {
        if (cancelled) return;
        setGarmin(data.garmin);
        setStrava(data.strava);
        if (data.suunto) setSuunto(data.suunto);
        if (data.whoop) setWhoop(data.whoop);
        if (data.oura) setOura(data.oura);
      })
      .catch((err: unknown) => !cancelled && setLoadError(err instanceof Error ? err.message : String(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const garminLogin = useCallback(
    async (email: string, password: string) => {
      const result = await api<GarminLoginResult>('/api/garmin/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      if (result.status === 'connected') await refresh();
      return result;
    },
    [refresh],
  );

  const garminMfa = useCallback(
    async (loginId: string, code: string) => {
      await api('/api/garmin/mfa', { method: 'POST', body: JSON.stringify({ loginId, code }) });
      await refresh();
    },
    [refresh],
  );

  const disconnectGarmin = useCallback(async () => {
    await api('/api/garmin', { method: 'DELETE' });
    await refresh();
  }, [refresh]);

  const saveStravaApp = useCallback(
    async (clientId: string, clientSecret: string) => {
      await api('/api/strava/app', { method: 'POST', body: JSON.stringify({ clientId, clientSecret }) });
      await refresh();
    },
    [refresh],
  );

  const startStravaSignIn = useCallback(async () => {
    const { url } = await api<{ url: string }>('/api/strava/authorize');
    window.location.assign(url);
  }, []);

  const disconnectStrava = useCallback(async () => {
    await api('/api/strava', { method: 'DELETE' });
    await refresh();
  }, [refresh]);

  const clearStravaReturn = useCallback(() => setStravaReturn(undefined), []);

  const startSuuntoSignIn = useCallback(async () => {
    const { url } = await api<{ url: string }>('/api/suunto/authorize');
    window.location.assign(url);
  }, []);

  const disconnectSuunto = useCallback(async () => {
    await api('/api/suunto', { method: 'DELETE' });
    await refresh();
  }, [refresh]);

  const clearSuuntoReturn = useCallback(() => setSuuntoReturn(undefined), []);

  const startWhoopSignIn = useCallback(async () => {
    const { url } = await api<{ url: string }>('/api/whoop/authorize');
    window.location.assign(url);
  }, []);

  const disconnectWhoop = useCallback(async () => {
    await api('/api/whoop', { method: 'DELETE' });
    await refresh();
  }, [refresh]);

  const clearWhoopReturn = useCallback(() => setWhoopReturn(undefined), []);

  const saveOuraApp = useCallback(
    async (clientId: string, clientSecret: string) => {
      await api('/api/oura/app', { method: 'POST', body: JSON.stringify({ clientId, clientSecret }) });
      await refresh();
    },
    [refresh],
  );

  const startOuraSignIn = useCallback(async () => {
    const { url } = await api<{ url: string }>('/api/oura/authorize');
    window.location.assign(url);
  }, []);

  const disconnectOura = useCallback(async () => {
    await api('/api/oura', { method: 'DELETE' });
    await refresh();
  }, [refresh]);

  const clearOuraReturn = useCallback(() => setOuraReturn(undefined), []);

  return (
    <IntegrationsContext.Provider
      value={{
        loading,
        loadError,
        garmin,
        strava,
        stravaReturn,
        clearStravaReturn,
        suunto,
        suuntoReturn,
        clearSuuntoReturn,
        startSuuntoSignIn,
        disconnectSuunto,
        whoop,
        whoopReturn,
        clearWhoopReturn,
        startWhoopSignIn,
        disconnectWhoop,
        oura,
        ouraReturn,
        clearOuraReturn,
        saveOuraApp,
        startOuraSignIn,
        disconnectOura,
        refresh,
        garminLogin,
        garminMfa,
        disconnectGarmin,
        saveStravaApp,
        startStravaSignIn,
        disconnectStrava,
      }}
    >
      {children}
    </IntegrationsContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
/** Same, but usable outside the provider (trainer screens): then there is nothing connected to report. */
// eslint-disable-next-line react-refresh/only-export-components
export function useIntegrationsOptional(): Partial<IntegrationsValue> {
  return useContext(IntegrationsContext) ?? {};
}

export function useIntegrations(): IntegrationsValue {
  const value = useContext(IntegrationsContext);
  if (!value) throw new Error('useIntegrations must be used inside <IntegrationsProvider>');
  return value;
}

// eslint-disable-next-line react-refresh/only-export-components
export function timeAgo(iso?: string): string {
  return iso ? formatTimeAgo(iso) : '';
}
