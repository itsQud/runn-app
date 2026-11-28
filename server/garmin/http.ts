// Tiny fetch wrapper with a cookie jar and manual redirects, because Garmin's
// sign-in sets cookies on redirect responses that plain fetch would drop.

export class CookieSession {
  private cookies = new Map<string, string>();
  lastUrl?: string;

  private cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  private storeCookies(res: Response) {
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const eq = pair.indexOf('=');
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }

  async request(url: string, init: RequestInit = {}, maxRedirects = 10): Promise<{ url: string; status: number; text: string }> {
    let current = url;
    let options: RequestInit = init;
    for (let i = 0; i <= maxRedirects; i++) {
      const headers = new Headers(options.headers);
      headers.set('User-Agent', USER_AGENT);
      if (this.cookies.size) headers.set('Cookie', this.cookieHeader());
      if (this.lastUrl && !headers.has('Referer')) headers.set('Referer', this.lastUrl);

      const res = await fetch(current, { ...options, headers, redirect: 'manual' });
      this.storeCookies(res);

      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location) {
        current = new URL(location, current).toString();
        options = { method: 'GET' }; // redirects after a POST become GETs
        continue;
      }
      this.lastUrl = current;
      return { url: current, status: res.status, text: await res.text() };
    }
    throw new Error('Too many redirects from Garmin.');
  }
}

export const USER_AGENT = 'GCM-iOS-5.7.2.1';
export const MOBILE_USER_AGENT = 'com.garmin.android.apps.connectmobile';
