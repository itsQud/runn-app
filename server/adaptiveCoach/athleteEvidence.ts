import { addDays, isDate, startOfWeek, todayLocal } from '../analytics/dates.ts';
import { known, type CheckIn, type Goal, type Run, type Timed, type Wellness } from './engine.ts';
import { estimateCriticalSpeed, type OwnerCriticalSpeedEffort } from './criticalSpeed.ts';
import { observedLoadBaseline } from './loadBaseline.ts';
import { comparableAerobicTrend } from './aerobicTrend.ts';
import { assessSteadyRun } from './steadyRun.ts';
import { selectOwnerRuns, summarizeRunQuality } from './runQuality.ts';
import { ownerRunContext, type OwnerRunContext } from './runContext.ts';
import { assessmentTrends } from './assessmentTrends.ts';
import { ownerSpeedProfile } from './speedProfile.ts';
import { recoveryContext } from './recoveryContext.ts';
import { progressSignals } from './progressSignals.ts';

export const EVIDENCE_VERSION = 'athlete-evidence-0.7.0';
const windows = [7,14,28,42,90,180,365,null] as const;
type Axis = 'aerobic'|'recovery'|'speed'|'endurance'|'loadTolerance';
type Unit = 'seconds'|'minutes'|'metres'|'bpm'|'ms'|'count'|'points'|'sPerKm'|'mPerBeat'|'percent';
type Metric = { key:string; value:number; unit:Unit; samples:number;
  provenance:{source:'owner-run'|'owner-wellness'|'owner-checkin'|'owner-confirmed-result'|'owner-goal'|'owner-trial'; type:'reported'|'derived'; firstDate:string; lastDate:string; lastKnownAt:string} };
type Assessment = {key:Axis; score:null; status:'observed'|'insufficient'|'blocked'; confidence:'low'|'moderate'|null; metrics:Metric[]; missing:string[]};
type RaceFinish={id:string;date:string;distanceM:number;seconds:number;knownAt:string};
type Input={asOf:string;date:string;runs:Timed<Run & {steadyMeasurement?:Parameters<typeof assessSteadyRun>[0];context?:OwnerRunContext}>[];trials?:OwnerCriticalSpeedEffort[];wellness:Timed<Wellness>[];checkIns:Timed<CheckIn>[];races:RaceFinish[];configuredEasyPace?:readonly [number,number];goal?:Timed<Goal>};
const valid=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const distinct=<T>(a:T[], key:(x:T)=>string)=>[...new Map(a.map(x=>[key(x),x])).values()];
const median=(x:number[])=>{const s=[...x].sort((a,b)=>a-b);return (s[(s.length-1)>>1]+s[s.length>>1])/2;};
const round=(x:number)=>Math.round(x*100)/100;
type Stamp={date:string;knownAt:string};
function metric(key:string,unit:Unit,source:Metric['provenance']['source'],type:Metric['provenance']['type'],value:number,t:Stamp[]):Metric{
  const dates=t.map(x=>x.date).sort();
  return {key,unit,value:round(value),samples:t.length,provenance:{source,type,firstDate:dates[0],lastDate:dates.at(-1)!,lastKnownAt:t.map(x=>x.knownAt).sort().at(-1)!}};
}
const observed=(key:Axis,metrics:Metric[],missing:string[],status?:Assessment['status']):Assessment=>({
  key,score:null,metrics,missing,status:status??(metrics.length?'observed':'insufficient'),confidence:metrics.length?'low':null,
});
const sum=(values:number[])=>values.reduce((a,b)=>a+b,0);

