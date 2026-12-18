// Recovery data from the watch or ring: sleep, resting heart rate, HRV and Body Battery, one row per morning.
// Imported from Garmin Connect and/or the Oura Ring (Strava has no such data). With both connected,
// each morning is merged: Oura's night (sleep, lowest heart rate, HRV, readiness) wins, Garmin fills
// the rest (Body Battery, stress). The plan coaches and the trainer use the
// "readiness" summary: how today compares with the runner's own normal over the last four weeks.

import { all, get, getIntegration, run, tx } from './db.ts';
import { userGarminGet, type GarminConnection } from './garmin/api.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import { t } from './i18n.ts';
import type { User } from './auth.ts';

/** One morning (the date the night ended on). Any field can be missing. */
export interface WellnessDay {
  date: string;
  sleepS: number | null;
  deepS: number | null;
  remS: number | null;
  lightS: number | null;
  awakeS: number | null;
  sleepScore: number | null;
  restingHr: number | null;
  hrvMs: number | null;
  hrvStatus: string | null; // Garmin: BALANCED, UNBALANCED, LOW, POOR
  hrvBaselineLow: number | null;
  hrvBaselineHigh: number | null;
  bodyBattery: number | null; // highest of the day ≈ charge after sleep
  stressAvg: number | null;
  /** Oura only: the readiness score (0–100) and body temperature against the runner's normal (°C). */
  readinessScore?: number | null;
  tempDeviation?: number | null;
  /** Where this morning came from (set when reading). */
  sources?: WellnessSource[];
}

export type WellnessSource = 'garmin' | 'oura';

const EMPTY: Omit<WellnessDay, 'date'> = {
  sleepS: null,
  deepS: null,
  remS: null,
  lightS: null,
  awakeS: null,
  sleepScore: null,
  restingHr: null,
  hrvMs: null,
  hrvStatus: null,
  hrvBaselineLow: null,
  hrvBaselineHigh: null,
  bodyBattery: null,
  stressAvg: null,
};

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

// ---------- Parsing Garmin responses (pure, tested) ----------

export interface GarminSleepRaw {
  dailySleepDTO?: {
    sleepTimeSeconds?: number;
    deepSleepSeconds?: number;
    remSleepSeconds?: number;
    lightSleepSeconds?: number;
    awakeSleepSeconds?: number;
    sleepScores?: { overall?: { value?: number } };
  };
  restingHeartRate?: number;
  avgOvernightHrv?: number;
  hrvStatus?: string;
}
export interface GarminHrvRaw {
  hrvSummary?: { lastNightAvg?: number; status?: string; baseline?: { balancedLow?: number; balancedUpper?: number } };
}
export interface GarminSummaryRaw {
  restingHeartRate?: number;
  bodyBatteryHighestValue?: number;
  averageStressLevel?: number;
}

export function parseGarminWellness(date: string, sleep: GarminSleepRaw | null, hrv: GarminHrvRaw | null, summary: GarminSummaryRaw | null): WellnessDay {
  const s = sleep?.dailySleepDTO;
  const h = hrv?.hrvSummary;
  return {
    date,
    sleepS: n(s?.sleepTimeSeconds),
    deepS: n(s?.deepSleepSeconds),
    remS: n(s?.remSleepSeconds),
    lightS: n(s?.lightSleepSeconds),
    awakeS: n(s?.awakeSleepSeconds),
    sleepScore: n(s?.sleepScores?.overall?.value),
    restingHr: n(summary?.restingHeartRate) ?? n(sleep?.restingHeartRate),
    hrvMs: n(h?.lastNightAvg) ?? n(sleep?.avgOvernightHrv),
    hrvStatus: (h?.status ?? sleep?.hrvStatus ?? null) || null,
    hrvBaselineLow: n(h?.baseline?.balancedLow),
    hrvBaselineHigh: n(h?.baseline?.balancedUpper),
    bodyBattery: n(summary?.bodyBatteryHighestValue),
    // Garmin uses -1/-2 for "not enough data".
    stressAvg: n(summary?.averageStressLevel),
  };
}

