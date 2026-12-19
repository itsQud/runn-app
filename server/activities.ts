import { refreshLevel } from './runnerLevel.ts';
import { all, get, getIntegration, run, saveIntegration, tx } from './db.ts';
import { userGarminGet } from './garmin/api.ts';
import { stravaGet } from './strava.ts';
import { suuntoGet } from './suunto.ts';
import { syncGarminWellness, syncOuraWellness, syncSuuntoWellness, syncWhoopWellness } from './wellness.ts';
import { whoopCollection, whoopLocal } from './whoop.ts';
import { ouraList } from './oura.ts';
import { addDays, todayLocal } from './analytics/dates.ts';

export type Source = 'garmin' | 'strava' | 'suunto' | 'whoop' | 'oura';
/** When the same workout comes from several services, the first one's numbers win (watches first). */
const SOURCE_RANK: Record<Source, number> = { garmin: 0, suunto: 1, strava: 2, whoop: 3, oura: 4 };

/** One workout as shown in the app. Metric units; the client formats km/mi. */
export interface Activity {
  id: string;
  name: string;
  type: string; // human readable, e.g. "Running"
  isRun: boolean;
  start: string; // runner's local time "YYYY-MM-DDTHH:mm:ss"
  date: string; // YYYY-MM-DD (local)
  sources: Source[];
  distanceM?: number;
  durationS?: number;
  paceSPerKm?: number;
  avgHr?: number;
  maxHr?: number;
  elevationM?: number;
  calories?: number;
}

interface ActivityRow {
  id: string;
  source: Source;
  name: string;
  type: string;
  start_local: string;
  date: string;
  distance_m: number | null;
  duration_s: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  elevation_m: number | null;
  calories: number | null;
}

const RUN_RE = /run|trail|treadmill|track/i;
export const isRunType = (type: string) => RUN_RE.test(type);

const prettyType = (raw: string) =>
  raw
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());
// Both APIs give local times; normalise to "YYYY-MM-DDTHH:mm:ss".
const localIso = (s: string) => s.replace(' ', 'T').replace(/Z$/, '').slice(0, 19);
const pos = (n?: number | null) => (n != null && n > 0 ? n : null);

// ---------- Import from providers ----------

export interface GarminRaw {
  activityId: number;
  activityName: string;
  activityType?: { typeKey: string };
  startTimeLocal: string;
  distance?: number;
  duration?: number;
  movingDuration?: number;
  averageHR?: number;
  maxHR?: number;
  elevationGain?: number;
  calories?: number;
}

export function fromGarmin(a: GarminRaw): ActivityRow {
  const start = localIso(a.startTimeLocal);
  return {
    id: `garmin-${a.activityId}`,
    source: 'garmin',
    name: a.activityName || 'Activity',
    type: prettyType(a.activityType?.typeKey ?? 'activity'),
    start_local: start,
    date: start.slice(0, 10),
    distance_m: pos(a.distance),
    duration_s: pos(a.movingDuration ?? a.duration),
    avg_hr: pos(a.averageHR),
    max_hr: pos(a.maxHR),
    elevation_m: a.elevationGain ?? null,
    calories: pos(a.calories),
  };
}

export interface StravaRaw {
  id: number;
  name: string;
  sport_type?: string;
  type?: string;
  start_date_local: string;
  distance?: number;
  moving_time?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  total_elevation_gain?: number;
  calories?: number;
}

export function fromStrava(a: StravaRaw): ActivityRow {
  const start = localIso(a.start_date_local);
  return {
    id: `strava-${a.id}`,
    source: 'strava',
    name: a.name || 'Activity',
    type: prettyType(a.sport_type ?? a.type ?? 'activity'),
    start_local: start,
    date: start.slice(0, 10),
    distance_m: pos(a.distance),
    duration_s: pos(a.moving_time),
    avg_hr: pos(a.average_heartrate),
    max_hr: pos(a.max_heartrate),
    elevation_m: a.total_elevation_gain ?? null,
    calories: pos(a.calories),
  };
}

