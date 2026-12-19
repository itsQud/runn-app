// Full recording of one activity: every sample of heart rate, power, pace, cadence, elevation and any
// other metric the watch recorded, plus km splits, device laps and the route.
//
// Garmin: /activity-service/activity/{id}/details (all metric streams) + /splits + the summary.
// Strava: /activities/{id}/streams + /laps.
// Suunto: /v3/workouts/{key} with the stream extensions (shapes only partly documented by Suunto).
// Demo activities get a realistic generated recording so the screen can be tried without a watch.
// Fetched once and cached (recordings don't change).

import { get, run } from './db.ts';
import { userGarminGet } from './garmin/api.ts';
import { stravaGet } from './strava.ts';
import { suuntoGet } from './suunto.ts';

const CACHE_VERSION = 2; // 2: demo accounts with a real watch get their real recordings

export interface Lap {
  index: number;
  distanceM: number;
  durationS: number;
  avgHr?: number;
  avgPower?: number;
  avgCadence?: number;
  elevationGainM?: number;
}

export interface ActivityDetails {
  source: 'garmin' | 'strava' | 'suunto' | 'demo';
  /** Seconds since the start, one per sample. */
  time: number[];
  /** Metres since the start, one per sample (null where unknown). */
  distance: (number | null)[];
  /** Metric streams by key (see METRIC_KEYS); every array has one value per sample. */
  series: Record<string, (number | null)[]>;
  route: [number, number][] | null;
  splits: Lap[]; // per kilometre, computed from the samples
  laps: Lap[]; // laps recorded by the device (intervals, manual laps), if any
  summary: Record<string, number>;
}

// Garmin metric keys → our series keys. Anything else numeric is kept too, under a cleaned-up name.
const GARMIN_KEYS: Record<string, string> = {
  directHeartRate: 'heartRate',
  directPower: 'power',
  directSpeed: 'speed',
  directGradeAdjustedSpeed: 'gradeAdjustedSpeed',
  directDoubleCadence: 'cadence',
  directElevation: 'elevation',
  directGroundContactTime: 'groundContactTime',
  directGroundContactBalanceLeft: 'groundContactBalance',
  directVerticalOscillation: 'verticalOscillation',
  directVerticalRatio: 'verticalRatio',
  directStrideLength: 'strideLength',
  directRespirationRate: 'respirationRate',
  directPerformanceCondition: 'performanceCondition',
  directAirTemperature: 'temperature',
  directBodyBattery: 'bodyBattery',
  directAvailableStamina: 'stamina',
  directPotentialStamina: 'potentialStamina',
  directFractionalCadence: 'fractionalCadence',
};
const SKIP = new Set(['directTimestamp', 'sumDuration', 'sumElapsedDuration', 'sumMovingDuration', 'sumDistance', 'directLatitude', 'directLongitude', 'directRunCadence', 'directFractionalCadence']);

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const camel = (k: string) => k.replace(/^(direct|sum)/, '').replace(/^./, (c) => c.toLowerCase());

// ---------- Garmin ----------

interface GarminDetails {
  metricDescriptors?: { metricsIndex: number; key: string }[];
  activityDetailMetrics?: { metrics: (number | null)[] }[];
}

export function parseGarminDetails(json: GarminDetails): Pick<ActivityDetails, 'time' | 'distance' | 'series' | 'route'> {
  const desc = json.metricDescriptors ?? [];
  const rows = json.activityDetailMetrics ?? [];
  const idx = (key: string) => desc.find((d) => d.key === key)?.metricsIndex;
  const col = (i: number | undefined) => (i == null ? null : rows.map((r) => (isNum(r.metrics[i]) ? (r.metrics[i] as number) : null)));

  const ts = col(idx('directTimestamp'));
  const dur = col(idx('sumDuration')) ?? col(idx('sumElapsedDuration'));
  const t0 = ts?.find(isNum);
  const time = rows.map((_, i) => (dur && isNum(dur[i]) ? dur[i]! : ts && isNum(ts[i]) && t0 != null ? (ts[i]! - t0) / 1000 : i));
  const distance = col(idx('sumDistance')) ?? rows.map(() => null);

  const series: Record<string, (number | null)[]> = {};
  for (const d of desc) {
    if (SKIP.has(d.key)) continue;
    const values = col(d.metricsIndex)!;
    if (!values.some(isNum)) continue;
    series[GARMIN_KEYS[d.key] ?? camel(d.key)] = values;
  }
  // Older devices only report single (one-foot) cadence.
  if (!series.cadence) {
    const single = col(idx('directRunCadence'));
    if (single?.some(isNum)) series.cadence = single.map((v) => (v == null ? null : v < 120 ? v * 2 : v));
  }
  const lat = col(idx('directLatitude'));
  const lon = col(idx('directLongitude'));
  const route = lat && lon ? lat.flatMap((la, i) => (la != null && lon[i] != null ? [[la, lon[i]!] as [number, number]] : [])) : null;
  return { time, distance, series, route: route && route.length > 1 ? route : null };
}