const hasData = (d: WellnessDay) => Object.entries(d).some(([k, v]) => k !== 'date' && k !== 'sources' && v != null);

// ---------- Storage ----------

interface Row {
  date: string;
  sleep_s: number | null;
  deep_s: number | null;
  rem_s: number | null;
  light_s: number | null;
  awake_s: number | null;
  sleep_score: number | null;
  resting_hr: number | null;
  hrv_ms: number | null;
  hrv_status: string | null;
  hrv_baseline_low: number | null;
  hrv_baseline_high: number | null;
  body_battery: number | null;
  stress_avg: number | null;
}

export function saveWellness(userId: string, days: WellnessDay[], source: WellnessSource = 'garmin') {
  if (source === 'oura') return saveOura(userId, days);
  tx(() => {
    for (const d of days) {
      if (!hasData(d)) continue;
      run(
        `INSERT INTO wellness (user_id, date, sleep_s, deep_s, rem_s, light_s, awake_s, sleep_score, resting_hr, hrv_ms, hrv_status, hrv_baseline_low, hrv_baseline_high, body_battery, stress_avg, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, date) DO UPDATE SET sleep_s = excluded.sleep_s, deep_s = excluded.deep_s, rem_s = excluded.rem_s, light_s = excluded.light_s,
           awake_s = excluded.awake_s, sleep_score = excluded.sleep_score, resting_hr = excluded.resting_hr, hrv_ms = excluded.hrv_ms, hrv_status = excluded.hrv_status,
           hrv_baseline_low = excluded.hrv_baseline_low, hrv_baseline_high = excluded.hrv_baseline_high, body_battery = excluded.body_battery,
           stress_avg = excluded.stress_avg, updated_at = excluded.updated_at`,
        userId,
        d.date,
        d.sleepS,
        d.deepS,
        d.remS,
        d.lightS,
        d.awakeS,
        d.sleepScore,
        d.restingHr,
        d.hrvMs,
        d.hrvStatus,
        d.hrvBaselineLow,
        d.hrvBaselineHigh,
        d.bodyBattery,
        d.stressAvg,
        new Date().toISOString(),
      );
    }
  });
}

function saveOura(userId: string, days: WellnessDay[]) {
  tx(() => {
    for (const d of days) {
      if (!hasData(d)) continue;
      run(
        `INSERT INTO wellness_oura (user_id, date, sleep_s, deep_s, rem_s, light_s, awake_s, sleep_score, resting_hr, hrv_ms, readiness_score, temp_deviation, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, date) DO UPDATE SET sleep_s = excluded.sleep_s, deep_s = excluded.deep_s, rem_s = excluded.rem_s, light_s = excluded.light_s,
           awake_s = excluded.awake_s, sleep_score = excluded.sleep_score, resting_hr = excluded.resting_hr, hrv_ms = excluded.hrv_ms,
           readiness_score = excluded.readiness_score, temp_deviation = excluded.temp_deviation, updated_at = excluded.updated_at`,
        userId,
        d.date,
        d.sleepS,
        d.deepS,
        d.remS,
        d.lightS,
        d.awakeS,
        d.sleepScore,
        d.restingHr,
        d.hrvMs,
        d.readinessScore ?? null,
        d.tempDeviation ?? null,
        new Date().toISOString(),
      );
    }
  });
}

interface OuraRow {
  date: string;
  sleep_s: number | null;
  deep_s: number | null;
  rem_s: number | null;
  light_s: number | null;
  awake_s: number | null;
  sleep_score: number | null;
  resting_hr: number | null;
  hrv_ms: number | null;
  readiness_score: number | null;
  temp_deviation: number | null;
}

function getOura(userId: string, from: string, to: string): WellnessDay[] {
  return all<OuraRow>(
    `SELECT date, sleep_s, deep_s, rem_s, light_s, awake_s, sleep_score, resting_hr, hrv_ms, readiness_score, temp_deviation
     FROM wellness_oura WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date`,
    userId,
    from,
    to,
  ).map((r) => ({
    ...EMPTY,
    date: r.date,
    sleepS: r.sleep_s,
    deepS: r.deep_s,
    remS: r.rem_s,
    lightS: r.light_s,
    awakeS: r.awake_s,
    sleepScore: r.sleep_score,
    restingHr: r.resting_hr,
    hrvMs: r.hrv_ms,
    readinessScore: r.readiness_score,
    tempDeviation: r.temp_deviation,
  }));
}

