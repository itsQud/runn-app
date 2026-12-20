import { addDays, daysBetween } from '../analytics/dates.ts';

const WEEK_COUNT=13;
const REFERENCE_WEEKS=4;
const MIN_RUN_DAYS=2;
type ObservedRun={
  date:string; knownAt:string; seconds:number; distanceM?:number; rpe?:number;
};
type LoadWeek = {
  from:string;through:string;loggedRuns:number;loggedDays:number;
  minutes:number|null;
  /** Sum of measured distances only. */
  metres:number|null; distanceSamples:number;
  /** Sum over rated runs only; missing ratings are not zero. */
  effortPoints:number|null; effortSamples:number;
  lastKnownAt:string|null;
};
type Reference = {
  weeks:number; samples:LoadWeek['through'][];
  typical:number; betweenQuartiles:[number,number]; difference:number;
};
const rounded=(x:number)=>Math.round(x*100)/100;
const sum=(values:number[])=>rounded(values.reduce((a,b)=>a+b,0));
const finite=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;

function compare(current:number|null, weeks:LoadWeek[], select:(w:LoadWeek)=>number|null):Reference|null {
  if(current===null)return null;
  const usable=weeks.flatMap(w=>{
    const value=select(w);
    return value===null?[]:[{value,through:w.through}];
  });
  if(usable.length<REFERENCE_WEEKS)return null;
  const sorted=usable.map(x=>x.value).sort((a,b)=>a-b);
  const quantile=(q:number)=>{
    const at=q*(sorted.length-1),lo=Math.floor(at),hi=Math.ceil(at);
    return rounded(sorted[lo]+(sorted[hi]-sorted[lo])*(at-lo));
  };
  const typical=quantile(.5);
  return {weeks:usable.length,samples:usable.map(u=>u.through),typical,
    betweenQuartiles:[quantile(.25),quantile(.75)],difference:rounded(current-typical)};
}

/** Receives existing normalized, dated owner runs. Missing logging does not imply rest. */
export function observedLoadBaseline(date:string,runs:ObservedRun[]){
  const buckets:ObservedRun[][]=Array.from({length:WEEK_COUNT},()=>[]);
  for(const r of runs) {
    const ago=daysBetween(r.date,date);
    if(!Number.isInteger(ago)||ago<1||ago>WEEK_COUNT*7||!finite(r.seconds,1,64800))continue;
    buckets[Math.floor((ago-1)/7)].push(r);
  }
  const trend:LoadWeek[]=buckets.map((rows,i)=>{
    const from=addDays(date,-7*(i+1)),through=addDays(date,-7*i-1);
    const distances=rows.flatMap(r=>finite(r.distanceM,1,200000)?[r.distanceM]:[]);
    const effort=rows.flatMap(r=>finite(r.rpe,1,10)?[r.seconds*r.rpe/60]:[]);
    return {from,through,loggedRuns:rows.length,loggedDays:new Set(rows.map(r=>r.date)).size,
      minutes:rows.length?sum(rows.map(r=>r.seconds/60)):null,
      metres:distances.length?sum(distances):null,distanceSamples:distances.length,
      effortPoints:effort.length?sum(effort):null,effortSamples:effort.length,
      lastKnownAt:rows.map(r=>r.knownAt).sort().at(-1)??null};
  });
  const [current,...previous]=trend;
  // Match observable logging frequency; this does not prove complete coverage.
  // Never compare a sparse week with a full-looking one or with itself.
  const comparable=current.loggedDays>=MIN_RUN_DAYS
    ? previous.filter(w=>w.loggedDays===current.loggedDays&&w.loggedRuns===current.loggedRuns) : [];
  const allDistance=(w:LoadWeek)=>w.distanceSamples===w.loggedRuns?w.metres:null;
  const allEffort=(w:LoadWeek)=>w.effortSamples===w.loggedRuns?w.effortPoints:null;
  return {version:'observed-load-0.1.0' as const,source:'owner-run' as const,
    reporting:'observed-only' as const,minReferenceWeeks:REFERENCE_WEEKS,
    trend,reference:{
      minutes:compare(current.minutes,comparable,w=>w.minutes),
      metres:compare(allDistance(current),comparable,allDistance),
      effortPoints:compare(allEffort(current),comparable,allEffort),
    }};
}
