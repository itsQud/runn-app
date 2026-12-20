import { daysBetween } from '../analytics/dates.ts';
import { type SteadyRunInput, assessSteadyRun } from './steadyRun.ts';

export const AEROBIC_TREND_VERSION='aerobic-trend-0.1.0';
const MIN_PAIRS=3;
const MAX_PACE_DIFF=.02;
type SteadyResult = ReturnType<typeof assessSteadyRun>;
type Candidate = {
  run:{date:string;knownAt:string;kind?:string;steadyMeasurement?:SteadyRunInput};
  result:SteadyResult;
};
type Example = {date:string;knownAt:string;key:string;km:number;pace:number;hr:number;drift:number};
type Pair={current:Example;reference:Example};
const median=(values:number[])=>{
  const s=[...values].sort((a,b)=>a-b);
  return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2;
};
const rounded=(x:number)=>Math.round(x*10)/10;
const paceDifference=(a:Example,b:Example)=>Math.abs(a.pace-b.pace)/((a.pace+b.pace)/2);

function oneToOne(recent:Example[], earlier:Example[]):Pair[] {
  const links=recent.map(r=>earlier.map((e,i)=>({e,i})).filter(({e})=>e.key===r.key&&e.km===r.km&&paceDifference(r,e)<=MAX_PACE_DIFF)
    .sort((a,b)=>paceDifference(r,a.e)-paceDifference(r,b.e)||b.e.date.localeCompare(a.e.date)));
  const byEarlier=new Map<number,number>();
  function match(i:number,seen:Set<number>):boolean {
    for(const {i:j} of links[i]) {
      if(seen.has(j))continue;
      seen.add(j);
      const prior=byEarlier.get(j);
      if(prior===undefined||match(prior,seen)){byEarlier.set(j,i);return true;}
    }
    return false;
  }
  recent.forEach((_,i)=>match(i,new Set()));
  return [...byEarlier.entries()].map(([j,i])=>({current:recent[i],reference:earlier[j]}));
}

/** Input is normalized, owner-recorded, already checked for approval and as-of visibility by athleteEvidence. */
export function comparableAerobicTrend(date:string, observations:Candidate[]) {
  const valid=observations.flatMap(({run:r,result:q})=>{
    const slot=r.steadyMeasurement?.comparisonGroup;
    const ago=daysBetween(r.date,date);
    if(slot==null||!Number.isInteger(slot)||slot<1||slot>8||ago<1||ago>90||
      !r.kind||!['recovery','easy','long'].includes(r.kind)||q.status!=='available'||q.driftPct===null||!q.firstHalf||!q.secondHalf)return [];
    const duration=q.firstHalf.elapsedS+q.secondHalf.elapsedS;
    return [{date:r.date,knownAt:r.knownAt,key:`${slot}:${r.kind}:${q.includedKm}`,km:q.includedKm,pace:duration/q.includedKm,
      hr:(q.firstHalf.avgHr*q.firstHalf.elapsedS+q.secondHalf.avgHr*q.secondHalf.elapsedS)/duration,drift:q.driftPct}];
  });
  const counts=new Map<string,number>();
  for(const a of valid)counts.set(a.date,(counts.get(a.date)??0)+1);
  // If several qualify on one day, do not choose the most flattering sample.
  const usable=valid.filter(r=>counts.get(r.date)===1).sort((a,b)=>b.date.localeCompare(a.date));
  const recent=usable.filter(r=>daysBetween(r.date,date)<=28);
  const earlier=usable.filter(r=>daysBetween(r.date,date)>28);
  const candidates=[...new Set(recent.map(r=>r.key))].map(k=>oneToOne(recent.filter(r=>r.key===k),earlier.filter(r=>r.key===k)));
  const pairs=candidates.sort((a,b)=>b.length-a.length|| (b.map(x=>x.current.date).sort().at(-1)??'').localeCompare(a.map(x=>x.current.date).sort().at(-1)??''))[0]??[];
  const result={version:AEROBIC_TREND_VERSION,minPairs:MIN_PAIRS,eligibleRecent:recent.length,eligibleEarlier:earlier.length,matched:pairs.length};
  if(pairs.length<MIN_PAIRS) return {...result,comparison:null};
  // This is a retrospective, same-pace field observation, not a correction for
  // slope/heat, physiological diagnosis, or an estimate of VO2max.
  const latest=pairs.map(p=>p.current.date).sort().at(-1)!;
  return {...result,comparison:{
    heartRateDeltaBpm:rounded(median(pairs.map(p=>p.current.hr-p.reference.hr))),
    driftDeltaPercentagePoints:rounded(median(pairs.map(p=>p.current.drift-p.reference.drift))),
    samplePaceSPerKm:rounded(median(pairs.map(p=>p.current.pace))),
    matchedDistanceM:1000*pairs[0].current.km,
    latest,firstReference:pairs.map(p=>p.reference.date).sort()[0],
    lastKnownAt:pairs.flatMap(p=>[p.current.knownAt,p.reference.knownAt]).sort().at(-1)!,
  }};
}
