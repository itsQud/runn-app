// Server-side translations. Each request runs with its language (from the
// X-Runn-Lang header the web app sends), so any code can call t() without
// passing the language around: errors, predictions, generated plans.

import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';
import { LT } from './lt.ts';

export type Lang = 'lt' | 'en';
export const DEFAULT_LANG: Lang = process.env.RUNN_DEFAULT_LANG === 'en' ? 'en' : 'lt';
const store = new AsyncLocalStorage<Lang>();

export const currentLang = (): Lang => store.getStore() ?? DEFAULT_LANG;
export const asLang = (v: unknown): Lang | undefined => (v === 'lt' || v === 'en' ? v : undefined);

export function withLang<T>(lang: Lang, fn: () => T): T {
  return store.run(lang, fn);
}

export function langMiddleware(req: Request, _res: Response, next: NextFunction) {
  const header = req.get('x-runn-lang');
  store.run(asLang(header) ?? asLang(req.acceptsLanguages('lt', 'en')) ?? DEFAULT_LANG, next);
}

type Vars = Record<string, string | number | null | undefined>;
const interpolate = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] != null ? String(vars[k]) : m)) : s);

export function t(text: string, vars?: Vars): string {
  if (currentLang() === 'en') return interpolate(text, vars);
  const hit = LT[text];
  if (hit === undefined && process.env.NODE_ENV !== 'production') console.warn('[i18n] missing Lithuanian text:', text);
  return interpolate(typeof hit === 'string' ? hit : text, vars);
}

function ltPluralIndex(n: number): 0 | 1 | 2 {
  const i = Math.abs(Math.trunc(n));
  if (i % 10 === 1 && (i % 100 < 11 || i % 100 > 19)) return 0;
  if (i % 10 >= 2 && i % 10 <= 9 && (i % 100 < 11 || i % 100 > 19)) return 1;
  return 2;
}

export function tn(n: number, one: string, other: string, vars?: Vars): string {
  const all = { n, ...vars };
  if (currentLang() === 'en') return interpolate(n === 1 ? one : other, all);
  const hit = LT[other];
  if (Array.isArray(hit)) return interpolate(hit[ltPluralIndex(n)], all);
  return interpolate(typeof hit === 'string' ? hit : n === 1 ? one : other, all);
}

/** Locale-aware number for generated text ("12,5" in Lithuanian). */
export function num(x: number, digits = 1): string {
  const rounded = Math.round(x * 10 ** digits) / 10 ** digits;
  return rounded.toLocaleString(currentLang() === 'lt' ? 'lt-LT' : 'en-GB', { maximumFractionDigits: digits });
}

export function dayLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(currentLang() === 'lt' ? 'lt-LT' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}