/** Deterministic owner-only evidence; never infers a rest day or eligibility for more load. */
export function athleteEvidence(input:Input){
  const closed=addDays(input.date,-1);
  const closedDate=(x:{date:string})=>isDate(x.date)&&addDays(x.date,0)===x.date&&x.date<=closed;
  const {eligibleCount, runs, selection}=selectOwnerRuns(input.date,input.asOf,input.runs);
  const inWindow=(days:number|null)=>days===null?runs:runs.filter(r=>r.date>=addDays(input.date,-days));
  const groups=new Map<string,typeof runs>();
  for(const r of runs){const start=startOfWeek(r.date);groups.set(start,[...(groups.get(start)??[]),r]);}
  const dist=(records:typeof runs)=>{const a=records.flatMap(r=>r.distanceM!=null?[r.distanceM]:[]);return a.length?round(sum(a)):null;};
  const weekly=[...groups].map(([weekStart,records])=>({
    weekStart,runs:records.length,distanceM:dist(records),distanceSamples:records.filter(r=>r.distanceM!=null).length,
    completeCalendarWeek:addDays(weekStart,6)<=closed,
  }));
  const counts=windows.map(days=>{const a=inWindow(days);return {days,runs:a.length,distanceM:dist(a),
    distanceSamples:a.filter(r=>r.distanceM!=null).length,durationMin:a.length?round(sum(a.map(r=>r.seconds))/60):null};});
  const recent28=inWindow(28), recent90=inWindow(90);
  const trendWeeks=weekly.map(w=>{
    const records=groups.get(w.weekStart)!;
    return {...w,longestM:w.distanceSamples?records.reduce((m,r)=>Math.max(m,r.distanceM??0),0):null,
      lastKnownAt:records.reduce((last,r)=>r.knownAt>last?r.knownAt:last,'')};
  });
  const easyMarked=recent90.filter(r=>r.hard!==true&&r.perceivedActual!=='hard'&&(r.rpe??0)<6&&(r.perceivedActual==='easy'||r.hard===false||r.kind==='easy'||r.kind==='recovery'));
  const easy=easyMarked.filter(r=>r.seconds>=25*60&&r.seconds<=90*60&&
    valid(r.distanceM,1,200000)&&valid(r.avgHr,40,240)&&valid(r.seconds/(r.distanceM/1000),150,1200));
  const aerobic:Metric[]=[];
  if(new Set(easy.map(x=>x.date)).size>=3){
    aerobic.push(metric('easyPace','sPerKm','owner-run','derived',median(easy.map(r=>r.seconds/(r.distanceM!/1000))),easy),
      metric('easyHr','bpm','owner-run','derived',median(easy.map(r=>r.avgHr!)),easy),
      metric('easyEff','mPerBeat','owner-run','derived',median(easy.map(r=>60*r.distanceM!/(r.seconds*r.avgHr!))),easy));
  }
  // These descriptive medians use the same logged examples. Do not equate them
  // with fitness change, measured VO2max or two independent pieces of evidence.
  const {quality:runQuality, attempts}=summarizeRunQuality(input.date,runs,selection);
  const steady=attempts.flatMap(({r,result})=>result.status==='available'&&result.driftPct!=null?[{r,driftPct:result.driftPct}]:[]);
  const latestSteady=steady.at(-1);
  if(latestSteady)aerobic.push(metric('observedDrift','percent','owner-run','derived',latestSteady.driftPct,[latestSteady.r]));
  const recovery:Metric[]=[];
  const nowMs=Date.parse(input.asOf);
  const checkIns=input.checkIns.filter(r=>known(r,input.asOf)&&valid(r.fatigue,1,5))
    .sort((a,b)=>a.happenedAt.localeCompare(b.happenedAt)||a.knownAt.localeCompare(b.knownAt));
  const fresh=checkIns.filter(r=>nowMs-Date.parse(r.happenedAt)<=36*3600000).at(-1);
  const lastClear=checkIns.findLastIndex(r=>r.pain==='none');
  const unresolvedPainWarning=checkIns.slice(lastClear+1).some(r=>['gait','worsening','urgent'].includes(r.pain));
  if(fresh)recovery.push(metric('fatigue','count','owner-checkin','reported',fresh.fatigue,[{date:todayLocal(new Date(fresh.happenedAt)),knownAt:fresh.knownAt}]));
  const wellness=distinct(input.wellness.filter(r=>known(r,input.asOf)&&closedDate(r)&&r.date>=addDays(input.date,-35)).sort((a,b)=>a.knownAt.localeCompare(b.knownAt)),r=>r.source+':'+r.date)
    .sort((a,b)=>a.date.localeCompare(b.date)||a.knownAt.localeCompare(b.knownAt));
  const latest=wellness.at(-1);
  if(latest&&latest.date>=addDays(input.date,-3)){
    for(const [field,key,unit,min,max] of [['sleepS','sleep','minutes',3600,72000],['hrvMs','hrv','ms',1,300],['restingHr','rhr','bpm',25,130]] as const){
      const reference=wellness.filter(w=>w.source===latest.source&&w.date<latest.date&&valid(w[field],min,max));
      // Require stable provenance and support. This is a measurement, not a readout of readiness.
      if(reference.length>=14&&valid(latest[field],min,max)){
        const divisor=field==='sleepS'?60:1;
        recovery.push(metric(key,unit,'owner-wellness','reported',latest[field]!/divisor,[latest]));
        recovery.push(metric(key+'Delta',unit,'owner-wellness','derived',(latest[field]!-median(reference.map(r=>r[field]!)))/divisor,[...reference,latest]));
      }
    }
  }
  const knownRaces=input.races.filter(r=>closedDate(r)&&Number.isFinite(Date.parse(r.knownAt))&&
    Date.parse(r.knownAt)<=nowMs&&r.knownAt.slice(0,10)>=r.date&&valid(r.distanceM,800,200000)&&
    valid(r.seconds/r.distanceM,.145,.95)).sort((a,b)=>b.date.localeCompare(a.date)||b.knownAt.localeCompare(a.knownAt));
  const eligibleRaces=knownRaces.filter(r=>r.date>=addDays(input.date,-180));
  const race=eligibleRaces[0];
  const speed=race?[
    metric('raceTime','seconds','owner-confirmed-result','reported',race.seconds,[race]),
    metric('raceDistance','metres','owner-confirmed-result','reported',race.distanceM,[race]),
    metric('latestRacePace','sPerKm','owner-confirmed-result','derived',1000*race.seconds/race.distanceM,[race]),
  ]:[];
  const trials=input.trials??[];
  const model=estimateCriticalSpeed({asOf:input.asOf,efforts:trials});
  if(model.status==='experimental-estimate'){
    const selected=new Set(model.usedEffortIds);
    const stamps=trials.filter(t=>selected.has(t.id)).map(t=>({date:todayLocal(new Date(t.endedAt)),knownAt:t.knownAt}));
    if(stamps.length) speed.push(
      metric('criticalSpeedPace','sPerKm','owner-trial','derived',1000/model.criticalSpeedMps,stamps),
      metric('criticalSpeedReserve','metres','owner-trial','derived',model.dPrimeM,stamps),
    );
  }
  const goal=input.goal&&known(input.goal,input.asOf)&&isDate(input.goal.date)&&input.goal.date>=input.date&&valid(input.goal.distanceM,800,200000)?input.goal:undefined;
  const longest=recent90.filter(r=>r.distanceM!=null).sort((a,b)=>b.distanceM!-a.distanceM!)[0];
  const endurance:Metric[]=[];
  if(goal)endurance.push(metric('target','metres','owner-goal','reported',goal.distanceM,[{date:goal.date,knownAt:goal.knownAt}]));
  if(longest)endurance.push(metric('longest','metres','owner-run','reported',longest.distanceM!,[longest]));
  const activeComplete=[...groups].filter(([s])=>addDays(s,6)<=closed&&s>=addDays(input.date,-90));
  if(activeComplete.length>=4){
    const support=activeComplete.flatMap(([,a])=>a);
    endurance.push(metric('frequency','count','owner-run','derived',median(activeComplete.map(([,a])=>new Set(a.map(r=>r.date)).size)),support));
  }
  const bySteadyDay=distinct(steady,x=>x.r.date);
  if(bySteadyDay.length>=3) endurance.push(metric('observedDriftMedian','percent','owner-run','derived',
    median(bySteadyDay.map(x=>x.driftPct)),bySteadyDay.map(x=>x.r)));
  const tolerance:Metric[]=[];
  for(const [days,key] of [[7,'volume7'],[28,'volume28']] as const){
    const a=inWindow(days).filter(r=>r.distanceM!=null);
    if(a.length)tolerance.push(metric(key,'metres','owner-run','derived',dist(a)!,a));
  }
  const exertion=recent28.filter(r=>valid(r.rpe,1,10));
  if(exertion.length)tolerance.push(metric('srpe','points','owner-run','derived',sum(exertion.map(r=>r.seconds/60*r.rpe!)),exertion));
  if(activeComplete.length){
    const support=activeComplete.flatMap(([,a])=>a);
    tolerance.push(metric('priorActiveWeeks','count','owner-run','derived',activeComplete.length,support));
    const withDistance=activeComplete.filter(([,a])=>a.every(r=>r.distanceM!=null));
    if(withDistance.length>=4)tolerance.push(metric('usualWeekly','metres','owner-run','derived',median(withDistance.map(([,a])=>dist(a)!)),withDistance.flatMap(([,a])=>a)));
  }
  const easyDistance=easyMarked.filter(r=>r.distanceM!=null);
  const recoveryDistance=easyDistance.filter(r=>r.kind==='recovery');
  const longDistance=recent90.filter(r=>r.kind==='long'&&r.distanceM!=null);
  for(const [key,a] of [['typicalEasy',easyDistance],['typicalRecovery',recoveryDistance],['typicalLong',longDistance]] as const){
    if(new Set(a.map(r=>r.date)).size>=3)tolerance.push(metric(key,'metres','owner-run','derived',median(a.map(r=>r.distanceM!)),a));
  }
  const load=observedLoadBaseline(input.date,runs);
  const recoveryState=recoveryContext(wellness,input.date);
  return {
    version:EVIDENCE_VERSION,asOf:input.asOf,throughDate:closed,sourceCoverage:'owner-recorded-only' as const,
    history:{windows:counts,weekly,firstDate:runs[0]?.date??null,lastDate:runs.at(-1)?.date??null,observedWeeks:weekly.length,
      eligibleRunCount:eligibleCount,rejectedOrDuplicate:eligibleCount-runs.length},
    load,
    progressSignals:progressSignals({checkIn:fresh,load,recentRecoveryDeviations:recoveryState.bad,
      recoveryMeasuresAvailable:recoveryState.available,unresolvedPainWarning}),
    aerobicTrend:comparableAerobicTrend(input.date,attempts.map(({r,result})=>({run:r,result}))),
    speedProfile:ownerSpeedProfile({date:input.date,asOf:input.asOf,runs,results:eligibleRaces,trials,configuredEasyPace:input.configuredEasyPace}),
    assessmentTrends:assessmentTrends({date:input.date,asOf:input.asOf,attempts,weeks:trendWeeks,checkIns:input.checkIns,races:knownRaces}),
    runQuality,
    runContext:ownerRunContext(input.date,runs),
    quality:{steadyLogged:attempts.length,steadyUsable:steady.length,criticalSpeedStatus:model.status},
    assessments:[
      observed('aerobic',aerobic,[...(!easy.length?['comparable-context']:[]),...(!latestSteady?['timed-samples']:[])],aerobic.length?'observed':'blocked'),
      observed('recovery',recovery,[...(!fresh?['recent-recovery']:[]),...(!recovery.some(m=>m.key!=='fatigue')?['same-protocol']:[])]),
      observed('speed',speed,[...(!race?['verified-race']:[]),...(model.status!=='experimental-estimate'?['maximal-efforts']:[])]),
      observed('endurance',endurance,[...(!goal?['goal']:[]),...(!longest?['logged-runs']:[]),'distance-specific-workouts',...(bySteadyDay.length<3?['timed-samples']:[])],
        longest?'observed':'insufficient'),
      observed('loadTolerance',tolerance,[...(!recent28.length?['logged-runs']:[]),'aligned-recovery','complete-load']),
    ],
  };
}
