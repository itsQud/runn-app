// Recovery data from the watch: sleep, resting heart rate, HRV and Body Battery, one row per morning.
// Imported from Garmin Connect (Strava has no such data). The plan coaches and the trainer use the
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
  /** Fell asleep / woke up, local time "YYYY-MM-DDTHH:MM". */
  sleepStart?: string | null;
  sleepEnd?: string | null;
  /** How much sleep the watch says this night needed (it adjusts for training, HRV and recent sleep), and the runner's usual need. */
  sleepNeedS?: number | null;
  sleepNeedBaselineS?: number | null;
  /** The watch's recommended bedtime window, minutes after midnight [from, to]. */
  bedtimeWindow?: [number, number] | null;
  /** Sleep stages as [from, to, stage] in minutes after sleepStart; stage 0 deep, 1 light, 2 REM, 3 awake. */
  stages?: [number, number, number][] | null;
}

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
  sleepStart: null,
  sleepEnd: null,
  sleepNeedS: null,
  sleepNeedBaselineS: null,
  bedtimeWindow: null,
  stages: null,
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
    /** Epoch ms, but shifted so that reading it as UTC gives the runner's local clock time. */
    sleepStartTimestampLocal?: number;
    sleepEndTimestampLocal?: number;
    sleepStartTimestampGMT?: number;
    sleepNeed?: { actual?: number; baseline?: number; recommendedBedtimeStartMins?: number; recommendedBedtimeEndMins?: number };
  };
  /** activityLevel: 0 deep, 1 light, 2 REM, 3 awake; times in GMT. */
  sleepLevels?: { startGMT?: string; endGMT?: string; activityLevel?: number }[];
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

const localClock = (ms: number | undefined) => (typeof ms === 'number' && ms > 0 ? new Date(ms).toISOString().slice(0, 16) : null);
const minutesOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1440 ? Math.round(v) : null);

/** Sleep stages as minutes after falling asleep, joined where the same stage continues. */
function parseStages(levels: GarminSleepRaw['sleepLevels'], startGmt: number | undefined, sleepS: number | null): [number, number, number][] | null {
  if (!levels?.length || !startGmt || !sleepS) return null;
  const out: [number, number, number][] = [];
  for (const l of levels) {
    const a = Date.parse(`${l.startGMT}Z`);
    const b = Date.parse(`${l.endGMT}Z`);
    const lvl = l.activityLevel;
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a || typeof lvl !== 'number' || lvl < 0 || lvl > 3) continue;
    const from = Math.max(0, Math.round((a - startGmt) / 60000));
    const to = Math.round((b - startGmt) / 60000);
    if (to <= from) continue;
    const prev = out[out.length - 1];
    if (prev && prev[2] === lvl && prev[1] >= from) prev[1] = to;
    else out.push([from, to, lvl]);
  }
  return out.length ? out : null;
}

export function parseGarminWellness(date: string, sleep: GarminSleepRaw | null, hrv: GarminHrvRaw | null, summary: GarminSummaryRaw | null): WellnessDay {
  const s = sleep?.dailySleepDTO;
  const h = hrv?.hrvSummary;
  const need = s?.sleepNeed;
  const bedFrom = minutesOrNull(need?.recommendedBedtimeStartMins);
  const bedTo = minutesOrNull(need?.recommendedBedtimeEndMins);
  const sleepS = n(s?.sleepTimeSeconds);
  return {
    date,
    sleepS,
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
    sleepStart: sleepS ? localClock(s?.sleepStartTimestampLocal) : null,
    sleepEnd: sleepS ? localClock(s?.sleepEndTimestampLocal) : null,
    sleepNeedS: n(need?.actual) != null ? need!.actual! * 60 : null,
    sleepNeedBaselineS: n(need?.baseline) != null ? need!.baseline! * 60 : null,
    bedtimeWindow: bedFrom != null && bedTo != null ? [bedFrom, bedTo] : null,
    stages: parseStages(sleep?.sleepLevels, s?.sleepStartTimestampGMT, sleepS),
  };
}

const hasData = (d: WellnessDay) => Object.entries(d).some(([k, v]) => k !== 'date' && v != null);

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
  sleep_start: string | null;
  sleep_end: string | null;
  sleep_need_s: number | null;
  sleep_need_baseline_s: number | null;
  bedtime_window: string | null;
  sleep_stages: string | null;
}