interface GarminLap {
  distance?: number;
  duration?: number;
  averageHR?: number;
  averagePower?: number;
  averageRunCadence?: number;
  elevationGain?: number;
}

function garminLaps(json: { lapDTOs?: GarminLap[] } | null): Lap[] {
  return (json?.lapDTOs ?? []).map((l, i) => ({
    index: i + 1,
    distanceM: l.distance ?? 0,
    durationS: l.duration ?? 0,
    avgHr: l.averageHR,
    avgPower: l.averagePower,
    avgCadence: l.averageRunCadence,
    elevationGainM: l.elevationGain,
  }));
}

const GARMIN_SUMMARY: Record<string, string> = {
  averageHR: 'avgHr',
  maxHR: 'maxHr',
  averagePower: 'avgPower',
  maxPower: 'maxPower',
  normalizedPower: 'normalizedPower',
  averageRunCadence: 'avgCadence',
  maxRunCadence: 'maxCadence',
  strideLength: 'avgStrideLength',
  groundContactTime: 'avgGroundContactTime',
  verticalOscillation: 'avgVerticalOscillation',
  verticalRatio: 'avgVerticalRatio',
  trainingEffect: 'aerobicTrainingEffect',
  anaerobicTrainingEffect: 'anaerobicTrainingEffect',
  trainingStressScore: 'trainingStressScore',
  elevationGain: 'elevationGain',
  elevationLoss: 'elevationLoss',
  calories: 'calories',
  averageSpeed: 'avgSpeed',
  maxSpeed: 'maxSpeed',
  minTemperature: 'minTemperature',
  maxTemperature: 'maxTemperature',
};

async function fromGarmin(userId: string, garminId: string): Promise<Omit<ActivityDetails, 'splits'>> {
  const [details, splits, summary] = await Promise.all([
    userGarminGet<GarminDetails>(userId, `/activity-service/activity/${garminId}/details?maxChartSize=100000&maxPolylineSize=0`),
    userGarminGet<{ lapDTOs?: GarminLap[] }>(userId, `/activity-service/activity/${garminId}/splits`).catch(() => null),
    userGarminGet<{ summaryDTO?: Record<string, unknown>; vO2MaxValue?: number }>(userId, `/activity-service/activity/${garminId}`).catch(() => null),
  ]);
  const s: Record<string, number> = {};
  for (const [k, v] of Object.entries(summary?.summaryDTO ?? {})) if (GARMIN_SUMMARY[k] && isNum(v)) s[GARMIN_SUMMARY[k]] = v;
  if (isNum(summary?.vO2MaxValue)) s.vo2Max = summary!.vO2MaxValue!;
  return { source: 'garmin', ...parseGarminDetails(details), laps: garminLaps(splits), summary: s };
}

// ---------- Strava ----------

type StravaStreams = Record<string, { data: (number | [number, number] | null)[] }>;

export function parseStravaStreams(streams: StravaStreams): Pick<ActivityDetails, 'time' | 'distance' | 'series' | 'route'> {
  const num = (k: string) => (streams[k]?.data as (number | null)[] | undefined)?.map((v) => (isNum(v) ? v : null));
  const time = (num('time') ?? []).map((v, i) => v ?? i);
  const series: Record<string, (number | null)[]> = {};
  const add = (key: string, values?: (number | null)[]) => values?.some(isNum) && (series[key] = values);
  add('heartRate', num('heartrate'));
  add('power', num('watts'));
  add('speed', num('velocity_smooth'));
  add('cadence', num('cadence')?.map((v) => (v == null ? null : v * 2))); // Strava reports one-foot cadence for runs
  add('elevation', num('altitude'));
  add('grade', num('grade_smooth'));
  add('temperature', num('temp'));
  const latlng = streams.latlng?.data as ([number, number] | null)[] | undefined;
  return { time, distance: num('distance') ?? time.map(() => null), series, route: latlng?.filter((p): p is [number, number] => Array.isArray(p)) ?? null };
}

