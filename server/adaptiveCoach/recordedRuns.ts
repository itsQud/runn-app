import { all } from '../db.ts';
import { isRunType } from '../activities.ts';
import { activityLocalDay, addDays } from '../analytics/dates.ts';
import type { Profile, Run, Timed } from './engine.ts';
import { joinRecordedRuns, type SavedRunSummary } from './recordedRunSummary.ts';
import { isTestRunName, type RollingRun } from './rollingHistory.ts';

/** Read first-party aggregates, never the owner's route, device or fitness import. */
export function addConsentedRecordedRuns<T extends Run>(
  owner:string, manual:Timed<T>[], profile:Timed<Profile>, asOf:string,
):Timed<T|Run>[] {
  if(profile.useGpsRecordings!==true||profile.knownAt>asOf)return manual;
  const now=Date.parse(asOf);
  if(!Number.isFinite(now))return manual;
  const localDay=activityLocalDay(new Date(now),profile.timeZone);
  const rows=all<SavedRunSummary>(`
    SELECT id, day, started_at AS startedAt, observed_through AS observedThrough,
           saved_at AS savedAt, seconds, distance_m AS distanceM
    FROM activity_recording_load
    WHERE owner_id=? AND day BETWEEN ? AND ? AND saved_at<=?
    ORDER BY saved_at ASC, id ASC`,owner,addDays(localDay,-365),localDay,now);
  return joinRecordedRuns(manual,rows,asOf);
}

type CachedRun = {
  source:string; id:string; date:string; startLocal:string; name:string; type:string;
  seconds:number|null; distanceM:number|null; avgHr:number|null; maxHr:number|null;
};
type CachedObservation = Timed<Run> & Pick<RollingRun,'activityMaxHr'|'timing'|'startedLocal'>;
const close=(a:number,b:number,fraction:number,floor:number)=>Math.abs(a-b)<=Math.max(floor,Math.max(a,b)*fraction);
const pos=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>0;
const hr=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=40&&n<=240;
const otherDistanceOk=(a:number|undefined,b:number|undefined)=>a==null||b==null||close(a,b,.03,40);

/** Normalize a present-time local snapshot only. Keep distinct starts even
 * with identical duration and distance. */
export function normalizeCachedRuns(
  current:readonly Timed<Run>[], rows:readonly CachedRun[], localDay:string, snapshot:string,
):CachedObservation[] {
  const cutoff=Date.parse(snapshot);
  if(!Number.isFinite(cutoff))return [];
  const imported:CachedObservation[]=[];
  const normalizedCache:{id:string;date:string;start:number;seconds:number;distanceM:number|undefined}[]=[];
  const consumedOwnerRuns=new Set<string>();
  for(const row of rows){
    if(row.source!=='garmin'||!/^garmin-[1-9]\d*$/u.test(row.id)||!isRunType(row.type)
      ||isTestRunName(row.name)||!pos(row.seconds)||row.seconds<30||row.seconds>86400)continue;
    if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/u.test(row.startLocal)
      ||row.startLocal.slice(0,10)!==row.date||row.date>localDay)continue;
    const day=Date.parse(row.date);
    if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==row.date)continue;
    const start=Date.parse(row.startLocal+'Z');
    const seconds=Math.round(row.seconds);
    const distanceM=pos(row.distanceM)&&row.distanceM<=200000?row.distanceM:undefined;
    const id='runn-import:'+row.id;
    if(normalizedCache.some(r=>r.id===id||r.date===row.date
      &&Math.abs(r.start-start)<=Math.min(90_000,Math.min(r.seconds,seconds)*500)
      &&close(r.seconds,seconds,.03,15)&&otherDistanceOk(r.distanceM,distanceM)))continue;
    normalizedCache.push({id,date:row.date,start,seconds,distanceM});

    // Without a clock on manual logs, treat a near match as a likely companion,
    // but match each owner row at most once to preserve two equal same-day runs.
    // No sensor metrics leak into the manual row.
    const likelyCompanion=current.find(r=>{
      if(consumedOwnerRuns.has(r.id)||r.date!==row.date||!pos(r.seconds))return false;
      const haveBoth=pos(r.distanceM)&&distanceM!=null;
      return close(r.seconds,seconds,haveBoth ? .03 : .01,haveBoth ? 15 : 5)&&otherDistanceOk(r.distanceM,distanceM);
    });
    if(likelyCompanion){consumedOwnerRuns.add(likelyCompanion.id);continue;}

    const avgHr=hr(row.avgHr)?row.avgHr:undefined;
    const activityMaxHr=hr(row.maxHr)&&(avgHr==null||row.maxHr>=avgHr)?row.maxHr:undefined;
    // A positive completed-activity cache row is observed now. The local day
    // proxy is structural; timezone and finish clock are absent
    // from this mutable cache, so it must never be sold as historical known-at.
    const localDateProxy=Math.min(day+86_400_000-1,cutoff);
    imported.push({id,date:row.date,seconds,...(distanceM==null?{}:{distanceM}),
      ...(avgHr==null?{}:{avgHr}),...(activityMaxHr==null?{}:{activityMaxHr}),sources:['garmin'],
      timing:'local-date-only',startedLocal:row.startLocal,
      happenedAt:new Date(localDateProxy).toISOString(),knownAt:snapshot});
  }
  return imported;
}

/** Owner-local use of data already stored in RUNN; never queries Garmin, reads
 * Strava, merges provider fields, or claims a covered date range. Only a
 * present-time view can use a mutable cache without per-record receipt times. */
export function addConsentedImportedRuns(
  owner:string, current:Timed<Run>[], profile:Timed<Profile>, asOf:string, nowMs=Date.now(),
):Timed<Run>[] {
  const cutoff=Date.parse(asOf),authorization=Date.parse(profile.knownAt);
  if(profile.importedHistoryConsent!==true||!Number.isFinite(cutoff)||!Number.isFinite(authorization)
    ||authorization>cutoff||!Number.isFinite(nowMs)||cutoff>nowMs||nowMs-cutoff>60_000)return current;
  const date=activityLocalDay(new Date(cutoff),profile.timeZone);
  const rows=all<CachedRun>(`
    SELECT source,id,date,start_local AS startLocal,name,type,duration_s AS seconds,
           distance_m AS distanceM,avg_hr AS avgHr,max_hr AS maxHr
    FROM activities
    WHERE user_id=? AND source='garmin' AND date BETWEEN ? AND ?
    ORDER BY start_local ASC,id ASC`,owner,addDays(date,-364),date);
  return [...current,...normalizeCachedRuns(current,rows,date,asOf)];
}