export function saveWellness(userId: string, days: WellnessDay[]) {
  tx(() => {
    for (const d of days) {
      if (!hasData(d)) continue;
      run(
        `INSERT INTO wellness (user_id, date, sleep_s, deep_s, rem_s, light_s, awake_s, sleep_score, resting_hr, hrv_ms, hrv_status, hrv_baseline_low, hrv_baseline_high, body_battery, stress_avg,
           sleep_start, sleep_end, sleep_need_s, sleep_need_baseline_s, bedtime_window, sleep_stages, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, date) DO UPDATE SET sleep_s = excluded.sleep_s, deep_s = excluded.deep_s, rem_s = excluded.rem_s, light_s = excluded.light_s,
           awake_s = excluded.awake_s, sleep_score = excluded.sleep_score, resting_hr = excluded.resting_hr, hrv_ms = excluded.hrv_ms, hrv_status = excluded.hrv_status,
           hrv_baseline_low = excluded.hrv_baseline_low, hrv_baseline_high = excluded.hrv_baseline_high, body_battery = excluded.body_battery,
           stress_avg = excluded.stress_avg, sleep_start = excluded.sleep_start, sleep_end = excluded.sleep_end, sleep_need_s = excluded.sleep_need_s,
           sleep_need_baseline_s = excluded.sleep_need_baseline_s, bedtime_window = excluded.bedtime_window, sleep_stages = excluded.sleep_stages,
           updated_at = excluded.updated_at`,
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
        d.sleepStart ?? null,
        d.sleepEnd ?? null,
        d.sleepNeedS ?? null,
        d.sleepNeedBaselineS ?? null,
        d.bedtimeWindow ? JSON.stringify(d.bedtimeWindow) : null,
        d.stages ? JSON.stringify(d.stages) : null,
        new Date().toISOString(),
      );
    }
  });
}