async function fromStrava(userId: string, stravaId: string): Promise<Omit<ActivityDetails, 'splits'>> {
  const keys = 'time,distance,heartrate,watts,cadence,altitude,velocity_smooth,latlng,grade_smooth,temp';
  const [streams, laps, act] = await Promise.all([
    stravaGet<StravaStreams>(userId, `/activities/${stravaId}/streams?keys=${keys}&key_by_type=true`),
    stravaGet<{ distance: number; moving_time: number; average_heartrate?: number; average_watts?: number; average_cadence?: number; total_elevation_gain?: number }[]>(userId, `/activities/${stravaId}/laps`).catch(() => []),
    stravaGet<Record<string, unknown>>(userId, `/activities/${stravaId}`).catch(() => ({}) as Record<string, unknown>),
  ]);
  const s: Record<string, number> = {};
  const pick: Record<string, string> = { average_heartrate: 'avgHr', max_heartrate: 'maxHr', average_watts: 'avgPower', max_watts: 'maxPower', weighted_average_watts: 'normalizedPower', total_elevation_gain: 'elevationGain', calories: 'calories', average_speed: 'avgSpeed', max_speed: 'maxSpeed', suffer_score: 'relativeEffort' };
  for (const [k, v] of Object.entries(act)) if (pick[k] && isNum(v)) s[pick[k]] = v;
  if (isNum(act.average_cadence)) s.avgCadence = (act.average_cadence as number) * 2;
  return {
    source: 'strava',
    ...parseStravaStreams(streams),
    laps: laps.map((l, i) => ({ index: i + 1, distanceM: l.distance, durationS: l.moving_time, avgHr: l.average_heartrate, avgPower: l.average_watts, avgCadence: l.average_cadence ? l.average_cadence * 2 : undefined, elevationGainM: l.total_elevation_gain })),
    summary: s,
  };
}

// ---------- Suunto ----------

interface SuuntoPoint {
  timestamp?: number;
  value?: number | null;
}
export interface SuuntoWorkoutDetail {
  startTime?: number;
  totalAscent?: number;
  energyConsumption?: number;
  avgSpeed?: number;
  maxSpeed?: number;
  hrdata?: { workoutAvgHR?: number; workoutMaxHR?: number };
  extensions?: { type?: string; points?: SuuntoPoint[]; locationPoints?: { timestamp?: number; latitude?: number; longitude?: number }[]; [k: string]: unknown }[];
}

const SUUNTO_EXTENSIONS = 'SummaryExtension,HeartrateStreamExtension,SpeedStreamExtension,AltitudeStreamExtension,CadenceStreamExtension,PowerStreamExtension,TemperatureStreamExtension,LocationStreamExtension';

/**
 * Suunto streams come as separate lists of {timestamp (epoch ms), value}. They are lined up on the
 * longest one. Heart rate and cadence may be in Hz (per second): those become bpm and steps/min.
 */
