import { acceptPosition, summarizeTrack, type GpsPoint } from '../../src/lib/activityRecorder.ts';
import { todayLocal } from '../analytics/dates.ts';
import type { Run, Timed } from './engine.ts';

export const gpsRunSource = 'owner-runn-gps';
export function isOwnerRunSource(sources?: string[]) {
  return sources == null || sources.length === 1 && (sources[0] === 'owner-manual' || sources[0] === gpsRunSource);
}
export type RunSummary = {
  day: string;
  startedAt: number;
  observedThrough: number;
  seconds: number;
  distanceM: number;
};

/** Server-derived aggregate only. A poorly covered GPS session stays available
 * in personal recordings but is not evidence for the coach's load. */
export function recordedRunSummary({
  sport, startedAt, activeMs, points, startedOffsetMinutes,
}: {
  sport:string; startedAt:number; activeMs:number; points:readonly GpsPoint[]; startedOffsetMinutes?:number;
}):RunSummary|null {
  if(sport!=='run'||activeMs<60_000||activeMs>64_800_000||!points.length)return null;
  let observedMs=0;
  let pendingBreak=false;
  const accepted:GpsPoint[]=[];
  for(const raw of points) {
    if(raw.breakBefore)pendingBreak=true;
    const point=acceptPosition(accepted,pendingBreak?{...raw,breakBefore:true}:raw,'run');
    if(!point)continue;
    const prior=accepted.at(-1);
    if(prior&&!point.breakBefore)observedMs+=point.t-prior.t;
    pendingBreak=false;
    accepted.push(point);
  }
  if(accepted.length<3||observedMs<activeMs*.65||observedMs>activeMs+5000)return null;
  const {distanceM,paceSecondsPerKm}=summarizeTrack(accepted,activeMs);
  if(distanceM<200||distanceM>200000||paceSecondsPerKm==null||paceSecondsPerKm<83||paceSecondsPerKm>1800)return null;
  const day=startedOffsetMinutes===undefined?todayLocal(new Date(startedAt)):
    new Date(startedAt+startedOffsetMinutes*60000).toISOString().slice(0,10);
  return {day,startedAt,observedThrough:Math.max(points.at(-1)!.t,startedAt+activeMs),
    seconds:Math.round(activeMs/1000),distanceM:Math.round(distanceM)};
}

export type SavedRunSummary = RunSummary & { id:string; savedAt:number };
function close(a:number,b:number,fraction:number,floor:number) {
  return Math.abs(a-b)<=Math.max(floor,Math.max(a,b)*fraction);
}

/** Match likely same-run summaries without deleting either source or merging
 * sequential GPS runs. If a rounded manual log matches, keep the manual entry
 * (including HR/intent). Never use a receipt after the decision time. */
export function joinRecordedRuns<T extends Run>(manual:Timed<T>[],gps:SavedRunSummary[],cutoff:string):Timed<T|Run>[] {
  const cutoffMs=Date.parse(cutoff);
  if(!Number.isFinite(cutoffMs))return manual;
  const selected:SavedRunSummary[]=[];
  for(const row of [...gps].sort((a,b)=>a.savedAt-b.savedAt||a.id.localeCompare(b.id))) {
    if(row.savedAt>cutoffMs||row.observedThrough>row.savedAt)continue;
    if(manual.some(m=>m.date===row.day&&m.seconds!=null&&(
      m.distanceM!=null
        ? close(m.seconds,row.seconds,.03,15)&&close(m.distanceM,row.distanceM,.03,40)
        : close(m.seconds,row.seconds,.01,5)
    )))continue;
    if(selected.some(other=>other.id===row.id||(
      Math.min(other.observedThrough,row.observedThrough)-Math.max(other.startedAt,row.startedAt)
        >= Math.min(other.seconds,row.seconds)*750 &&
      close(other.seconds,row.seconds,.03,15)&&close(other.distanceM,row.distanceM,.03,40)
    )))continue;
    selected.push(row);
  }
  return [...manual,...selected.map(row=>({id:'runn-gps:'+row.id,date:row.day,seconds:row.seconds,distanceM:row.distanceM,
    sources:[gpsRunSource],happenedAt:new Date(row.observedThrough).toISOString(),knownAt:new Date(row.savedAt).toISOString()}))];
}