// Suunto App activity ids (apizone.suunto.com, "Activities" document). Unknown ids show as "Activity".
const SUUNTO_TYPES: Record<number, string> = {
  0: 'Walking', 1: 'Running', 2: 'Cycling', 3: 'CrossCountrySkiing', 10: 'MountainBiking', 11: 'Hiking', 12: 'RollerSkating',
  13: 'DownhillSkiing', 14: 'Paddling', 15: 'Rowing', 16: 'Golf', 17: 'Indoor', 19: 'BallGames', 20: 'OutdoorGym', 21: 'Swimming',
  22: 'TrailRunning', 23: 'Gym', 24: 'NordicWalking', 29: 'Climbing', 31: 'SkiTouring', 32: 'FitnessClass', 51: 'Yoga',
  52: 'IndoorCycling', 53: 'Treadmill', 54: 'Crossfit', 55: 'Crosstrainer', 56: 'RollerSkiing', 57: 'IndoorRowing', 58: 'Stretching',
  59: 'TrackAndField', 60: 'Orienteering', 65: 'SnowShoeing', 68: 'Multisport', 70: 'Trekking', 73: 'CircuitTraining', 74: 'Triathlon',
  83: 'Mountaineering', 85: 'OpenwaterSwimming', 92: 'Swimrun', 93: 'Duathlon', 95: 'ObstacleRacing', 99: 'GravelCycling',
  103: 'TrackRunning', 105: 'EBiking', 115: 'VerticalRunning', 117: 'SkateSkiing', 118: 'ClassicSkiing', 120: 'Pilates',
};

export interface SuuntoRaw {
  workoutKey: string;
  workoutName?: string;
  activityId?: number;
  startTime: number; // epoch ms (UTC)
  timeOffsetInMinutes?: number;
  totalTime?: number; // s
  totalDistance?: number; // m
  totalAscent?: number; // m
  energyConsumption?: number; // kcal
  hrdata?: { workoutAvgHR?: number; workoutMaxHR?: number; avg?: number; hrmax?: number };
}

export function fromSuunto(a: SuuntoRaw): ActivityRow {
  // Suunto gives UTC milliseconds plus the runner's offset at the time.
  const start = new Date(a.startTime + (a.timeOffsetInMinutes ?? 0) * 60000).toISOString().slice(0, 19);
  const type = prettyType(SUUNTO_TYPES[a.activityId ?? -1] ?? 'activity');
  return {
    id: `suunto-${a.workoutKey}`,
    source: 'suunto',
    name: a.workoutName?.trim() || type,
    type,
    start_local: start,
    date: start.slice(0, 10),
    distance_m: pos(a.totalDistance),
    duration_s: pos(a.totalTime),
    avg_hr: pos(a.hrdata?.workoutAvgHR ?? a.hrdata?.avg),
    max_hr: pos(a.hrdata?.workoutMaxHR ?? a.hrdata?.hrmax),
    elevation_m: a.totalAscent ?? null,
    calories: pos(a.energyConsumption),
  };
}

export interface WhoopWorkoutRaw {
  id: string;
  start: string;
  end: string;
  timezone_offset?: string;
  sport_name?: string;
  score_state?: string;
  score?: {
    average_heart_rate?: number;
    max_heart_rate?: number;
    kilojoule?: number;
    distance_meter?: number;
    altitude_gain_meter?: number;
  };
}

export function fromWhoop(a: WhoopWorkoutRaw): ActivityRow {
  const start = whoopLocal(a.start, a.timezone_offset);
  const sc = a.score_state === 'SCORED' ? a.score : undefined;
  return {
    id: `whoop-${a.id}`,
    source: 'whoop',
    name: prettyType(a.sport_name || 'activity'),
    type: prettyType(a.sport_name || 'activity'),
    start_local: start,
    date: start.slice(0, 10),
    distance_m: pos(sc?.distance_meter),
    duration_s: pos((Date.parse(a.end) - Date.parse(a.start)) / 1000),
    avg_hr: pos(sc?.average_heart_rate),
    max_hr: pos(sc?.max_heart_rate),
    elevation_m: sc?.altitude_gain_meter ?? null,
    calories: sc?.kilojoule ? Math.round(sc.kilojoule / 4.184) : null,
  };
}

export interface OuraWorkoutRaw {
  id: string;
  activity: string; // e.g. "running", "walking", "cycling"
  label?: string | null;
  start_datetime: string; // local time with offset, e.g. "2026-12-18T07:02:11+02:00"
  end_datetime: string;
  distance?: number | null;
  calories?: number | null;
}