export function parseSuuntoWorkout(w: SuuntoWorkoutDetail): Pick<ActivityDetails, 'time' | 'distance' | 'series' | 'route' | 'summary'> {
  const ext = (type: string) => w.extensions?.find((e) => e.type === type);
  const stream = (type: string) => (ext(type)?.points ?? []).filter((p): p is { timestamp: number; value: number | null } => isNum(p.timestamp)).sort((a, b) => a.timestamp - b.timestamp);
  const streams: Record<string, ReturnType<typeof stream>> = {
    heartRate: stream('HeartrateStreamExtension'),
    speed: stream('SpeedStreamExtension'),
    elevation: stream('AltitudeStreamExtension'),
    cadence: stream('CadenceStreamExtension'),
    power: stream('PowerStreamExtension'),
    temperature: stream('TemperatureStreamExtension'),
  };
  const base = Object.values(streams).reduce((a, b) => (b.length > a.length ? b : a), [] as ReturnType<typeof stream>);
  const t0 = w.startTime ?? base[0]?.timestamp ?? 0;
  const stamps = base.map((p) => p.timestamp);
  // Value at or just before each base timestamp.
  const align = (pts: ReturnType<typeof stream>) => {
    let j = 0;
    return stamps.map((ts) => {
      while (j + 1 < pts.length && pts[j + 1].timestamp <= ts) j++;
      const p = pts[j];
      return p && p.timestamp <= ts + 1500 && isNum(p.value) ? p.value : null;
    });
  };
  const median = (xs: (number | null)[]) => {
    const v = xs.filter(isNum).sort((a, b) => a - b);
    return v.length ? v[v.length >> 1] : null;
  };
  const series: Record<string, (number | null)[]> = {};
  for (const [key, pts] of Object.entries(streams)) {
    if (!pts.length) continue;
    let values = align(pts);
    const m = median(values);
    if (key === 'heartRate' && m != null && m < 5) values = values.map((v) => (v == null ? null : Math.round(v * 60)));
    if (key === 'cadence' && m != null && m < 5) values = values.map((v) => (v == null ? null : Math.round(v * 120)));
    if (key === 'temperature' && m != null && m > 200) values = values.map((v) => (v == null ? null : +(v - 273.15).toFixed(1)));
    if (values.some(isNum)) series[key] = values;
  }
  const time = stamps.map((ts) => Math.max(0, Math.round((ts - t0) / 1000)));
  // Distance from speed (m/s) between samples.
  let d = 0;
  const distance = series.speed
    ? time.map((ts, i) => {
        if (i > 0) d += (series.speed[i - 1] ?? 0) * (ts - time[i - 1]);
        return +d.toFixed(1);
      })
    : time.map(() => null);
  const loc = (ext('LocationStreamExtension')?.locationPoints ?? []).filter((p) => isNum(p.latitude) && isNum(p.longitude));
  const summary: Record<string, number> = {};
  if (isNum(w.hrdata?.workoutAvgHR) && w.hrdata!.workoutAvgHR! > 0) summary.avgHr = w.hrdata!.workoutAvgHR!;
  if (isNum(w.hrdata?.workoutMaxHR) && w.hrdata!.workoutMaxHR! > 0) summary.maxHr = w.hrdata!.workoutMaxHR!;
  if (isNum(w.totalAscent)) summary.elevationGain = w.totalAscent;
  if (isNum(w.energyConsumption)) summary.calories = w.energyConsumption;
  if (isNum(w.avgSpeed)) summary.avgSpeed = w.avgSpeed;
  if (isNum(w.maxSpeed)) summary.maxSpeed = w.maxSpeed;
  const sx = ext('SummaryExtension') as Record<string, unknown> | undefined;
  if (isNum(sx?.avgPower)) summary.avgPower = sx!.avgPower as number;
  if (isNum(sx?.maxPower)) summary.maxPower = sx!.maxPower as number;
  if (isNum(sx?.pte)) summary.aerobicTrainingEffect = sx!.pte as number;
  return { time, distance, series, route: loc.length ? loc.map((p) => [p.latitude!, p.longitude!]) : null, summary };
}

async function fromSuunto(userId: string, workoutKey: string): Promise<Omit<ActivityDetails, 'splits'>> {
  const w = await suuntoGet<{ payload?: SuuntoWorkoutDetail }>(userId, `/v3/workouts/${encodeURIComponent(workoutKey)}?extensions=${SUUNTO_EXTENSIONS}`);
  return { source: 'suunto', ...parseSuuntoWorkout(w?.payload ?? {}), laps: [] };
}

