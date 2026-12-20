import { isOwnerRunSource } from './recordedRunSummary.ts';
import { addDays, isDate } from '../analytics/dates.ts';
import { known, type Run, type Timed } from './engine.ts';
import { assessSteadyRun, type SteadyRunFlag, type SteadyRunInput } from './steadyRun.ts';

import type { OwnerRunContext } from './runContext.ts';

type OwnerRun=Timed<Run & {steadyMeasurement?:SteadyRunInput;context?:OwnerRunContext}>;
const valid=(value:unknown,min:number,max:number):value is number=>
  typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
const latestBy=<T>(rows:T[],key:(r:T)=>string)=>[...new Map(rows.map(r=>[key(r),r])).values()];

export function selectOwnerRuns(date:string,asOf:string,records:OwnerRun[]){
  const closed=addDays(date,-1);
  // Selection and the quality display share one scope; never surface unsupported sources or future knowledge.
  const eligible=records.filter(r=>known(r,asOf)&&isDate(r.date)&&addDays(r.date,0)===r.date&&r.date<=closed&&
    isOwnerRunSource(r.sources))
    .sort((a,b)=>a.knownAt.localeCompare(b.knownAt)||a.id.localeCompare(b.id));
  const keyed=latestBy(eligible,r=>r.id);
  const timed=keyed.filter(r=>valid(r.seconds,1,64800));
  // Mirror the existing owner-run replay identity. Matches are excluded from analytics, never deleted.
  const matched=latestBy(timed,r=>[r.date,r.seconds,r.distanceM??''].join(':'));
  const runs=matched.map(r=>({...r,seconds:r.seconds!,distanceM:valid(r.distanceM,1,200000)?r.distanceM:undefined}))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.knownAt.localeCompare(b.knownAt));
  return {runs,eligibleCount:eligible.length,selection:{
    repeatedId:eligible.length-keyed.length,matchingSummary:timed.length-matched.length,invalidDuration:keyed.length-timed.length,
  }};
}
type Selection=ReturnType<typeof selectOwnerRuns>['selection'];

export function summarizeRunQuality(date:string,runs:ReturnType<typeof selectOwnerRuns>['runs'],selection:Selection){
  const recent=runs.filter(r=>r.date>=addDays(date,-90));
  const withSplits=recent.filter(r=>r.steadyMeasurement!=null);
  const attempts=withSplits.filter(r=>r.hard!==true&&r.perceivedActual!=='hard'&&(r.rpe??0)<6&&(!r.intervals||r.intervals.length===0))
    .map(r=>({r,result:assessSteadyRun(r.steadyMeasurement!)}));
  const usable=attempts.filter(x=>x.result.status==='available').length;
  const flags=new Map<SteadyRunFlag,number>();
  for(const {result} of attempts) for(const flag of result.flags)flags.set(flag,(flags.get(flag)??0)+1);
  return {attempts,quality:{
    throughDate:addDays(date,-1),sampleDays:90,retained:runs.length,...selection,
    recentRuns:recent.length,
    withDistance:recent.filter(r=>r.distanceM!=null).length,
    withUsableAverageHr:recent.filter(r=>valid(r.avgHr,40,240)).length,
    withSplits:withSplits.length,usableSplits:usable,ineligibleIntent:withSplits.length-attempts.length,
    flags:[...flags].sort(([a],[b])=>a.localeCompare(b)).map(([key,count])=>({key,count})),
    cadenceLock:{possible:attempts.filter(x=>x.result.cadenceLock==='possible').length,
      checkedNoMatch:attempts.filter(x=>x.result.cadenceLock==='not_detected').length,
      unknown:attempts.filter(x=>x.result.cadenceLock==='unknown').length},
    // No owner GPS trajectory is accepted by this endpoint; do not report a passed GPS check.
    gps:'not-assessed' as const,
  }};
}