export function getWellness(userId: string, from: string, to: string, source: WellnessSource = 'garmin'): WellnessDay[] {
  if (source === 'oura') return getOura(userId, from, to);
  return all<Row>(
    `SELECT date, sleep_s, deep_s, rem_s, light_s, awake_s, sleep_score, resting_hr, hrv_ms, hrv_status, hrv_baseline_low, hrv_baseline_high, body_battery, stress_avg
     FROM wellness WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date`,
    userId,
    from,
    to,
  ).map((r) => ({
    date: r.date,
    sleepS: r.sleep_s,
    deepS: r.deep_s,
    remS: r.rem_s,
    lightS: r.light_s,
    awakeS: r.awake_s,
    sleepScore: r.sleep_score,
    restingHr: r.resting_hr,
    hrvMs: r.hrv_ms,
    hrvStatus: r.hrv_status,
    hrvBaselineLow: r.hrv_baseline_low,
    hrvBaselineHigh: r.hrv_baseline_high,
    bodyBattery: r.body_battery,
    stressAvg: r.stress_avg,
  }));
}

// ---------- Garmin + Oura ----------

/**
 * One list of mornings from both sources (pure, tested). Where Oura has a value it wins, as the ring
 * is made for the night; Garmin fills the gaps. Garmin's HRV status and baseline are left out when the
 * HRV number itself is Oura's, since the two measure it differently.
 */
export function mergeWellness(garmin: WellnessDay[], oura: WellnessDay[]): WellnessDay[] {
  const byDate = new Map<string, WellnessDay>();
  for (const g of garmin) byDate.set(g.date, { ...g, sources: ['garmin'] });
  for (const o of oura) {
    const g = byDate.get(o.date);
    if (!g) {
      byDate.set(o.date, { ...EMPTY, ...o, sources: ['oura'] });
      continue;
    }
    const merged: WellnessDay = { ...g, sources: ['garmin', 'oura'] };
    for (const [k, v] of Object.entries(o)) if (k !== 'date' && k !== 'sources' && v != null) Object.assign(merged, { [k]: v });
    if (o.hrvMs != null) Object.assign(merged, { hrvStatus: null, hrvBaselineLow: null, hrvBaselineHigh: null });
    byDate.set(o.date, merged);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** The sleep and recovery sources this runner has connected now. */
export function wellnessSources(userId: string): WellnessSource[] {
  return (['garmin', 'oura'] as const).filter((p) => Boolean(getIntegration(userId, p)));
}

/** Mornings from every connected source, merged. */
export function connectedWellness(userId: string, from: string, to: string): WellnessDay[] {
  const sources = wellnessSources(userId);
  return mergeWellness(sources.includes('garmin') ? getWellness(userId, from, to) : [], sources.includes('oura') ? getWellness(userId, from, to, 'oura') : []);
}

// ---------- Import ----------

async function soft<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null; // a day without that metric (or an endpoint the watch doesn't support)
  }
}

/**
 * Imports the last few mornings from Garmin. The first import fetches four weeks so there is a
 * personal baseline to compare with; later ones refresh the last three days.
 */
