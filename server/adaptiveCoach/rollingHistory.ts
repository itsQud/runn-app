import { addDays } from '../analytics/dates.ts';

const windows = [7, 14, 28, 42] as const;
export type HistoryCoverage = Readonly<{from:string;through:string}>;
export type RollingRun = Readonly<{
  id:string; date:string; happenedAt:string; knownAt:string;
  seconds?:number; distanceM?:number; avgHr?:number; activityMaxHr?:number; startedLocal?:string;
  timing?:'local-date-only'; name?:string;
}>;
const validDay = (d:string) => /^\d{4}-\d{2}-\d{2}$/u.test(d) && Number.isFinite(Date.parse(d))
  && new Date(d).toISOString().slice(0,10) === d;
const pos = (v:unknown):v is number => typeof v==='number' && Number.isFinite(v) && v>0;
const hr = (v:unknown):v is number => typeof v==='number' && Number.isFinite(v) && v>=40 && v<=240;
const validWall = (v:string|undefined, date:string):v is string =>
  typeof v === 'string' && v.slice(0,10) === date
  && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/u.test(v);

/** A word, not a substring: e.g. 'protest' stays valid. */
export function isTestRunName(name:string|undefined) {
  return typeof name==='string' && /(?:^|[^\p{L}\p{N}])(?:runn|test|tests|testas|testinis|testinė|testavimas|bandomasis|bandomoji)(?=$|[^\p{L}\p{N}])/iu.test(name);
}

/** Inclusive range union. Callers must certify coverage; no runs alone is NOT
 * a verified rest day. Do not pass merely the first/last rows of a backfill. */
export function coveredHistoryDays(from:string,through:string,coverage:readonly HistoryCoverage[] = []) {
  if(!validDay(from)||!validDay(through)||from>through)return 0;
  const intervals = coverage.filter(r=>validDay(r.from)&&validDay(r.through)&&r.from<=r.through&&r.from<=through&&r.through>=from)
    .map(r=>[Date.parse(r.from<from?from:r.from),Date.parse(r.through>through?through:r.through)] as const)
    .sort((a,b)=>a[0]-b[0]);
  const day=86400000;
  let max=Number.NEGATIVE_INFINITY,count=0;
  for(const [a,b] of intervals){
    if(b<=max)continue;
    count+=(b-Math.max(a,max+day))/day+1;
    max=b;
  }
  return count;
}

function chronology<T extends RollingRun>(runs:readonly T[],date:string,asOf:string):T[] {
  const cutoff=Date.parse(asOf);
  if(!validDay(date)||!Number.isFinite(cutoff))return [];
  const byId=new Map<string,T>();
  for (const r of runs) {
    if(!r.id||!validDay(r.date)||r.date>date||isTestRunName(r.name))continue;
    const h=Date.parse(r.happenedAt),k=Date.parse(r.knownAt);
    if(!Number.isFinite(h)||!Number.isFinite(k)||h>k||k>cutoff)continue;
    const p=byId.get(r.id);
    if(!p||k>Date.parse(p.knownAt))byId.set(r.id,r);
  }
  return [...byId.values()].filter(r=>pos(r.seconds)||pos(r.distanceM));
}

function lastActivity(runs:readonly RollingRun[]) {
  const date=runs.reduce<string|null>((latest,r)=>!latest||r.date>latest?r.date:latest,null);
  if(!date)return null;
  const day=runs.filter(r=>r.date===date);
  let latest:RollingRun|undefined;
  if(day.length===1) latest=day[0];
  else if(day.every(r=>validWall(r.startedLocal,r.date))) {
    const ordered=[...day].sort((a,b)=>b.startedLocal!.localeCompare(a.startedLocal!));
    if(ordered[0].startedLocal!==ordered[1].startedLocal)latest=ordered[0];
  } else if(day.every(r=>r.timing!=='local-date-only')) {
    const ordered=[...day].sort((a,b)=>Date.parse(b.happenedAt)-Date.parse(a.happenedAt));
    if(Date.parse(ordered[0].happenedAt)!==Date.parse(ordered[1].happenedAt))latest=ordered[0];
  }
  const max=latest?.activityMaxHr;
  return {date, activityMaxHr:hr(max)&&(!hr(latest?.avgHr)||max>=latest.avgHr)?Math.round(max):null};
}

/** Windows end yesterday in the caller's local calendar. Partial/missing
 * coverage never turns observed lower bounds into period totals. Latest
 * completed activity is separately available for same-day feedback. */
export function summarizeRollingHistory({asOf,date,runs,coverage = []}:{
  asOf:string;date:string;runs:readonly RollingRun[];coverage?:readonly HistoryCoverage[];
}) {
  const current=chronology(runs,date,asOf);
  return {
    latestActivity:lastActivity(current),
    windows:!validDay(date)||!Number.isFinite(Date.parse(asOf))?[]:windows.map(days=>{
      const from=addDays(date,-days),through=addDays(date,-1);
      const slice=current.filter(r=>r.date>=from&&r.date<=through);
      const coverageDays=coveredHistoryDays(from,through,coverage);
      const complete=coverageDays===days;
      const duration=slice.flatMap(r=>pos(r.seconds)?[r.seconds]:[]);
      const distance=slice.flatMap(r=>pos(r.distanceM)?[r.distanceM]:[]);
      const totals=(a:number[])=>a.length?a.reduce((n,x)=>n+x,0):null;
      const max=(a:number[])=>a.length?Math.max(...a):null;
      const observedSeconds=totals(duration), observedDistanceM=totals(distance);
      return {
        days,from,through,coverageDays,complete,
        observedRuns:slice.length,observedRunDays:new Set(slice.map(r=>r.date)).size,
        durationRecords:duration.length,distanceRecords:distance.length,
        observedSeconds,observedDistanceM,
        seconds:complete&&duration.length===slice.length?observedSeconds??0:null,
        distanceM:complete&&distance.length===slice.length?observedDistanceM??0:null,
        longestObservedRunSeconds:max(duration),longestObservedRunM:max(distance),
      };
    }),
  };
}
