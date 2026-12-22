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

const NON_RUN_RE = /cycl|bik|ride|ski|swim|skating|elliptical/i;
const RUN_RE = /(?:^|\W)(?:run|running|jog|jogging|trail|treadmill|track)(?:$|\W)/i;
export const isRunType = (type: string) => !NON_RUN_RE.test(type) && RUN_RE.test(type);

const prettyType = (raw: string) =>
  raw
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());
const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? n : null;
const pos = (n?: number | null) => typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
function validLocalStart(value:unknown):string|null {
  if(typeof value!=='string')return null;
  const bits=/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/.exec(value);
  if(!bits)return null;
  const local=bits[1]+'T'+bits[2]+':'+(bits[3]??'00');
  const ms=Date.parse(local+'Z');
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,19)===local?local:null;
}
const providerActivityId=(id:unknown):id is number=>typeof id==='number'&&Number.isSafeInteger(id)&&id>0;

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
  const start = validLocalStart(a.startTimeLocal) ?? '';
  return {
    id: `garmin-${a.activityId}`,
    source: 'garmin',
    name: typeof a.activityName==='string' && a.activityName ? a.activityName : 'Activity',
    type: prettyType(typeof a.activityType?.typeKey==='string' ? a.activityType.typeKey : 'activity'),
    start_local: start,
    date: start.slice(0, 10),
    distance_m: pos(a.distance),
    duration_s: pos(a.movingDuration) ?? pos(a.duration),
    avg_hr: pos(a.averageHR),
    max_hr: pos(a.maxHR),
    elevation_m: finite(a.elevationGain),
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
  const start = validLocalStart(a.start_date_local) ?? '';
  return {
    id: `strava-${a.id}`,
    source: 'strava',
    name: typeof a.name==='string' && a.name ? a.name : 'Activity',
    type: prettyType(typeof a.sport_type==='string' ? a.sport_type : typeof a.type==='string' ? a.type : 'activity'),
    start_local: start,
    date: start.slice(0, 10),
    distance_m: pos(a.distance),
    duration_s: pos(a.moving_time),
    avg_hr: pos(a.average_heartrate),
    max_hr: pos(a.max_heartrate),
    elevation_m: finite(a.total_elevation_gain),
    calories: pos(a.calories),
  };
}

export function parseActivityImport(source:'garmin'|'strava',payload:unknown) {
  if(!Array.isArray(payload))throw new Error(source==='garmin'?'Invalid Garmin activity list.':'Invalid Strava activity list.');
  const rows:ActivityRow[]=[];
  const seen=new Set<number>();
  for(const entry of payload){
    if(!entry||typeof entry!=='object'||Array.isArray(entry))continue;
    const raw=entry as Record<string,unknown>;
    const id=source==='garmin'?raw.activityId:raw.id;
    const local=source==='garmin'?raw.startTimeLocal:raw.start_date_local;
    if(!providerActivityId(id)||!validLocalStart(local)||seen.has(id))continue;
    seen.add(id);
    rows.push(source==='garmin'?fromGarmin(entry as GarminRaw):fromStrava(entry as StravaRaw));
  }
  return {rows,received:payload.length,discarded:payload.length-rows.length};
}
export function activitySourceLimit(userId:string,source:'garmin'|'strava',requested?:number):number {
  if(typeof requested==='number'&&Number.isFinite(requested)&&requested>=1)return Math.min(100,Math.trunc(requested));
  return get('SELECT 1 FROM activities WHERE user_id = ? AND source = ? LIMIT 1',userId,source)?40:100;
}

/** How far back a runner's Garmin and Strava history is imported, once per connection. */
const HISTORY_DAYS = 365;
const HISTORY_PAGE = 100;
/** Pages one sync may fetch, with a pause between them so the service doesn't limit us. The next sync carries on. */
const HISTORY_PAGES_PER_SYNC = 5;
const HISTORY_PAUSE_MS = 1000;

run(`CREATE TABLE IF NOT EXISTS history_imports (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  connected_at TEXT NOT NULL,
  pages INTEGER NOT NULL,
  done INTEGER NOT NULL,
  PRIMARY KEY (user_id, source)
)`);

/**
 * Pages back through the activity list until a year is saved. fetchPage(0) is the newest page.
 * Remembers where it stopped; a page that fails is asked for again at the next sync.
 */