export async function syncWellness(userId: string, today = todayLocal()): Promise<number> {
  const garmin = getIntegration<GarminConnection>(userId, 'garmin');
  if (!garmin) return 0;
  const name = encodeURIComponent(garmin.displayName);
  const known = get<{ c: number }>('SELECT COUNT(*) AS c FROM wellness WHERE user_id = ? AND date >= ?', userId, addDays(today, -28))?.c ?? 0;
  const days = known >= 7 ? 3 : 28;
  const dates = Array.from({ length: days }, (_, i) => addDays(today, -i));
  const out: WellnessDay[] = [];
  let failures = 0;
  // A few days at a time: quick, without hammering Garmin.
  for (let i = 0; i < dates.length; i += 4) {
    const batch = await Promise.all(
      dates.slice(i, i + 4).map(async (date) => {
        const [sleep, hrv, summary] = await Promise.all([
          soft(userGarminGet<GarminSleepRaw>(userId, `/wellness-service/wellness/dailySleepData/${name}?date=${date}&nonSleepBufferMinutes=60`)),
          soft(userGarminGet<GarminHrvRaw>(userId, `/hrv-service/hrv/${date}`)),
          soft(userGarminGet<GarminSummaryRaw>(userId, `/usersummary-service/usersummary/daily/${name}?calendarDate=${date}`)),
        ]);
        if (!sleep && !hrv && !summary) failures++;
        return parseGarminWellness(date, sleep, hrv, summary);
      }),
    );
    out.push(...batch);
  }
  if (failures === dates.length) throw new Error(t('Could not read sleep and recovery data from Garmin.'));
  saveWellness(userId, out);
  return out.filter(hasData).length;
}

// ---------- Readiness ----------

export type ReadinessLevel = 'good' | 'fair' | 'poor';

export interface Readiness {
  date: string; // the morning these numbers are from
  level: ReadinessLevel;
  reasons: string[]; // what is off, in plain words (empty when all is normal)
  sleepS: number | null;
  sleepScore: number | null;
  restingHr: number | null;
  restingHrNormal: number | null;
  hrvMs: number | null;
  hrvNormal: [number, number] | null;
  hrvStatus: string | null;
  bodyBattery: number | null;
  readinessScore: number | null;
  tempDeviation: number | null;
  sources: WellnessSource[];
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export const fmtSleep = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return m === 60 ? t('{h} h', { h: h + 1 }) : m ? t('{h} h {m} min', { h, m }) : t('{h} h', { h });
};

/**
 * How recovered the runner is this morning, compared with their own last four weeks.
 * Only today's (or, early in the morning, yesterday's) data counts: old numbers say nothing about today.
 */
export function readiness(days: WellnessDay[], today = todayLocal()): Readiness | null {
  const latest = [...days].reverse().find((d) => (d.date === today || d.date === addDays(today, -1)) && hasData(d));
  if (!latest) return null;
  const before = days.filter((d) => d.date < latest.date && d.date >= addDays(latest.date, -28));
  const rhrNormal = before.filter((d) => d.restingHr != null).length >= 5 ? median(before.flatMap((d) => (d.restingHr != null ? [d.restingHr] : []))) : null;
  const hrvVals = before.flatMap((d) => (d.hrvMs != null ? [d.hrvMs] : []));
  const hrvNormal: [number, number] | null =
    latest.hrvBaselineLow != null && latest.hrvBaselineHigh != null
      ? [latest.hrvBaselineLow, latest.hrvBaselineHigh]
      : hrvVals.length >= 7
        ? [Math.round(median(hrvVals)! * 0.9), Math.round(median(hrvVals)! * 1.1)]
        : null;

  const reasons: string[] = [];
  let severe = false;
  if (latest.sleepS != null && latest.sleepS < 6 * 3600) {
    reasons.push(t('Slept only {time}.', { time: fmtSleep(latest.sleepS) }));
    if (latest.sleepS < 5 * 3600) severe = true;
  } else if (latest.sleepScore != null && latest.sleepScore < 50) {
    reasons.push(t('Poor sleep (score {score}).', { score: latest.sleepScore }));
  }
  if (latest.restingHr != null && rhrNormal != null && latest.restingHr >= rhrNormal + 5) {
    reasons.push(t('Resting heart rate {now} bpm, normally {usual}.', { now: Math.round(latest.restingHr), usual: Math.round(rhrNormal) }));
    if (latest.restingHr >= rhrNormal + 9) severe = true;
  }
  const status = latest.hrvStatus?.toUpperCase();
  if (latest.hrvMs != null && hrvNormal && latest.hrvMs < hrvNormal[0]) {
    reasons.push(t('HRV {now} ms, below the usual {low}–{high}.', { now: Math.round(latest.hrvMs), low: Math.round(hrvNormal[0]), high: Math.round(hrvNormal[1]) }));
  } else if (status === 'LOW' || status === 'POOR' || status === 'UNBALANCED') {
    reasons.push(t('HRV is out of balance.'));
  }
  if (latest.bodyBattery != null && latest.bodyBattery < 35) reasons.push(t('Body Battery only reached {v}.', { v: latest.bodyBattery }));
  // Oura: its own readiness score (below 60 is "pay attention") and a raised body temperature, often an early sign of illness.
  if (latest.readinessScore != null && latest.readinessScore < 60) {
    reasons.push(t('Oura readiness only {v}.', { v: Math.round(latest.readinessScore) }));
    if (latest.readinessScore < 45) severe = true;
  }
  if (latest.tempDeviation != null && latest.tempDeviation >= 0.8) {
    reasons.push(t('Body temperature {v} °C above your normal.', { v: latest.tempDeviation.toFixed(1) }));
    if (latest.tempDeviation >= 1.2) severe = true;
  }

  const level: ReadinessLevel = severe || reasons.length >= 2 ? 'poor' : reasons.length === 1 ? 'fair' : 'good';
  return {
    date: latest.date,
    level,
    reasons,
    sleepS: latest.sleepS,
    sleepScore: latest.sleepScore,
    restingHr: latest.restingHr,
    restingHrNormal: rhrNormal,
    hrvMs: latest.hrvMs,
    hrvNormal,
    hrvStatus: latest.hrvStatus,
    bodyBattery: latest.bodyBattery,
    readinessScore: latest.readinessScore ?? null,
    tempDeviation: latest.tempDeviation ?? null,
    sources: latest.sources ?? ['garmin'],
  };
}