export function fromOura(a: OuraWorkoutRaw): ActivityRow {
  const start = a.start_datetime.replace(' ', 'T').slice(0, 19); // local time; the offset is dropped
  const seconds = (Date.parse(a.end_datetime) - Date.parse(a.start_datetime)) / 1000;
  const type = prettyType(a.activity || 'activity');
  return {
    id: `oura-${a.id}`,
    source: 'oura',
    name: a.label || type,
    type,
    start_local: start,
    date: start.slice(0, 10),
    distance_m: pos(a.distance),
    duration_s: Number.isFinite(seconds) ? pos(Math.round(seconds)) : null,
    avg_hr: null,
    max_hr: null,
    elevation_m: null,
    calories: pos(a.calories),
  };
}

export function saveActivities(userId: string, rows: ActivityRow[]) {
  tx(() => {
    for (const r of rows) {
      run(
        `INSERT INTO activities (id, user_id, source, name, type, start_local, date, distance_m, duration_s, avg_hr, max_hr, elevation_m, calories)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, distance_m = excluded.distance_m,
           duration_s = excluded.duration_s, avg_hr = excluded.avg_hr, max_hr = excluded.max_hr,
           elevation_m = excluded.elevation_m, calories = excluded.calories`,
        r.id,
        userId,
        r.source,
        r.name,
        r.type,
        r.start_local,
        r.date,
        r.distance_m,
        r.duration_s,
        r.avg_hr,
        r.max_hr,
        r.elevation_m,
        r.calories,
      );
    }
    run(`UPDATE users SET last_sync_at = ? WHERE id = ?`, new Date().toISOString(), userId);
  });
}

function markSuuntoSynced(userId: string) {
  const s = getIntegration<Record<string, unknown>>(userId, 'suunto');
  if (!s || s.synced) return;
  const { connectedAt, ...data } = s;
  saveIntegration(userId, 'suunto', { ...data, synced: true }, connectedAt);
}

/** Pulls recent activities from every connected service into the database. */
export async function syncActivities(userId: string, count?: number) {
  // First import goes further back so trends and fitness have history to work with.
  count ??= get<{ last_sync_at: string | null }>('SELECT last_sync_at FROM users WHERE id = ?', userId)?.last_sync_at ? 40 : 100;
  const errors: { source: Source; message: string }[] = [];
  let imported = 0;
  const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

  if (getIntegration(userId, 'garmin')) {
    try {
      const list = await userGarminGet<GarminRaw[]>(userId, `/activitylist-service/activities/search/activities?start=0&limit=${count}`);
      saveActivities(userId, list.map(fromGarmin));
      imported += list.length;
    } catch (err) {
      errors.push({ source: 'garmin', message: message(err) });
    }
    // Sleep, resting heart rate, HRV and Body Battery.
    try {
      await syncGarminWellness(userId);
    } catch (err) {
      errors.push({ source: 'garmin', message: message(err) });
    }
  }
  if (getIntegration(userId, 'strava')) {
    try {
      const list = await stravaGet<StravaRaw[]>(userId, `/athlete/activities?per_page=${Math.min(count, 100)}`);
      saveActivities(userId, list.map(fromStrava));
      imported += list.length;
    } catch (err) {
      errors.push({ source: 'strava', message: message(err) });
    }
  }
  if (getIntegration(userId, 'suunto')) {
    // One request: new workouts also arrive by webhook, and Suunto asks partners not to poll.
    try {
      const first = !getIntegration<{ synced?: boolean }>(userId, 'suunto')?.synced;
      const since = Date.now() - (first ? 120 : 14) * 86400000;
      const list = await suuntoGet<{ payload?: SuuntoRaw[] }>(userId, `/v3/workouts?since=${since}&limit=${Math.min(count, 100)}&filter-by-modification-time=false`);
      const rows = (list?.payload ?? []).filter((w) => w.workoutKey && w.startTime).map(fromSuunto);
      saveActivities(userId, rows);
      imported += rows.length;
      await syncSuuntoWellness(userId, first);
      markSuuntoSynced(userId);
    } catch (err) {
      errors.push({ source: 'suunto', message: message(err) });
    }
  }
  if (getIntegration(userId, 'whoop')) {
    try {
      // First WHOOP import: about four months, for trends and fitness; later the last two weeks.
      const first = !get("SELECT 1 FROM activities WHERE user_id = ? AND source = 'whoop' LIMIT 1", userId);
      const since = new Date(Date.now() - (first ? 120 : 14) * 86400000);
      const list = await whoopCollection<WhoopWorkoutRaw>(userId, '/v2/activity/workout', since, first ? 12 : 4);
      saveActivities(userId, list.map(fromWhoop));
      imported += list.length;
    } catch (err) {
      errors.push({ source: 'whoop', message: message(err) });
    }
    // Sleep, recovery, HRV and strain (after Garmin's, which wins where both have a number).
    try {
      await syncWhoopWellness(userId);
    } catch (err) {
      errors.push({ source: 'whoop', message: message(err) });
    }
  }
  if (getIntegration(userId, 'oura')) {
    try {
      // First Oura import: about four months, for trends and fitness; later the last three weeks.
      const first = !get("SELECT 1 FROM activities WHERE user_id = ? AND source = 'oura' LIMIT 1", userId);
      const today = todayLocal();
      const list = await ouraList<OuraWorkoutRaw>(userId, 'workout', addDays(today, first ? -120 : -21), today);
      saveActivities(userId, list.map(fromOura));
      imported += list.length;
    } catch (err) {
      errors.push({ source: 'oura', message: message(err) });
    }
    // Sleep, HRV, readiness and temperature (after Garmin's and WHOOP's, which win where both have a number).
    try {
      await syncOuraWellness(userId);
    } catch (err) {
      errors.push({ source: 'oura', message: message(err) });
    }
  }
  if (imported > 0 || !get<{ l: string | null }>('SELECT level_assessment AS l FROM users WHERE id = ?', userId)?.l) refreshLevel(userId);
  return { imported, errors };
}

