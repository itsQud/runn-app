import { addDays, startOfWeek } from '../analytics/dates.ts';
import { known, type Plan, type Run, type Timed } from './engine.ts';

export type Purpose='easy'|'quality'|'long'|'other';
type Totals={ byPurpose: Record<Purpose,number>; totalSeconds:number; knownWorkSeconds:number };
const empty=():Totals=>({byPurpose:{easy:0,quality:0,long:0,other:0},totalSeconds:0,knownWorkSeconds:0});
const purpose=(kind?:string):Purpose=>kind==='long'?'long':kind==='tempo'||kind==='intervals'?'quality':
  kind==='easy'||kind==='recovery'||kind==='run_walk'?'easy':'other';
const validSeconds=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>0&&x<=24*3600;
const add=(row:Totals,kind:string|undefined,seconds:number,work=0)=>{
  row.byPurpose[purpose(kind)]+=seconds;
  row.totalSeconds+=seconds;
  if(validSeconds(work)&&work<=seconds)row.knownWorkSeconds+=work;
};
function week(start:string,end:string,until:string,runs:readonly Timed<Run>[],cutoff:string,plan?:Plan) {
  const actual=empty(), remaining=empty(), dated=new Set<string>(), ids=new Set<string>();
  for(const r of runs){
    if(ids.has(r.id)||!known(r,cutoff)||r.date<start||r.date>end||r.date>until||!validSeconds(r.seconds))continue;
    ids.add(r.id); dated.add(r.date);
    const intervals=r.intervals??[];
    const work=intervals.length&&intervals.every(validSeconds)?intervals.reduce((sum,n)=>sum+n,0):0;
    add(actual,r.kind,r.seconds,work);
  }
  if(plan?.status!=='hold'&&plan){
    const plannedDates=new Set<string>();
    for(const s of plan.sessions){
      if(plannedDates.has(s.date)||s.date<start||s.date>end||s.date<until||
        dated.has(s.date)||s.kind==='rest'||s.kind==='race_review'||!validSeconds(s.minutes*60))continue;
      plannedDates.add(s.date);
      add(remaining,s.kind,s.minutes*60,s.qualityMinutes*60);
    }
  }
  return {start,end,actual,remaining};
}

/** Purpose shares classify whole sessions, not time in heart-rate zones.
 * Work intervals are a separate subtotal, never added to the total time. */
export function weeklyTrainingMix(plan:Plan,runs:readonly Timed<Run>[]) {
  const start=startOfWeek(plan.date);
  return {
    current:week(start,addDays(start,6),plan.date,runs,plan.asOf,plan),
    previous:week(addDays(start,-7),addDays(start,-1),plan.date,runs,plan.asOf),
  };
}
export type WeeklyMix=ReturnType<typeof weeklyTrainingMix>;
