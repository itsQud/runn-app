import { addDays } from '../analytics/dates.ts';
import { easyZoneFromMeasuredMax } from './maxHeartRate.ts';
import { isOwnerRunSource } from './recordedRunSummary.ts';
import { isDemanding } from './sessionRhythm.ts';
import type { Plan, Profile, Run, Session, Timed } from './engine.ts';

const eligibleCachedRun = (profile:Profile,r:Run) => profile.importedHistoryConsent===true
  &&r.sources?.length===1&&r.sources[0]==='garmin'&&/^runn-import:garmin-[1-9]\d*$/.test(r.id);
const between=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const roundDown=(m:number)=>Math.floor(m/100)*100;
const conservativeMedian=(v:number[])=>v.sort((a,b)=>a-b)[Math.floor((v.length-1)/2)];

/** Distance is a usable dose for easy work, not a forecast of the exact GPS result.
 * Derive it from comparable, owner-authorized summaries only. No fixed min/km. */
function comparableDistance(s:Session,date:string,asOf:string,p:Profile,runs:readonly Timed<Run>[]) {
  const bestByDay=new Map<string,{speed:number;delta:number;distance:number}>();
  const seconds=s.minutes*60;
  for(const r of runs) {
    if(r.date<addDays(date,-28)||r.date>=date||!between(Date.parse(r.happenedAt),0,Date.parse(r.knownAt))
      ||!between(Date.parse(r.knownAt),0,Date.parse(asOf))||!(isOwnerRunSource(r.sources)||eligibleCachedRun(p,r))
      ||isDemanding(r)||r.intervals?.length||!between(r.seconds,600,10800)||!between(r.distanceM,1000,60000))continue;
    const delta=Math.abs(r.seconds/seconds-1), speed=r.distanceM/r.seconds;
    if(delta>.4||!between(speed,1000/780,1000/180))continue;
    if(!bestByDay.has(r.date)||delta<bestByDay.get(r.date)!.delta)bestByDay.set(r.date,{speed,delta,distance:r.distanceM});
  }
  const sample=[...bestByDay.values()];
  if(sample.length<2)return;
  const speeds=sample.map(s=>s.speed).sort((a,b)=>a-b);
  if(speeds.at(-1)!/speeds[0]>(sample.length===2?1.12:1.2))return;
  const measured=conservativeMedian(speeds)*seconds;
  return roundDown(Math.min(measured,Math.max(...sample.map(r=>r.distance))));
}

export function prescribeSession(s:Session,context:{
  date:string;asOf:string;profile:Profile;runs:readonly Timed<Run>[];status:Plan['status'];
}):Session{
  if(!['easy','long'].includes(s.kind)||s.qualityMinutes!==0||s.minutes<=0||context.status==='hold')return s;
  const {date,asOf,profile,runs,status}=context;
  const personalRange=profile.easyHr??easyZoneFromMeasuredMax(profile);
  const ceiling=personalRange&&between(personalRange[1],55,220)?personalRange[1]:undefined;
  const supported=s.habitual?.approxDistanceM??s.declaredDistanceM;
  const distance=between(supported,100,60000)?roundDown(supported):
    comparableDistance(s,date,asOf,profile,runs);
  const targetDistanceM=distance&&distance>=1000?distance:undefined;
  // Express the same planned easy dose in distance segments. This partitions
  // the prescribed total; it does not pretend to predict a warm-up pace.
  let previous=0, cumulative=0;
  const steps=targetDistanceM&&s.steps?.reduce((sum,step)=>sum+step.minutes,0)===s.minutes
    ? s.steps.map(step=>{
      cumulative+=step.minutes;
      const end=Math.round(targetDistanceM*cumulative/s.minutes/100)*100;
      const segment=end-previous;previous=end;
      return {...step,distanceM:segment};
    }):undefined;
  // A recovery reduction does not turn a usual training band into a minimum
  // effort. A known personal limit remains an upper limit, never a target.
  return {...s,...(targetDistanceM?{targetDistanceM}:{}),...(steps?.every(step=>step.distanceM>0)?{steps}:{}),
    ...(ceiling!==undefined?{hrCeiling:ceiling}:{}),
    ...(status==='reduced'&&s.hr?{hr:undefined}:{})};
}
