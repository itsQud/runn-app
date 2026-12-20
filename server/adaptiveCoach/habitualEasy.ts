import { addDays, daysBetween, isDate, startOfWeek, todayLocal } from '../analytics/dates.ts';
import type { CheckIn, Run, Session, Timed } from './engine.ts';

export type HabitualKind='easy'|'recovery'|'long';
type Evidence={
  version:'habitual-easy-0.2.0'; kind:HabitualKind; samples:number; weeks:number;
  typicalMinutes:number; typicalDistanceM?:number; observedPaceRange?:[number,number];
};
type Context={ easyHr?:[number,number]; checkIns?:readonly Timed<CheckIn>[] };
const median=(x:number[])=>{const s=[...x].sort((a,b)=>a-b);return (s[(s.length-1)>>1]+s[s.length>>1])/2;};
const bounded=(x:unknown,a:number,b:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
const enough=(date:string,rows:readonly Run[])=>rows.length>=4&&new Set(rows.map(r=>startOfWeek(r.date))).size>=3&&rows.filter(r=>r.date>=addDays(date,-21)).length>=2;

function habitual(date:string,runs:readonly Timed<Run>[],kinds:HabitualKind[],context:Context):Evidence|null {
  const relevant=[...new Map(runs.map(r=>[r.id,r])).values()].filter(r=>isDate(r.date)&&addDays(r.date,0)===r.date&&
    r.date<date&&r.date>=addDays(date,-42)&&(r.sources==null||r.sources.length===1&&r.sources[0]==='owner-manual'));
  const counts=new Map<string,number>();
  for (const r of relevant) counts.set(r.date,(counts.get(r.date)??0)+1);
  const recentAdverseDays=new Set((context.checkIns??[]).filter(c=>c.fatigue>=4||c.pain!=='none')
    .map(c=>todayLocal(new Date(c.happenedAt))));
  const hrTop=context.easyHr?.[1];
  for(const kind of kinds) {
    const rows=relevant.filter(r=>r.kind===kind);
    const effortMax=kind==='recovery'?4:5;
    const hard=(r:Run)=>r.hard===true||r.perceivedActual==='hard'||(bounded(r.rpe,1,10)&&r.rpe>effortMax);
    const hrConflicts=(r:Run)=>bounded(hrTop,40,240)&&bounded(r.avgHr,40,240)&&r.avgHr>hrTop;
    const afterRunConcern=(r:Run)=>recentAdverseDays.has(addDays(r.date,1));
    const positive=(r:Run)=>bounded(r.rpe,1,effortMax)||(r.rpe===undefined&&r.perceivedActual==='easy'&&
      bounded(hrTop,40,240)&&bounded(r.avgHr,40,hrTop));
    const samples=rows.filter(r=>counts.get(r.date)===1&&!hard(r)&&!hrConflicts(r)&&!afterRunConcern(r)&&
      !r.intervals?.length&&bounded(r.seconds,900,8100));
    if(!enough(date,samples))continue;
    const minutes=samples.map(r=>r.seconds!/60);
    const typical=median(minutes);
    if(minutes.some(m=>Math.abs(m/typical-1)>.25))continue;
    // A faster pace alone is not success. Use a similar time AND distance
    // achieved at easy effort. Heart rate only checks the person's own range.
    if(rows.some(r=>r.date>=addDays(date,-10)&&(hard(r)||hrConflicts(r)||afterRunConcern(r))))continue;
    const measured=samples.filter(r=>positive(r)&&bounded(r.distanceM,1000,50000)&&bounded(r.seconds!*1000/r.distanceM,180,1200));
    const comparable=measured.filter(r=>Math.abs(r.seconds!/60/typical-1)<=.10);
    const pace=(r:Run)=>r.seconds!*1000/r.distanceM!;
    const middlePace=comparable.length?median(comparable.map(pace)):0;
    const distance=comparable.length?median(comparable.map(r=>r.distanceM!)):0;
    const stable=comparable.filter(r=>Math.abs(r.distanceM!/distance-1)<=.15&&Math.abs(pace(r)/middlePace-1)<=.15);
    const stableEnough=enough(date,stable);
    const typicalDistanceM=stableEnough?Math.round(median(stable.map(r=>r.distanceM!))/100)*100:undefined;
    const paceRange:[number,number]|undefined=stableEnough?[
      Math.floor(Math.min(...stable.map(pace))/15)*15,
      Math.ceil(Math.max(...stable.map(pace))/15)*15,
    ]:undefined;
    return {version:'habitual-easy-0.2.0',kind,typicalMinutes:Math.floor(typical),samples:samples.length,
      weeks:new Set(samples.map(r=>startOfWeek(r.date))).size,...(typicalDistanceM===undefined?{}:{typicalDistanceM,observedPaceRange:paceRange})};
  }
  return null;
}

export function habitualEasy(date:string,runs:readonly Timed<Run>[],context:Context={}):Evidence|null {
  return habitual(date,runs,['recovery','easy'],context);
}
export function habitualLong(date:string,runs:readonly Timed<Run>[],context:Context={}):Evidence|null {
  return habitual(date,runs,['long'],context);
}
const tag=(s:Session,anchor:Evidence,minutes=s.minutes):Session=>({
  ...s,minutes,
  // Do not override a runner's explicit pace. This broad observed range is
  // only guidance for the same sustainable easy purpose, never quality work.
  ...(!s.pace&&anchor.observedPaceRange?{pace:anchor.observedPaceRange}:{}),
  habitual:{kind:anchor.kind,minutes:anchor.typicalMinutes,samples:anchor.samples,weeks:anchor.weeks,
    ...(anchor.typicalDistanceM==null?{}:{approxDistanceM:anchor.typicalDistanceM})},
});

/** A clean, comparable long-run distance may describe the minutes already
 * assigned. It cannot turn easy running into quality or resize the session. */
export function applyHabitualLong(sessions:Session[],anchor:Evidence,reducedDays:readonly string[]):Session[] {
  return sessions.map(s=>s.kind==='long'&&!s.qualityMinutes&&!reducedDays.includes(s.date)&&
    anchor.typicalDistanceM!==undefined&&Math.abs(s.minutes-anchor.typicalMinutes)<=2?tag(s,anchor):s);
}

/** Preserve the total proposed minutes and never increase any earlier rolling window.
 * Only move minutes forward between already feasible easy sessions. */
export function applyHabitualEasy(sessions:Session[],anchor:Evidence, options:{
  caps:Map<string,number>; reducedDays:readonly string[]; limit:number; actual:Timed<Run>[];
}):Session[]|null {
  const easy=sessions.filter(s=>s.kind==='easy'&&s.minutes>0&&s.qualityMinutes===0&&!options.reducedDays.includes(s.date));
  const target=anchor.typicalMinutes;
  const near=easy.find(s=>s.minutes>=target-2&&s.minutes<=target&&s.minutes<=(options.caps.get(s.date)??0));
  if(near)return sessions.map(s=>s===near?tag(s,anchor):s);
  for (const receiver of easy) {
    if(receiver.minutes>=target||receiver.minutes<target*.75||target>(options.caps.get(receiver.date)??0))continue;
    let need=target-receiver.minutes;
    const trims=new Map<string,number>();
    for(const donor of [...easy].reverse()) {
      if(donor.date>=receiver.date)continue;
      // Preserve most of any other ordinary run. Never borrow from a long or quality session.
      const move=Math.min(need,Math.floor(donor.minutes*.2),donor.minutes-10);
      if(move>0){trims.set(donor.date,move);need-=move;}
      if(need===0)break;
    }
    if(need>0)continue;
    const proposed=sessions.map(s=>s===receiver?tag(s,anchor,target):{...s,minutes:s.minutes-(trims.get(s.date)??0)});
    // Re-check all rolling limits with actual completed runs, even though shifting forward cannot
    // raise a prefix budget within a single seven-day preview.
    if(proposed.some(s=>{
      if(!s.minutes)return false;
      const back=addDays(s.date,-6);
      const actual=options.actual.filter(r=>r.date>=back&&r.date<=s.date).reduce((n,r)=>n+(r.seconds??0)/60,0);
      return actual+proposed.filter(p=>p.date>=back&&p.date<=s.date).reduce((n,p)=>n+p.minutes,0)>options.limit+1e-8;
    }))continue;
    // Defensive guard: only chronological moves within the seven-day horizon.
    if(daysBetween(sessions[0].date,sessions.at(-1)!.date)>6)continue;
    return proposed;
  }
  return null;
}
