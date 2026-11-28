// Tiny i18n: English text is the key, Lithuanian lives in ./lt.ts.
//   t('Calendar')                         → "Kalendorius"
//   t('Plan by {name}.', { name })        → interpolation
//   tn(n, '{n} run', '{n} runs')          → plural forms (Lithuanian has three)
// Lithuanian is the default language.

import { useSyncExternalStore } from 'react';
import { LT } from './lt';
// The server's texts too, so saved plan text written by the server can be shown in either language.
import { LT as SERVER_LT } from '../../server/lt.ts';

export type Lang = 'lt' | 'en';
export const LANGS: { code: Lang; label: string; name: string }[] = [
  { code: 'lt', label: 'LT', name: 'Lietuvių' },
  { code: 'en', label: 'EN', name: 'English' },
];

const STORAGE_KEY = 'runn.lang';
const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
let current: Lang = saved === 'en' || saved === 'lt' ? saved : 'lt';
if (typeof document !== 'undefined') document.documentElement.lang = current;

const listeners = new Set<() => void>();
export const getLang = () => current;
export const locale = () => (current === 'lt' ? 'lt-LT' : 'en-GB');

export function setLang(lang: Lang) {
  if (lang === current) return;
  current = lang;
  localStorage.setItem(STORAGE_KEY, lang);
  document.documentElement.lang = lang;
  listeners.forEach((l) => l());
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

type Vars = Record<string, string | number | null | undefined>;

const missing = new Set<string>();
function lookup(text: string): string | readonly string[] | undefined {
  const hit = LT[text];
  if (hit === undefined && import.meta.env.DEV && !missing.has(text)) {
    missing.add(text);
    console.warn('[i18n] missing Lithuanian text:', text);
  }
  return hit;
}

const interpolate = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] != null ? String(vars[k]) : m)) : s);

export function t(text: string, vars?: Vars): string {
  if (current === 'en') return interpolate(text, vars);
  const hit = lookup(text);
  return interpolate(typeof hit === 'string' ? hit : text, vars);
}

/** Like t(), but quiet when there is no translation (for data such as activity types from Garmin/Strava). */
export function tMaybe(text: string): string {
  if (current === 'en') return text;
  const hit = LT[text];
  return typeof hit === 'string' ? hit : text;
}

// Lithuanian text → English key, for showing saved text in the current language.
let reverse: Map<string, string> | undefined;
// Entries with {placeholders}, as [english, lithuanian, regex for english, regex for lithuanian, names].
let templates: [string, string, RegExp, RegExp, string[]][] | undefined;

const escapeRe = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
function templateRe(text: string): [RegExp, string[]] {
  const names: string[] = [];
  const source = text
    .split(/(\{\w+\})/)
    .map((part) => {
      const m = /^\{(\w+)\}$/.exec(part);
      if (!m) return escapeRe(part);
      names.push(m[1]);
      return '(.+?)';
    })
    .join('');
  return [new RegExp(`^${source}$`), names];
}

function allEntries(): [string, string][] {
  return [...Object.entries(LT), ...Object.entries(SERVER_LT)].flatMap(([en, lt]) => (typeof lt === 'string' ? [[en, lt] as [string, string]] : []));
}

/** Re-fills a saved text that matches a template, e.g. "Tolygiai 5:32/km tempu." ↔ "Steady at 5:32/km." */
function fromTemplate(text: string, to: Lang): string | undefined {
  templates ??= allEntries()
    .filter(([en]) => en.includes('{'))
    .map(([en, lt]) => {
      const [enRe, names] = templateRe(en);
      const [ltRe, ltNames] = templateRe(lt);
      return [en, lt, enRe, ltRe, names.length === ltNames.length ? names : ltNames] as [string, string, RegExp, RegExp, string[]];
    });
  for (const [en, lt, enRe, ltRe] of templates) {
    const [source, target, re] = to === 'en' ? [lt, en, ltRe] : [en, lt, enRe];
    const m = re.exec(text);
    if (!m) continue;
    const order = [...source.matchAll(/\{(\w+)\}/g)].map((x) => x[1]);
    const vars = Object.fromEntries(order.map((name, i) => [name, m[i + 1]]));
    return target.replace(/\{(\w+)\}/g, (all, k: string) => vars[k] ?? all);
  }
  return undefined;
}

/**
 * Text saved in the database (workout titles, standard notes, demo activity names) is stored in the
 * language it was created in. When it exactly matches a dictionary entry, show it in the current
 * language; anything else (a trainer's own notes) is shown as written.
 */
export function stored(text: string): string;
export function stored(text: string | undefined): string | undefined;
export function stored(text: string | undefined): string | undefined {
  if (!text) return text;
  if (current === 'lt') {
    const hit = LT[text] ?? SERVER_LT[text];
    return typeof hit === 'string' ? hit : (fromTemplate(text, 'lt') ?? text);
  }
  if (!reverse) {
    // First English key wins when two keys share a Lithuanian text.
    reverse = new Map();
    for (const [en, lt] of allEntries()) if (!reverse.has(lt)) reverse.set(lt, en);
  }
  return reverse.get(text) ?? fromTemplate(text, 'en') ?? text;
}

/** Lithuanian plural form index: 0 = one (1, 21, 31…), 1 = few (2–9, 22–29…), 2 = other (0, 10–20, 30…). */
export function ltPluralIndex(n: number): 0 | 1 | 2 {
  const i = Math.abs(Math.trunc(n));
  if (i % 10 === 1 && (i % 100 < 11 || i % 100 > 19)) return 0;
  if (i % 10 >= 2 && i % 10 <= 9 && (i % 100 < 11 || i % 100 > 19)) return 1;
  return 2;
}

/** Plural text. The Lithuanian entry is keyed by the English "other" form and holds three forms. */
export function tn(n: number, one: string, other: string, vars?: Vars): string {
  const all = { n, ...vars };
  if (current === 'en') return interpolate(n === 1 ? one : other, all);
  const hit = lookup(other);
  if (Array.isArray(hit)) return interpolate(hit[ltPluralIndex(n)], all);
  return interpolate(typeof hit === 'string' ? hit : n === 1 ? one : other, all);
}

/** Locale-aware number, e.g. 12.5 → "12,5" in Lithuanian. */
export function num(x: number, digits = 0): string {
  return x.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
