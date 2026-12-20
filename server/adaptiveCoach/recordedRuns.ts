import { all } from '../db.ts';
import { listActivities } from '../activities.ts';
import { addDays, todayLocal } from '../analytics/dates.ts';
import type { Profile, Run, Timed } from './engine.ts';
import { joinRecordedRuns, type SavedRunSummary } from './recordedRunSummary.ts';

/** Read first-party aggregates, never the owner's route, device or fitness import. */
export function addConsentedRecordedRuns<T extends Run>(
  owner:string, manual:Timed<T>[], profile:Timed<Profile>, asOf:string,
):Timed<T|Run>[] {
  if(profile.useGpsRecordings!==true||profile.knownAt>asOf)return manual;
  const now=Date.parse(asOf);
  const localDay=todayLocal(new Date(now));
  const rows=all<SavedRunSummary>(`
    SELECT id, day, started_at AS startedAt, observed_through AS observedThrough,
           saved_at AS savedAt, seconds, distance_m AS distanceM
    FROM activity_recording_load
    WHERE owner_id=? AND day BETWEEN ? AND ? AND saved_at<=?
    ORDER BY saved_at ASC, id ASC`,owner,addDays(localDay,-365),localDay,now);
  return joinRecordedRuns(manual,rows,asOf);
}


/** Add only owner-scoped Garmin/Strava run records that RUNN already stored.
 * This function never calls a provider. Unknown ids, non-runs, demo rows, and
 * runs already represented by a private coach or GPS entry are skipped. */
export function addConsentedImportedRuns(
  owner:string, current:Timed<Run>[], profile:Timed<Profile>, asOf:string,
):Timed<Run>[] {
  if(profile.knownAt>asOf||profile.importedHistoryConsent!==true)return current;
  const date=todayLocal(new Date(asOf));
  const activities=listActivities(owner,{from:addDays(date,-364),to:date});
  const imported:Timed<Run>[]=[];
  for(const activity of activities){
    const durationS=activity.durationS;
    if(!activity.isRun||typeof durationS!=='number'||!Number.isFinite(durationS)||durationS<=0)continue;
    const match=/^(garmin|strava)-([1-9]\d*)$/.exec(activity.id);
    if(!match||!activity.sources.includes(match[1] as 'garmin'|'strava'))continue;
    const seconds=Math.round(durationS);
    const distanceM=typeof activity.distanceM==='number'&&Number.isFinite(activity.distanceM)&&activity.distanceM>0?activity.distanceM:undefined;
    const duplicate=current.some(r=>{
      if(r.date!==activity.date||typeof r.seconds!=='number'||!Number.isFinite(r.seconds))return false;
      const close=(a:number,b:number,fraction:number,floor:number)=>Math.abs(a-b)<=Math.max(floor,Math.max(a,b)*fraction);
      if(distanceM==null||r.distanceM==null)return close(r.seconds,seconds,.01,5);
      return close(r.seconds,seconds,.03,15)&&close(r.distanceM,distanceM,.03,40);
    });
    if(duplicate)continue;
    // Provider rows have local wall time but no offset in this model; date-level
    // knowledge is sufficient for the plan and avoids misreading local time as UTC.
    const happenedAt=activity.date+'T00:00:00.000Z';
    imported.push({id:'runn-import:'+activity.id,date:activity.date,seconds,
      ...(distanceM==null?{}:{distanceM}),
      ...(activity.avgHr!=null&&activity.avgHr>=40&&activity.avgHr<=240?{avgHr:activity.avgHr}:{}),
      sources:[...activity.sources],happenedAt,knownAt:asOf});
  }
  return [...current,...imported];
}
