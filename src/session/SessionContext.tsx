import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type SessionRole = 'runner' | 'trainer';

interface SessionValue {
  role: SessionRole;
  setRole: (role: SessionRole) => void;
}

const STORAGE_KEY = 'runn.session.role';

const SessionContext = createContext<SessionValue | null>(null);

function readStoredRole(): SessionRole {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored === 'trainer' ? 'trainer' : 'runner';
}

// There is no real login yet, so the role lives in localStorage and can be
// switched from the top bar. Replace with the authenticated user's role later.
export function SessionProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<SessionRole>(readStoredRole);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, role);
  }, [role]);

  return <SessionContext.Provider value={{ role, setRole }}>{children}</SessionContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>');
  return value;
}
