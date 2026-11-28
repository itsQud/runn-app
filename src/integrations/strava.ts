// Strava uses OAuth 2. The browser can start the flow, but swapping the code for
// tokens needs the client secret, so that step must happen on a backend.
// Configure in .env.local:
//   VITE_STRAVA_CLIENT_ID=12345
//   VITE_STRAVA_TOKEN_EXCHANGE_URL=https://your-api.example.com/integrations/strava/exchange

const CLIENT_ID = import.meta.env.VITE_STRAVA_CLIENT_ID as string | undefined;
const EXCHANGE_URL = import.meta.env.VITE_STRAVA_TOKEN_EXCHANGE_URL as string | undefined;
const STATE_KEY = 'runn.strava.oauthState';
const SCOPE = 'read,activity:read_all';

export interface StravaAthlete {
  id: number;
  name: string;
}

export const stravaConfigured = Boolean(CLIENT_ID && EXCHANGE_URL);

function redirectUri() {
  return `${window.location.origin}/`;
}

export function startStravaOAuth() {
  if (!CLIENT_ID) throw new Error('VITE_STRAVA_CLIENT_ID is not set.');
  const state = crypto.randomUUID();
  sessionStorage.setItem(STATE_KEY, state);
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'code',
    approval_prompt: 'auto',
    scope: SCOPE,
    state,
  });
  window.location.assign(`https://www.strava.com/oauth/authorize?${params}`);
}

/**
 * If the page was opened by Strava's redirect, finishes the OAuth flow and
 * cleans the query string. Returns null when this is not an OAuth callback.
 */
export async function completeStravaOAuthIfPresent(): Promise<StravaAthlete | null> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');
  if (!code && !error) return null;

  const expectedState = sessionStorage.getItem(STATE_KEY);
  sessionStorage.removeItem(STATE_KEY);
  // Drop OAuth params from the address bar and land on the Data Sources page.
  window.history.replaceState(null, '', `${url.pathname}#/settings/data-sources`);

  if (!expectedState || state !== expectedState) throw new Error('Strava sign-in could not be verified. Please try again.');
  if (error) throw new Error(error === 'access_denied' ? 'Strava access was declined.' : `Strava error: ${error}`);
  if (!EXCHANGE_URL) throw new Error('VITE_STRAVA_TOKEN_EXCHANGE_URL is not set.');

  const res = await fetch(EXCHANGE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ code, redirectUri: redirectUri(), scope: url.searchParams.get('scope') }),
  });
  if (!res.ok) throw new Error(`Token exchange failed (${res.status}).`);
  // Backend keeps the tokens and returns only who connected.
  return (await res.json()) as StravaAthlete;
}
