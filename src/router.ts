import { useEffect, useState } from 'react';

// Minimal hash router with path params, e.g. "#/runners/abc/calendar".

export type Route =
  | { name: 'home' }
  | { name: 'calendar' }
  | { name: 'record' }
  | { name: 'activities' }
  | { name: 'progress' }
  | { name: 'goal' | 'recovery' | 'forecast' | 'races' }
  | { name: 'coach' }
  | { name: 'level' }
  | { name: 'runner'; id: string; tab: RunnerTab }
  | { name: 'data-sources' }
  | { name: 'profile' }
  | { name: 'login' }
  | { name: 'signup' }
  | { name: 'welcome' }
  | { name: 'admin'; tab: AdminTab }
  | { name: 'plans' }
  | { name: 'plan-edit'; id: string | null }
  | { name: 'not-found' };

export type RunnerTab = 'today' | 'calendar' | 'activities' | 'progress';
export type AdminTab = 'overview' | 'users' | 'groups' | 'plans' | 'trainer-settings' | 'translations' | 'sync-log' | 'claude-log';
const ADMIN_TABS: AdminTab[] = ['overview', 'users', 'groups', 'plans', 'trainer-settings', 'translations', 'sync-log', 'claude-log'];
const TABS: RunnerTab[] = ['today', 'calendar', 'activities', 'progress'];

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '').split('?')[0] || '/';
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0) return { name: 'home' };
  const [a, b, c] = parts;
  if (a === 'login' && !b) return { name: 'login' };
  if (a === 'signup' && !b) return { name: 'signup' };
  if (a === 'welcome' && !b) return { name: 'welcome' };
  if (a === 'record' && !b) return { name: 'record' };
  if (a === 'calendar' && !b) return { name: 'calendar' };
  if (a === 'adaptive-coach' && !b) return { name: 'calendar' }; // links to the removed RUNN coach page
  if (a === 'activities' && !b) return { name: 'activities' };
  if (['goal','recovery','forecast','races'].includes(a) && !b) return { name: a as 'goal'|'recovery'|'forecast'|'races' };
  if (a === 'progress' && !b) return { name: 'progress' };
  // Settings → Trainer: the plan catalog and the personal trainer (Stripe returns here too).
  if (a === 'settings' && b === 'coach') return { name: 'coach' };
  if (a === 'settings' && b === 'level') return { name: 'level' };
  if (a === 'settings' && b === 'data-sources') return { name: 'data-sources' };
  if (a === 'settings' && (b === 'profile' || !b)) return { name: 'profile' };
  // Training plan catalog: my plans, and the plan form (#/plans/new or #/plans/<id>).
  if (a === 'plans' && !b) return { name: 'plans' };
  if (a === 'plans' && b && !c) return { name: 'plan-edit', id: b === 'new' ? null : decodeURIComponent(b) };
  if (a === 'admin') return { name: 'admin', tab: ADMIN_TABS.includes(b as AdminTab) ? (b as AdminTab) : 'overview' };
  if (a === 'runners' && b) return { name: 'runner', id: decodeURIComponent(b), tab: TABS.includes(c as RunnerTab) ? (c as RunnerTab) : 'today' };
  return { name: 'not-found' };
}

export const href = {
  home: '#/',
  calendar: '#/calendar',
  record: '#/record',
  activities: '#/activities',
  progress: '#/progress',
  goal: '#/goal',
  recovery: '#/recovery',
  forecast: '#/forecast',
  races: '#/races',
  coach: '#/settings/coach',
  level: '#/settings/level',
  dataSources: '#/settings/data-sources',
  profile: '#/settings/profile',
  login: '#/login',
  signup: '#/signup',
  welcome: '#/welcome',
  // A plain page outside the app (public/privacy.html), so Google and others can link to it.
  privacy: '/privacy.html',
  admin: '#/admin/overview',
  plans: '#/plans',
  newPlan: '#/plans/new',
  plan: (id: string) => `#/plans/${encodeURIComponent(id)}`,
  runner: (id: string, tab: RunnerTab = 'today') => `#/runners/${encodeURIComponent(id)}/${tab}`,
};

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