export async function importHistory(
  userId: string,
  source: 'garmin' | 'strava',
  connectedAt: string,
  fetchPage: (page: number) => Promise<unknown>,
  opts: { today?: string; pauseMs?: number } = {},
): Promise<number> {
  const saved = get<{ connected_at: string; pages: number; done: number }>('SELECT connected_at, pages, done FROM history_imports WHERE user_id = ? AND source = ?', userId, source);
  const state = saved?.connected_at === connectedAt ? saved : { pages: 0, done: 0 };
  if (state.done) return 0;
  const oldest = addDays(opts.today ?? todayLocal(), -HISTORY_DAYS);
  let stored = 0;
  for (let i = 0; i < HISTORY_PAGES_PER_SYNC; i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, opts.pauseMs ?? HISTORY_PAUSE_MS));
    // New activities push the list along, so a later sync starts one page back.
    const page = i === 0 ? Math.max(0, state.pages - 1) : state.pages;
    const parsed = parseActivityImport(source, await fetchPage(page));
    stored += saveActivities(userId, parsed.rows.filter((r) => r.date >= oldest)).stored;
    state.pages = page + 1;
    state.done = Number(parsed.received < HISTORY_PAGE || parsed.rows.some((r) => r.date !== '' && r.date < oldest));
    run(
      `INSERT INTO history_imports (user_id, source, connected_at, pages, done) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, source) DO UPDATE SET connected_at = excluded.connected_at, pages = excluded.pages, done = excluded.done`,
      userId,
      source,
      connectedAt,
      state.pages,
      state.done,
    );
    if (state.done) break;
  }
  return stored;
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
  return tx(() => {
    let stored=0,discarded=0,conflicts=0;
    for (const r of rows) {
      // Invalid input is not an activity and should not mark the source successfully imported.
      if(!r.id.startsWith(r.source+'-')||validLocalStart(r.start_local)!==r.start_local||r.date!==r.start_local.slice(0,10)){
        discarded++;continue;
      }
      const result=run(
        `INSERT INTO activities (id, user_id, source, name, type, start_local, date, distance_m, duration_s, avg_hr, max_hr, elevation_m, calories)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, start_local = excluded.start_local,
           date = excluded.date, distance_m = excluded.distance_m, duration_s = excluded.duration_s,
           avg_hr = excluded.avg_hr, max_hr = excluded.max_hr, elevation_m = excluded.elevation_m, calories = excluded.calories
         WHERE activities.user_id = excluded.user_id AND activities.source = excluded.source`,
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
      if(result.changes)stored++;
      else conflicts++;
    }
    if(stored)run(`UPDATE users SET last_sync_at = ? WHERE id = ?`, new Date().toISOString(), userId);
    return {stored,discarded,conflicts};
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
  const requested=count;
  count ??= get<{ last_sync_at: string | null }>('SELECT last_sync_at FROM users WHERE id = ?', userId)?.last_sync_at ? 40 : 100;
  const errors: { source: Source; message: string }[] = [];
  let imported = 0;
  const activityImports:{source:'garmin'|'strava';received:number;stored:number;discarded:number;conflicts:number}[]=[];
  const saveResult=(source:'garmin'|'strava',payload:unknown)=>{
    const parsed=parseActivityImport(source,payload);
    const saved=saveActivities(userId,parsed.rows);
    imported+=saved.stored;
    activityImports.push({source,received:parsed.received,...saved,discarded:parsed.discarded+saved.discarded});
  };
  const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
  // Older runs are extra: when they fail, the new ones are in and the next sync tries again.
  const history = async (source: 'garmin' | 'strava', fetchPage: (page: number) => Promise<unknown>) => {
    try {
      imported += await importHistory(userId, source, getIntegration(userId, source)!.connectedAt, fetchPage);
    } catch (err) {
      console.error(`[sync] ${source} history`, userId, message(err));
    }
  };

  if (getIntegration(userId, 'garmin')) {
    try {
      const list = await userGarminGet<unknown>(userId, `/activitylist-service/activities/search/activities?start=0&limit=${activitySourceLimit(userId,'garmin',requested)}`);
      saveResult('garmin',list);
      if (requested === undefined) await history('garmin', (page) => userGarminGet<unknown>(userId, `/activitylist-service/activities/search/activities?start=${page * HISTORY_PAGE}&limit=${HISTORY_PAGE}`));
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
      const list = await stravaGet<unknown>(userId, `/athlete/activities?per_page=${activitySourceLimit(userId,'strava',requested)}`);
      saveResult('strava',list);
      if (requested === undefined) await history('strava', (page) => stravaGet<unknown>(userId, `/athlete/activities?per_page=${HISTORY_PAGE}&page=${page + 1}`));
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
      imported += saveActivities(userId, rows).stored;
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
      imported += saveActivities(userId, list.map(fromWhoop)).stored;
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
      imported += saveActivities(userId, list.map(fromOura)).stored;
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
  return { imported, errors, activityImports };
}

// ---------- Read (merging the same workout recorded by both services) ----------

function activityFamily(type:string):string|null {
  if(isRunType(type))return 'run';
  const compact=type.toLowerCase().replace(/[^a-z0-9]/g,'');
  if(!compact||['activity','workout','unknown','other'].includes(compact))return null;
  if(/cycl|bik|ride/.test(compact))return 'ride';
  if(/walk/.test(compact))return 'walk';
  if(/hike|hiking/.test(compact))return 'hike';
  if(/swim/.test(compact))return 'swim';
  return compact;
}
function isSameWorkout(a: ActivityRow, b: ActivityRow): boolean {
  if(a.source===b.source||a.date!==b.date)return false;
  const af=activityFamily(a.type),bf=activityFamily(b.type);
  if(!af||!bf||af!==bf)return false;
  const at=validLocalStart(a.start_local),bt=validLocalStart(b.start_local);
  if(!at||!bt||at.slice(0,10)!==a.date||bt.slice(0,10)!==b.date)return false;
  // Compare provider local wall times directly, independent of server timezone/DST.
  const sec=Math.abs(Date.parse(at+'Z')-Date.parse(bt+'Z'))/1000;
  if(sec>180)return false;
  const ad=pos(a.distance_m),bd=pos(b.distance_m),as=pos(a.duration_s),bs=pos(b.duration_s);
  if(ad!=null&&bd!=null) {
    if(Math.abs(ad-bd)/Math.max(ad,bd)>=.05)return false;
    return as==null||bs==null||Math.abs(as-bs)<=Math.max(90,Math.max(as,bs)*.25);
  }
  // With no comparable distance, require close starts and agreeing recorded durations.
  return as!=null&&bs!=null&&sec<=90&&Math.abs(as-bs)<=Math.max(60,Math.max(as,bs)*.10);
}

export function mergeRows(rows: ActivityRow[]): Activity[] {
  // Garmin first so device metrics win. Use raw anchors and one-to-one evidence;
  // uncertainty must not hide a second actual workout or borrow its heart-rate data.
  const sorted=[...rows].sort((a,b)=>SOURCE_RANK[a.source]-SOURCE_RANK[b.source]||a.start_local.localeCompare(b.start_local)||a.id.localeCompare(b.id));
  const merged:{anchor:ActivityRow;row:ActivityRow;sources:Source[]}[]=[];
  const byDay=new Map<string,typeof merged>();
  const byProviderDay=new Map<string,ActivityRow[]>();
  for(const row of sorted){
    const key=row.source+':'+row.date;
    const bucket=byProviderDay.get(key)??[];
    bucket.push(row);byProviderDay.set(key,bucket);
  }
  const metrics=['distance_m','duration_s','avg_hr','max_hr','elevation_m','calories'] as const;
  for(const row of sorted) {
    const day=byDay.get(row.date)??[];
    const possible=day.filter(m=>!m.sources.includes(row.source)&&isSameWorkout(m.anchor,row));
    const twin=possible.length===1 ? possible[0] : undefined;
    const competing=twin?(byProviderDay.get(row.source+':'+row.date)??[]).some(candidate=>candidate!==row&&isSameWorkout(twin.anchor,candidate)):false;
    if(twin&&!competing) {
      twin.sources.push(row.source);
      for(const metric of metrics)if(twin.row[metric]==null)twin.row[metric]=row[metric];
    }else{
      const group={anchor:row,row:{...row},sources:[row.source]};
      day.push(group);byDay.set(row.date,day);
      merged.push(group);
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
