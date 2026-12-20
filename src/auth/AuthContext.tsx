import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, type Me, type Role } from '../lib/api';
import { nativeCall, isNativeRecordingPlatform, type NativeStatus } from '../lib/nativeRecording';
import { cacheOfflineNativeRunner } from '../lib/offlineNativeRunner';
import { getLang, setLang } from '../i18n/i18n';

interface Coach {
  id: string;
  name: string;
  email: string;
}

interface AuthValue {
  status: 'loading' | 'signed_out' | 'signed_in' | 'offline';
  me: Me | null;
  coach: Coach | null;
  error?: string;
  login: (email: string, password: string) => Promise<void>;
  signup: (input: { name: string; email: string; password: string; role: Role }) => Promise<void>;
  logout: () => Promise<void>;
  updateMe: (patch: Partial<Pick<Me, 'name' | 'units' | 'maxHr' | 'language'>> & { autoMode?: boolean; level?: string; emailUpdates?: boolean }) => Promise<void>;
  refreshMe: () => Promise<void>;
  joinCoach: (inviteCode: string) => Promise<void>;
  leaveCoach: () => Promise<void>;
  newInviteCode: () => Promise<void>;
  retry: () => void;
}

type MeResponse = { user: Me; coach: Coach | null };

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthValue['status']>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [coach, setCoach] = useState<Coach | null>(null);
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  const apply = useCallback((r: MeResponse) => {
    // The account remembers its language across devices.
    if (r.user.language && r.user.language !== getLang()) setLang(r.user.language);
    cacheOfflineNativeRunner(r.user);
    setMe(r.user);
    setCoach(r.coach);
    setStatus('signed_in');
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<MeResponse>('/api/me')
      .then((r) => !cancelled && apply(r))
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {cacheOfflineNativeRunner(null);setStatus('signed_out');}
        else {
          setError(err instanceof Error ? err.message : String(err));
          setStatus('offline');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apply, attempt]);

  const value: AuthValue = {
    status,
    me,
    coach,
    error,
    login: async (email, password) => apply(await api<MeResponse>('/api/auth/login', { method: 'POST', json: { email, password } })),
    signup: async (input) => apply(await api<MeResponse>('/api/auth/signup', { method: 'POST', json: { ...input, language: getLang() } })),
    logout: async () => {
      if(me?.role==='runner'&&isNativeRecordingPlatform()){
        const ownerId=me.id;
        const state=await nativeCall<NativeStatus>('status',{ownerId});
        if(state.state==='recording')await nativeCall('pause',{ownerId});
      }
      await api('/api/auth/logout', { method: 'POST' });
      cacheOfflineNativeRunner(null);
      setMe(null);
      setCoach(null);
      setStatus('signed_out');
      window.location.hash = '#/';
    },
    updateMe: async (patch) => apply(await api<MeResponse>('/api/me', { method: 'PATCH', json: patch })),
    refreshMe: async () => apply(await api<MeResponse>('/api/me')),
    joinCoach: async (inviteCode) => apply(await api<MeResponse>('/api/me/coach', { method: 'POST', json: { inviteCode } })),
    leaveCoach: async () => apply(await api<MeResponse>('/api/me/coach', { method: 'DELETE' })),
    newInviteCode: async () => apply(await api<MeResponse>('/api/me/invite-code', { method: 'POST' })),
    retry: () => {
      setStatus('loading');
      setAttempt((a) => a + 1);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>');
  return v;
}

/** The signed-in user (only call below the signed-in gate). */
// eslint-disable-next-line react-refresh/only-export-components
export function useMe(): Me {
  const { me } = useAuth();
  if (!me) throw new Error('Not signed in');
  return me;
}
