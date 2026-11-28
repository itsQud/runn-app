import type { Units, WorkoutKind } from './api';
import { locale, num, t, tn } from '../i18n/i18n';

const M_PER_MI = 1609.344;

export const unitLabel = (u: Units) => (u === 'mi' ? 'mi' : 'km');
export const metresToUnit = (m: number, u: Units) => (u === 'mi' ? m / M_PER_MI : m / 1000);
export const unitToMetres = (v: number, u: Units) => (u === 'mi' ? v * M_PER_MI : v * 1000);

export function formatDistance(m: number | undefined | null, u: Units, digits = 1): string {
  if (m == null) return '–';
  return `${num(metresToUnit(m, u), digits)} ${unitLabel(u)}`;
}

/** h:mm:ss or m:ss */
export function formatDuration(s: number | undefined | null): string {
  if (s == null) return '–';
  const total = Math.round(s);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

/** Race-style time: 3:24:10, or 22:15 for short ones. */
export const formatRaceTime = formatDuration;

export function formatPace(sPerKm: number | undefined | null, u: Units): string {
  if (!sPerKm || sPerKm > 1200) return '–';
  const perUnit = u === 'mi' ? sPerKm * (M_PER_MI / 1000) : sPerKm;
  const m = Math.floor(perUnit / 60);
  const s = Math.round(perUnit % 60);
  return `${s === 60 ? m + 1 : m}:${String(s === 60 ? 0 : s).padStart(2, '0')} /${unitLabel(u)}`;
}

/** Parses "4:45" (per unit) into seconds per km. */
export function parsePace(text: string, u: Units): number | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(text);
  if (!m) return null;
  const perUnit = Number(m[1]) * 60 + Number(m[2]);
  return u === 'mi' ? perUnit / (M_PER_MI / 1000) : perUnit;
}

/** Parses "3:30:00", "1:45:00" or "45:00" into seconds. */
export function parseTime(text: string): number | null {
  const parts = text.trim().split(':').map(Number);
  if (!parts.length || parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
}

// ---------- Dates (YYYY-MM-DD strings, no time-zone shifting) ----------

const toUtc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export const addDays = (date: string, days: number) => new Date(toUtc(date).getTime() + days * 86400_000).toISOString().slice(0, 10);
export const weekdayMon0 = (date: string) => (toUtc(date).getUTCDay() + 6) % 7;
export const startOfWeek = (date: string) => addDays(date, -weekdayMon0(date));
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86400_000);

export function formatDate(date: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }): string {
  return toUtc(date).toLocaleDateString(locale(), { ...opts, timeZone: 'UTC' });
}

export function formatMonth(date: string): string {
  const s = toUtc(date).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function timeAgo(iso?: string | null): string {
  if (!iso) return t('never');
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return t('just now');
  if (mins < 60) return t('{n} min ago', { n: mins });
  const hours = Math.round(mins / 60);
  if (hours < 24) return t('{n} h ago', { n: hours });
  return tn(Math.round(hours / 24), '{n} day ago', '{n} days ago');
}

export const percent = (x: number | null | undefined) => (x == null ? '–' : `${Math.round(x * 100)}%`);

// ---------- Workout kinds ----------

export const KIND_META: Record<WorkoutKind, { label: string; icon: string; chip: string; dot: string }> = {
  easy: { get label() { return t('Easy'); }, icon: 'directions_run', chip: 'bg-primary-fixed text-on-primary-fixed-variant', dot: 'bg-primary-container' },
  recovery: { get label() { return t('Recovery'); }, icon: 'spa', chip: 'bg-secondary-fixed text-on-secondary-fixed-variant', dot: 'bg-secondary' },
  long: { get label() { return t('Long'); }, icon: 'route', chip: 'bg-primary text-on-primary', dot: 'bg-primary' },
  tempo: { get label() { return t('Tempo'); }, icon: 'speed', chip: 'bg-tertiary-fixed text-on-tertiary-fixed-variant', dot: 'bg-tertiary-container' },
  intervals: { get label() { return t('Intervals'); }, icon: 'timer', chip: 'bg-tertiary-container text-white', dot: 'bg-tertiary' },
  race: { get label() { return t('Race'); }, icon: 'emoji_events', chip: 'bg-[#7a4b00] text-white', dot: 'bg-[#7a4b00]' },
  rest: { get label() { return t('Rest'); }, icon: 'bedtime', chip: 'bg-surface-container-high text-on-surface-variant', dot: 'bg-outline-variant' },
};

export const RACE_PRESETS = [
  { label: '5K', distanceM: 5000 },
  { label: '10K', distanceM: 10000 },
  { get label() { return t('Half marathon'); }, distanceM: 21097.5 },
  { get label() { return t('Marathon'); }, distanceM: 42195 },
];

export function raceDistanceLabel(m: number, u: Units): string {
  return RACE_PRESETS.find((p) => Math.abs(p.distanceM - m) < 50)?.label ?? formatDistance(m, u);
}
