// Admin-edited Lithuanian texts (Admin → Translations). Loaded once on start and laid over the
// built-in dictionaries; the built-in copies are kept so the admin can see and restore them.
import { LT } from './lt';
import { LT as SERVER_LT } from '../../server/lt.ts';

export type Scope = 'app' | 'server';
export type Value = string | readonly [string, string, string];
type Dict = Record<string, Value>;

export const DEFAULTS: Record<Scope, Dict> = { app: { ...LT }, server: { ...SERVER_LT } };
const live: Record<Scope, Dict> = { app: LT as Dict, server: SERVER_LT as Dict };

/** Lays these overrides over the built-in texts (texts no longer overridden go back to built-in). */
export function applyOverrides(o: Partial<Record<Scope, Dict>>) {
  for (const scope of ['app', 'server'] as const) Object.assign(live[scope], DEFAULTS[scope], o[scope] ?? {});
}

/** Fetches the overrides; gives up after a moment so a slow server never blocks the app. */
export async function loadOverrides(): Promise<Partial<Record<Scope, Dict>>> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch('/api/translations', { signal: ctrl.signal, credentials: 'include' });
    clearTimeout(timer);
    if (!res.ok) return {};
    const o = (await res.json()) as Partial<Record<Scope, Dict>>;
    applyOverrides(o);
    return o;
  } catch {
    return {};
  }
}
