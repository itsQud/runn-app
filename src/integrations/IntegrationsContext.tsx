import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { GarminMcpConfig, GarminMcpInfo } from './garminMcp';
import { completeStravaOAuthIfPresent, startStravaOAuth, type StravaAthlete } from './strava';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface GarminState {
  status: ConnectionStatus;
  serverUrl?: string;
  info?: GarminMcpInfo;
  connectedAt?: string;
  error?: string;
}

export interface StravaState {
  status: ConnectionStatus;
  athlete?: StravaAthlete;
  connectedAt?: string;
  error?: string;
}

interface IntegrationsValue {
  garmin: GarminState;
  strava: StravaState;
  connectGarmin: (config: GarminMcpConfig) => Promise<void>;
  disconnectGarmin: () => void;
  connectStrava: () => void;
  disconnectStrava: () => void;
}

const GARMIN_KEY = 'runn.integrations.garmin';
const GARMIN_TOKEN_KEY = 'runn.integrations.garmin.token'; // sessionStorage only
const STRAVA_KEY = 'runn.integrations.strava';

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

// Only settled states are persisted; an in-flight "connecting" is not.
function persisted<T extends { status: ConnectionStatus }>(state: T): T {
  return state.status === 'connecting' ? ({ ...state, status: 'disconnected' } as T) : state;
}

const IntegrationsContext = createContext<IntegrationsValue | null>(null);

export function IntegrationsProvider({ children }: { children: ReactNode }) {
  const [garmin, setGarmin] = useState<GarminState>(() => persisted(load(GARMIN_KEY, { status: 'disconnected' })));
  const [strava, setStrava] = useState<StravaState>(() => persisted(load(STRAVA_KEY, { status: 'disconnected' })));

  useEffect(() => localStorage.setItem(GARMIN_KEY, JSON.stringify(persisted(garmin))), [garmin]);
  useEffect(() => localStorage.setItem(STRAVA_KEY, JSON.stringify(persisted(strava))), [strava]);

  // Finish a Strava OAuth redirect if we just came back from strava.com.
  useEffect(() => {
    let cancelled = false;
    completeStravaOAuthIfPresent()
      .then((athlete) => {
        if (!cancelled && athlete) setStrava({ status: 'connected', athlete, connectedAt: new Date().toISOString() });
      })
      .catch((err: unknown) => {
        if (!cancelled) setStrava({ status: 'error', error: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const connectGarmin = useCallback(async (config: GarminMcpConfig) => {
    setGarmin({ status: 'connecting', serverUrl: config.serverUrl });
    // The MCP SDK is large, so it is only loaded when someone connects Garmin.
    const mcp = await import('./garminMcp');
    try {
      const info = await mcp.probeGarminMcp(config);
      if (config.authToken) sessionStorage.setItem(GARMIN_TOKEN_KEY, config.authToken);
      else sessionStorage.removeItem(GARMIN_TOKEN_KEY);
      setGarmin({ status: 'connected', serverUrl: config.serverUrl, info, connectedAt: new Date().toISOString() });
    } catch (err) {
      setGarmin({ status: 'error', serverUrl: config.serverUrl, error: mcp.describeMcpError(err) });
    }
  }, []);

  const disconnectGarmin = useCallback(() => {
    sessionStorage.removeItem(GARMIN_TOKEN_KEY);
    setGarmin({ status: 'disconnected' });
  }, []);

  const connectStrava = useCallback(() => {
    try {
      setStrava({ status: 'connecting' });
      startStravaOAuth();
    } catch (err) {
      setStrava({ status: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  }, []);

  // TODO: also call the backend to revoke the Strava token (POST /oauth/deauthorize).
  const disconnectStrava = useCallback(() => setStrava({ status: 'disconnected' }), []);

  return (
    <IntegrationsContext.Provider value={{ garmin, strava, connectGarmin, disconnectGarmin, connectStrava, disconnectStrava }}>
      {children}
    </IntegrationsContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useIntegrations(): IntegrationsValue {
  const value = useContext(IntegrationsContext);
  if (!value) throw new Error('useIntegrations must be used inside <IntegrationsProvider>');
  return value;
}

// eslint-disable-next-line react-refresh/only-export-components
export function timeAgo(iso?: string): string {
  if (!iso) return '';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
