import { useEffect, useState } from 'react';

export type Route = 'dashboard' | 'data-sources';

const ROUTES: Record<string, Route> = {
  '#/': 'dashboard',
  '#/settings/data-sources': 'data-sources',
};

export const routeHref: Record<Route, string> = {
  dashboard: '#/',
  'data-sources': '#/settings/data-sources',
};

function currentRoute(): Route {
  return ROUTES[window.location.hash] ?? 'dashboard';
}

// Minimal hash router: enough for a couple of pages without adding a dependency.
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(currentRoute);

  useEffect(() => {
    const onChange = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return route;
}