// ---------- Demo: a realistic generated recording ----------

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export function demoRecording(a: { id: string; name: string; distanceM: number; durationS: number; avgHr?: number; maxHr?: number }): Omit<ActivityDetails, 'splits'> {
  const random = rng(hash(a.id));
  const step = 2; // one sample every 2 seconds, like a watch in smart recording
  const n = Math.max(30, Math.round(a.durationS / step));
  const kind = /interval/i.test(a.name) ? 'intervals' : /tempo/i.test(a.name) ? 'tempo' : 'steady';
  // Effort 0–1 over time: warm-up, main set, cool-down.
  const effortAt = (f: number) => {
    if (kind === 'steady') return 0.55 + 0.04 * Math.sin(f * 9) + 0.06 * f;
    if (f < 0.2 || f > 0.88) return 0.45;
    if (kind === 'tempo') return 0.85;
    return Math.floor((f - 0.2) / 0.085) % 2 === 0 ? 0.97 : 0.5; // fast/easy repeats
  };
  const rawSpeed: number[] = [];
  const effort: number[] = [];
  for (let i = 0; i < n; i++) {
    const e = effortAt(i / n);
    effort.push(e);
    rawSpeed.push((2.2 + 2.6 * e) * (0.97 + random() * 0.06));
  }
  const scale = a.distanceM / (rawSpeed.reduce((s, v) => s + v, 0) * step);
  const speed = rawSpeed.map((v) => v * scale);
  const time: number[] = [];
  const distance: number[] = [];
  let d = 0;
  for (let i = 0; i < n; i++) {
    time.push(i * step);
    d += speed[i] * step;
    distance.push(+d.toFixed(1));
  }
  // Heart rate follows effort with a lag, scaled to the activity's average.
  const hrRest = 70;
  const hrMax = a.maxHr ?? 188;
  const hr: number[] = [];
  let h = hrRest + 20;
  for (let i = 0; i < n; i++) {
    const target = hrRest + (hrMax - hrRest) * (0.45 + 0.5 * effort[i]) + i * 0.004;
    h += (target - h) * 0.04;
    hr.push(h + (random() - 0.5) * 2);
  }
  if (a.avgHr) {
    // Scale (not shift) around resting HR so the average matches without flattening at the max.
    const mean = hr.reduce((s, v) => s + v, 0) / n;
    const peak = Math.max(...hr);
    let k = (a.avgHr - hrRest) / (mean - hrRest);
    k = Math.min(k, (hrMax - 1 - hrRest) / (peak - hrRest)); // never above max
    for (let i = 0; i < n; i++) hr[i] = hrRest + (hr[i] - hrRest) * k;
  }
  // Rolling hills: smooth elevation profile.
  const elevation: number[] = [];
  const phase = random() * 6;
  for (let i = 0; i < n; i++) elevation.push(110 + 9 * Math.sin(distance[i] / 700 + phase) + 4 * Math.sin(distance[i] / 230));
  const grade = elevation.map((e, i) => (i ? (e - elevation[i - 1]) / Math.max(0.5, speed[i] * step) : 0));
  const cadence = speed.map((v) => 150 + 9 * v + (random() - 0.5) * 3);
  const power = speed.map((v, i) => 70 * v * 1.02 * (1 + grade[i] * 3) + (random() - 0.5) * 8);
  const gct = speed.map((v) => 330 - 28 * v + (random() - 0.5) * 6);
  const vo = speed.map((v) => 9.6 - 0.35 * v + (random() - 0.5) * 0.3);
  const stride = speed.map((v, i) => ((v * 60) / cadence[i]) * 100);
  const vr = vo.map((v, i) => (v / stride[i]) * 100);
  const resp = hr.map((v) => 18 + (v - hrRest) * 0.18 + (random() - 0.5) * 2);
  const r1 = (arr: number[], digits = 1) => arr.map((v) => +v.toFixed(digits));
  // A loop route around Vilnius old town, sized to the distance.
  const radius = a.distanceM / (2 * Math.PI) / 111_000;
  const route = distance.map((dist) => {
    const angle = (dist / a.distanceM) * 2 * Math.PI;
    const wobble = 1 + 0.12 * Math.sin(angle * 5 + phase);
    return [+(54.6872 + radius * wobble * Math.sin(angle)).toFixed(6), +(25.2797 + (radius * wobble * Math.cos(angle) - radius) / 0.58).toFixed(6)] as [number, number];
  }).filter((_, i) => i % 3 === 0);
  return {
    source: 'demo',
    time,
    distance,
    series: {
      heartRate: r1(hr, 0),
      power: r1(power, 0),
      speed: r1(speed, 2),
      cadence: r1(cadence, 0),
      elevation: r1(elevation),
      groundContactTime: r1(gct, 0),
      verticalOscillation: r1(vo),
      strideLength: r1(stride, 0),
      verticalRatio: r1(vr),
      respirationRate: r1(resp, 0),
    },
    route,
    laps: [],
    summary: {},
  };
}

// ---------- Splits, summary fill-in, cache ----------

const avg = (v: (number | null)[]) => {
  const xs = v.filter(isNum);
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : undefined;
};