// ---------- Read (merging the same workout recorded by both services) ----------

function isSameWorkout(a: ActivityRow, b: ActivityRow): boolean {
  const minutesApart = Math.abs(Date.parse(a.start_local) - Date.parse(b.start_local)) / 60000;
  if (minutesApart > 3) return false;
  if (a.distance_m && b.distance_m) return Math.abs(a.distance_m - b.distance_m) / Math.max(a.distance_m, b.distance_m) < 0.05;
  return true;
}

export function mergeRows(rows: ActivityRow[]): Activity[] {
  // Garmin first so the device's numbers win, then Suunto; gaps are filled from Strava, then WHOOP, then Oura.
  const sorted = [...rows].sort((a, b) => SOURCE_RANK[a.source] - SOURCE_RANK[b.source]);
  const merged: { row: ActivityRow; sources: Source[] }[] = [];
  for (const row of sorted) {
    const twin = merged.find((m) => !m.sources.includes(row.source) && isSameWorkout(m.row, row));
    if (twin) {
      twin.sources.push(row.source);
      for (const key of Object.keys(row) as (keyof ActivityRow)[]) {
        if (twin.row[key] == null) Object.assign(twin.row, { [key]: row[key] });
      }
    } else {
      merged.push({ row: { ...row }, sources: [row.source] });
    }
  }
  return merged
    .map(({ row: r, sources }) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      isRun: isRunType(r.type),
      start: r.start_local,
      date: r.date,
      sources,
      distanceM: r.distance_m ?? undefined,
      durationS: r.duration_s ?? undefined,
      paceSPerKm: r.distance_m && r.duration_s && r.distance_m > 200 ? r.duration_s / (r.distance_m / 1000) : undefined,
      avgHr: r.avg_hr ?? undefined,
      maxHr: r.max_hr ?? undefined,
      elevationM: r.elevation_m ?? undefined,
      calories: r.calories ?? undefined,
    }))
    .sort((a, b) => b.start.localeCompare(a.start));
}

export function listActivities(userId: string, opts: { from?: string; to?: string; limit?: number } = {}): Activity[] {
  const rows = all<ActivityRow>(
    `SELECT id, source, name, type, start_local, date, distance_m, duration_s, avg_hr, max_hr, elevation_m, calories
     FROM activities WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY start_local DESC`,
    userId,
    opts.from ?? '0000-01-01',
    opts.to ?? '9999-12-31',
  );
  const merged = mergeRows(rows);
  return opts.limit ? merged.slice(0, opts.limit) : merged;
}
