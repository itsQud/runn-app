import { addDays, todayLocal } from '../analytics/dates.ts';
import { known, type CheckIn, type Timed } from './engine.ts';
import type { summarizeRunQuality } from './runQuality.ts';

export const ASSESSMENT_TRENDS_VERSION='assessment-trends-0.1.0';
type Point={date:string;value:number;samples:number;knownAt:string};
type Series={key:'aerobic'|'recovery'|'speed'|'endurance'|'loadTolerance';unit:'bpm'|'fatigue'|'seconds'|'metres';
  points:Point[];distanceM?:number; cadence:'event'|'week' };
type Week={weekStart:string;completeCalendarWeek:boolean;runs:number;distanceM:number|null;distanceSamples:number;longestM:number|null;lastKnownAt:string};
type Race={date:string;distanceM:number;seconds:number;knownAt:string};
const finite=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const byDate=(a:Point,b:Point)=>a.date.localeCompare(b.date);
const raceDistance=(metres:number)=>[5000,10000,21097.5,42195].find(d=>Math.abs(d-metres)<=2)??metres;
const newest=<T extends {date:string;knownAt:string}>(xs:T[])=>xs.sort((a,b)=>a.date.localeCompare(b.date)||a.knownAt.localeCompare(b.knownAt));
function aerobicPoints(attempts:ReturnType<typeof summarizeRunQuality>['attempts']):Point[]{
  const candidates=attempts.flatMap(({r,result})=>{
    const slot=r.steadyMeasurement?.comparisonGroup, a=result.firstHalf,b=result.secondHalf;
    if(!finite(slot,1,8)||!Number.isInteger(slot)||!r.kind||!['recovery','easy','long'].includes(r.kind)
      ||result.status!=='available'||!a||!b||result.includedKm<6)return [];
    const seconds=a.elapsedS+b.elapsedS;
    return [{date:r.date,value:Math.round((a.avgHr*a.elapsedS+b.avgHr*b.elapsedS)/seconds*10)/10,samples:1,knownAt:r.knownAt,
      pace:seconds/result.includedKm,cohort:[slot,r.kind,result.includedKm].join(':')}];
  });
  const daily=new Map<string,number>();
  for(const p of candidates)daily.set(p.date,(daily.get(p.date)??0)+1);
  const usable=newest(candidates.filter(p=>daily.get(p.date)===1));
  const latest=usable.at(-1);
  if(!latest)return [];
  return usable.filter(p=>p.cohort===latest.cohort&&Math.abs(p.pace/latest.pace-1)<=.01)
    .map(({date,value,samples,knownAt})=>({date,value,samples,knownAt}));
}

export function assessmentTrends(input:{date:string;asOf:string;attempts:ReturnType<typeof summarizeRunQuality>['attempts'];weeks:Week[];
  checkIns:Timed<CheckIn>[];races:Race[]}){
  const closed=addDays(input.date,-1);
  const fatigue=new Map<string,Point>();
  for(const r of input.checkIns.filter(r=>known(r,input.asOf)&&finite(r.fatigue,1,5))
    .sort((a,b)=>Date.parse(a.happenedAt)-Date.parse(b.happenedAt)||Date.parse(a.knownAt)-Date.parse(b.knownAt))){
    const day=todayLocal(new Date(r.happenedAt));
    if(day<=closed)fatigue.set(day,{date:day,value:r.fatigue,samples:1,knownAt:r.knownAt});
  }
  const races=newest([...input.races]);
  const latestRace=races.at(-1);
  const metres=latestRace?raceDistance(latestRace.distanceM):undefined;
  const byRaceDate=new Map<string,Race[]>();
  for(const r of races)if(raceDistance(r.distanceM)===metres)byRaceDate.set(r.date,[...(byRaceDate.get(r.date)??[]),r]);
  const speed=[...byRaceDate.values()].flatMap(rs=>{
    if(new Set(rs.map(r=>r.seconds)).size!==1)return [];
    const r=rs[0];return [{date:r.date,value:r.seconds,samples:1,knownAt:r.knownAt}];
  });
  const weeks=input.weeks.filter(w=>w.completeCalendarWeek);
  const weekPoint=(w:Week,value:number)=>({date:addDays(w.weekStart,6),value,samples:w.distanceSamples,knownAt:w.lastKnownAt});
  const series:Series[]=[
    {key:'aerobic',unit:'bpm',cadence:'event',points:aerobicPoints(input.attempts)},
    {key:'recovery',unit:'fatigue',cadence:'event',points:[...fatigue.values()].sort(byDate)},
    {key:'speed',unit:'seconds',cadence:'event',distanceM:metres,points:speed},
    {key:'endurance',unit:'metres',cadence:'week',points:weeks.flatMap(w=>w.longestM!=null?[weekPoint(w,w.longestM)]:[])},
    {key:'loadTolerance',unit:'metres',cadence:'week',points:weeks.flatMap(w=>w.distanceM!=null&&w.distanceSamples===w.runs?[weekPoint(w,w.distanceM)]:[])},
  ];
  return {version:ASSESSMENT_TRENDS_VERSION,throughDate:closed,series};
}

export function summarizeTrend(points:readonly Point[]){
  const latest=points.at(-1);
  return {latest, coverage:points.length, delta:points.length>=3&&latest
    ?Math.round((latest.value-points[0].value)*100)/100:null};
}