/** Per-kilometre splits from the samples. */
export function kmSplits(d: Omit<ActivityDetails, 'splits'>): Lap[] {
  const out: Lap[] = [];
  let start = 0;
  let nextKm = 1000;
  const close = (end: number, index: number) => {
    const slice = (k: string) => (d.series[k] ?? []).slice(start, end + 1);
    const elev = slice('elevation');
    let gain = 0;
    for (let i = 1; i < elev.length; i++) if (isNum(elev[i]) && isNum(elev[i - 1]) && elev[i]! > elev[i - 1]!) gain += elev[i]! - elev[i - 1]!;
    out.push({
      index,
      distanceM: (d.distance[end] ?? 0) - (d.distance[start] ?? 0),
      durationS: d.time[end] - d.time[start],
      avgHr: avg(slice('heartRate')),
      avgPower: avg(slice('power')),
      avgCadence: avg(slice('cadence')),
      elevationGainM: elev.length ? gain : undefined,
    });
    start = end;
  };
  for (let i = 0; i < d.time.length; i++) {
    const dist = d.distance[i];
    if (isNum(dist) && dist >= nextKm) {
      close(i, out.length + 1);
      nextKm += 1000;
    }
  }
  const last = d.time.length - 1;
  if (last > start && isNum(d.distance[last]) && d.distance[last]! - (d.distance[start] ?? 0) > 50) close(last, out.length + 1);
  return out;
}

function fillSummary(d: Omit<ActivityDetails, 'splits'>) {
  const s = d.summary;
  const max = (v?: (number | null)[]) => (v?.some(isNum) ? Math.max(...v.filter(isNum)) : undefined);
  const set = (k: string, v?: number) => s[k] == null && v != null && (s[k] = +v.toFixed(1));
  set('avgHr', avg(d.series.heartRate ?? []));
  set('maxHr', max(d.series.heartRate));
  set('avgPower', avg(d.series.power ?? []));
  set('maxPower', max(d.series.power));
  set('avgCadence', avg(d.series.cadence ?? []));
  set('avgGroundContactTime', avg(d.series.groundContactTime ?? []));
  set('avgVerticalOscillation', avg(d.series.verticalOscillation ?? []));
  set('avgStrideLength', avg(d.series.strideLength ?? []));
  set('avgVerticalRatio', avg(d.series.verticalRatio ?? []));
}

interface ActivityRowLite {
  id: string;
  source: 'garmin' | 'strava' | 'suunto' | 'whoop' | 'oura';
  name: string;
  distance_m: number | null;
  duration_s: number | null;
  avg_hr: number | null;
  max_hr: number | null;
}

/** Details for one of the user's activities (cached after the first fetch). */
export async function getActivityDetails(userId: string, activityId: string, isDemo: boolean): Promise<ActivityDetails | null> {
  const row = get<ActivityRowLite>('SELECT id, source, name, distance_m, duration_s, avg_hr, max_hr FROM activities WHERE id = ? AND user_id = ?', activityId, userId);
  if (!row) return null;
  // WHOOP's and Oura's APIs have no recording (samples, laps or route) for a workout: only its summary.
  if (row.source === 'whoop' || row.source === 'oura') return null;
  const cached = get<{ data: string }>('SELECT data FROM activity_details WHERE activity_id = ? AND user_id = ? AND version = ?', activityId, userId, CACHE_VERSION);
  if (cached) return JSON.parse(cached.data) as ActivityDetails;

  let base: Omit<ActivityDetails, 'splits'>;
  // Only seeded demo activities get a generated recording; a demo account connected to a real watch
  // shows what the watch recorded.
  if (row.id.startsWith('demo-') || (isDemo && !/^(garmin|strava|suunto)-/.test(row.id))) {
    base = demoRecording({ id: row.id, name: row.name, distanceM: row.distance_m ?? 5000, durationS: row.duration_s ?? 1800, avgHr: row.avg_hr ?? undefined, maxHr: row.max_hr ?? undefined });
  } else if (row.source === 'garmin') {
    base = await fromGarmin(userId, row.id.replace(/^garmin-/, ''));
  } else if (row.source === 'suunto') {
    base = await fromSuunto(userId, row.id.replace(/^suunto-/, ''));
  } else {
    base = await fromStrava(userId, row.id.replace(/^strava-/, ''));
  }
  fillSummary(base);
  const details: ActivityDetails = { ...base, splits: kmSplits(base) };
  run(
    `INSERT INTO activity_details (activity_id, user_id, version, data, fetched_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(activity_id) DO UPDATE SET version = excluded.version, data = excluded.data, fetched_at = excluded.fetched_at`,
    activityId,
    userId,
    CACHE_VERSION,
    JSON.stringify(details),
    new Date().toISOString(),
  );
  return details;
}