export function getWellness(userId: string, from: string, to: string): WellnessDay[] {
  return all<Row>(
    `SELECT date, sleep_s, deep_s, rem_s, light_s, awake_s, sleep_score, resting_hr, hrv_ms, hrv_status, hrv_baseline_low, hrv_baseline_high, body_battery, stress_avg,
       sleep_start, sleep_end, sleep_need_s, sleep_need_baseline_s, bedtime_window, sleep_stages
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
    sleepStart: r.sleep_start,
    sleepEnd: r.sleep_end,
    sleepNeedS: r.sleep_need_s,
    sleepNeedBaselineS: r.sleep_need_baseline_s,
    bedtimeWindow: r.bedtime_window ? (JSON.parse(r.bedtime_window) as [number, number]) : null,
    stages: r.sleep_stages ? (JSON.parse(r.sleep_stages) as [number, number, number][]) : null,
  }));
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
  // Nights saved before bedtimes were imported don't count, so they are fetched again once.
  const known =
    get<{ c: number }>('SELECT COUNT(*) AS c FROM wellness WHERE user_id = ? AND date >= ? AND (sleep_s IS NULL OR sleep_start IS NOT NULL)', userId, addDays(today, -28))?.c ?? 0;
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
  } else if (latest.sleepS != null && latest.sleepNeedS != null && latest.sleepS < latest.sleepNeedS - 75 * 60) {
    reasons.push(t('Slept {time}, but needed {need}.', { time: fmtSleep(latest.sleepS), need: fmtSleep(latest.sleepNeedS) }));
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
  };
}

// ---------- Sleep: need, shortfall and regularity ----------

/** Below 7 h is too little for an adult who trains; above 9 h is more than most adults need (AASM and Sleep Research Society). */
export const SLEEP_LOW_S = 7 * 3600;
export const SLEEP_HIGH_S = 9 * 3600;
const DEFAULT_NEED_S = 8 * 3600;
/** About how long it takes to fall asleep, added when suggesting a bedtime. */
const FALL_ASLEEP_MIN = 15;

export interface SleepNight {
  date: string; // the morning
  start: string | null; // "YYYY-MM-DDTHH:MM", local
  end: string | null;
  sleepS: number | null;
  needS: number; // what that night needed
  stages: [number, number, number][] | null;
}

export interface SleepSummary {
  /** The 7 nights ending on the latest morning, oldest first; nights without data are included (sleepS null). */
  nights: SleepNight[];
  needS: number;
  needFrom: 'garmin' | 'usual' | 'default';
  usualNeedS: number | null;
  lowS: number;
  highS: number;
  lastS: number | null;
  avgS: number | null;
  nightsWithData: number;
  /** Total shortfall against the need over these nights (extra sleep on one night doesn't cancel it). */
  debtS: number;
  shortNights: number;
  /** Clock times as minutes after midnight, with their spread (standard deviation, minutes). */
  bedtime: { avg: number; spread: number } | null;
  wake: { avg: number; spread: number } | null;
  regularity: 'steady' | 'variable' | 'irregular' | null;
  verdict: 'enough' | 'short' | 'very_short' | null;
  /** Tonight: how long to sleep, when to go to bed and when that means waking up (minutes after midnight). */
  tonight: { sleepS: number; bedtime: number; wake: number; window: [number, number] | null };
}

const clockMin = (ts: string) => Number(ts.slice(11, 13)) * 60 + Number(ts.slice(14, 16));
const meanSd = (xs: number[]) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return { avg: m, spread: Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) };
};
const mod = (m: number) => ((Math.round(m) % 1440) + 1440) % 1440;

/** How the last week of sleep compares with what the runner needs, and when to go to bed tonight. */
export function sleepSummary(days: WellnessDay[], end: string): SleepSummary | null {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const recent = days.filter((d) => d.date <= end && d.date > addDays(end, -28));
  const latestNeed = [...recent].reverse().find((d) => d.sleepNeedS != null)?.sleepNeedS ?? null;
  const usual = median(recent.flatMap((d) => (d.sleepNeedBaselineS != null ? [d.sleepNeedBaselineS] : [])));
  const needS = latestNeed ?? usual ?? DEFAULT_NEED_S;
  const needFrom = latestNeed != null ? 'garmin' : usual != null ? 'usual' : 'default';

  const nights: SleepNight[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(end, i - 6);
    const d = byDate.get(date);
    return { date, start: d?.sleepStart ?? null, end: d?.sleepEnd ?? null, sleepS: d?.sleepS ?? null, needS: d?.sleepNeedS ?? needS, stages: d?.stages ?? null };
  });
  const slept = nights.filter((x) => x.sleepS != null);
  if (!slept.length) return null;

  const debtS = slept.reduce((a, x) => a + Math.max(0, x.needS - x.sleepS!), 0);
  const shortNights = slept.filter((x) => x.sleepS! < x.needS - 20 * 60).length;
  // Bedtimes after midnight count as late evening (00:30 → 24:30) so the average doesn't land at noon.
  const beds = nights.flatMap((x) => (x.start ? [clockMin(x.start) < 12 * 60 ? clockMin(x.start) + 1440 : clockMin(x.start)] : []));
  const wakes = nights.flatMap((x) => (x.end ? [clockMin(x.end)] : []));
  const bed = beds.length >= 3 ? meanSd(beds) : null;
  const wake = wakes.length >= 3 ? meanSd(wakes) : null;
  const worst = Math.max(bed?.spread ?? 0, wake?.spread ?? 0);
  const regularity = bed || wake ? (worst < 30 ? 'steady' : worst < 60 ? 'variable' : 'irregular') : null;

  const last = nights[6].sleepS;
  const lastNeed = nights[6].needS;
  const verdict = last == null ? null : last >= lastNeed - 20 * 60 ? 'enough' : last >= lastNeed - 75 * 60 ? 'short' : 'very_short';

  // Garmin's need already adds back recent short nights; otherwise add a share of the week's shortfall.
  const tonightS = Math.round((needS + (needFrom === 'garmin' ? 0 : Math.min(debtS / 4, 45 * 60))) / 300) * 300;
  const window = [...recent].reverse().find((d) => d.bedtimeWindow)?.bedtimeWindow ?? null;
  // With Garmin's recommended bedtime, start from it; otherwise count back from the usual wake-up.
  const bedAt = window ? window[0] : (wake ? wake.avg : 7 * 60) - tonightS / 60 - FALL_ASLEEP_MIN;
  const wakeAt = window ? window[0] + FALL_ASLEEP_MIN + tonightS / 60 : wake ? wake.avg : 7 * 60;

  return {
    nights,
    needS,
    needFrom,
    usualNeedS: usual,
    lowS: SLEEP_LOW_S,
    highS: SLEEP_HIGH_S,
    lastS: last,
    avgS: Math.round(slept.reduce((a, x) => a + x.sleepS!, 0) / slept.length),
    nightsWithData: slept.length,
    debtS,
    shortNights,
    bedtime: bed ? { avg: mod(bed.avg), spread: Math.round(bed.spread) } : null,
    wake: wake ? { avg: mod(wake.avg), spread: Math.round(wake.spread) } : null,
    regularity,
    verdict,
    tonight: { sleepS: tonightS, bedtime: mod(bedAt), wake: mod(wakeAt), window },
  };
}

/**
 * The last five weeks of mornings. Only runners with Garmin connected have any: without it (demo
 * accounts included) nothing is shown or used, and data from an earlier Garmin connection is ignored.
 */
export function wellnessDays(runner: Pick<User, 'id' | 'email' | 'is_demo'>, today = todayLocal()): WellnessDay[] {
  if (!getIntegration(runner.id, 'garmin')) return [];
  return getWellness(runner.id, addDays(today, -35), today);
}

/** Readiness plus the last two weeks, for the runner's and trainer's screens. */
export function wellnessOverview(runner: Pick<User, 'id' | 'email' | 'is_demo'>, today = todayLocal()) {
  const days = wellnessDays(runner, today);
  const r = readiness(days, today);
  return { readiness: r, sleep: r ? sleepSummary(days, r.date) : null, days: days.filter((d) => d.date > addDays(today, -15)) };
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
    // Asleep around 23:00 (later on the bad night); wakes up after sleepS plus time awake in the night.
    const bed = 23 * 60 + Math.round((random() - 0.5) * 60) + (last ? 90 : 0);
    const at = (m: number) => `${addDays(date, m < 1440 ? -1 : 0)}T${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    return {
      ...EMPTY,
      date,
      sleepS,
      sleepStart: at(bed),
      sleepEnd: at(bed + Math.round(sleepS / 60) + 20),
      sleepNeedS: 8 * 3600,
      sleepNeedBaselineS: 8 * 3600,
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