/**
 * The last five weeks of mornings. Only runners with Garmin or Oura connected have any: without them
 * (demo accounts included) nothing is shown or used, and data from an earlier connection is ignored.
 */
export function wellnessDays(runner: Pick<User, 'id' | 'email' | 'is_demo'>, today = todayLocal()): WellnessDay[] {
  return connectedWellness(runner.id, addDays(today, -35), today);
}

/** One morning from every connected source, merged (undefined when there is none). */
export function nightOf(userId: string, date: string): WellnessDay | undefined {
  return connectedWellness(userId, date, date)[0];
}

/** Readiness plus the last two weeks, for the runner's and trainer's screens. */
export function wellnessOverview(runner: Pick<User, 'id' | 'email' | 'is_demo'>, today = todayLocal()) {
  const days = wellnessDays(runner, today);
  return { readiness: readiness(days, today), days: days.filter((d) => d.date > addDays(today, -15)) };
}

// ---------- Demo data ----------

/** Four weeks of believable mornings. badNight: last night was short and the body shows it. */
export function demoWellness(today: string, seed: number, badNight: boolean): WellnessDay[] {
  let s = seed;
  const random = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  const rhr = 50 + (seed % 7);
  const hrv = 52 + (seed % 11);
  return Array.from({ length: 28 }, (_, i) => {
    const date = addDays(today, i - 27);
    const last = i === 27 && badNight;
    const sleepS = last ? 5 * 3600 + 10 * 60 : Math.round((6.6 + random() * 1.6) * 3600);
    return {
      ...EMPTY,
      date,
      sleepS,
      deepS: Math.round(sleepS * (0.15 + random() * 0.06)),
      remS: Math.round(sleepS * (0.2 + random() * 0.05)),
      lightS: Math.round(sleepS * 0.55),
      awakeS: Math.round(600 + random() * 1500),
      sleepScore: last ? 41 : Math.round(68 + random() * 22),
      restingHr: last ? rhr + 6 : Math.round(rhr + (random() - 0.5) * 3),
      hrvMs: last ? Math.round(hrv * 0.72) : Math.round(hrv + (random() - 0.5) * 8),
      hrvStatus: last ? 'UNBALANCED' : 'BALANCED',
      hrvBaselineLow: Math.round(hrv * 0.88),
      hrvBaselineHigh: Math.round(hrv * 1.12),
      bodyBattery: last ? 31 : Math.round(70 + random() * 25),
      stressAvg: Math.round(22 + random() * 15),
    };
  });
}
