import { addDays, daysBetween, isDate, startOfWeek } from '../analytics/dates.ts';
import type { Run, Session, Timed } from './engine.ts';

type Evidence={
  version:'habitual-easy-0.1.0'; kind:'easy'|'recovery'; samples:number; weeks:number;
  typicalMinutes:number; typicalDistanceM?:number;
};
const median=(x:number[])=>{const s=[...x].sort((a,b)=>a-b);return (s[(s.length-1)>>1]+s[s.length>>1])/2;};
const bounded=(x:unknown,a:number,b:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;

export function habitualEasy(date:string,runs:Timed<Run>[]):Evidence|null {
  const relevant=runs.filter(r=>isDate(r.date)&&addDays(r.date,0)===r.date&&r.date<date&&r.date>=addDays(date,-42)&&
    (r.sources==null||r.sources.length===1&&r.sources[0]==='owner-manual')&&
    (r.kind==='easy'||r.kind==='recovery')&&r.hard!==true&&r.perceivedActual!=='hard'&&
    (r.rpe===undefined||bounded(r.rpe,1,5))&&!r.intervals?.length&&bounded(r.seconds,900,8100));
  const counts=new Map<string,number>();
  for (const r of relevant) counts.set(r.date,(counts.get(r.date)??0)+1);
  // A double is neither treated as two independent days nor cherry-picked.
  const single=relevant.filter(r=>counts.get(r.date)===1);
  for(const kind of ['recovery','easy'] as const) {
    const samples=single.filter(r=>r.kind===kind);
    const weeks=new Set(samples.map(r=>startOfWeek(r.date))).size;
    if(samples.length<4||weeks<3||samples.filter(r=>r.date>=addDays(date,-21)).length<2)continue;
    const durations=samples.map(r=>r.seconds!/60);
    const typical=median(durations);
    if(durations.some(m=>Math.abs(m/typical-1)>.25))continue;
    const distanceSamples=samples.filter(r=>bounded(r.distanceM,1000,50000)&&bounded(r.seconds!*1000/r.distanceM,180,1200));
    const distance=distanceSamples.length>=4?median(distanceSamples.map(r=>r.distanceM!)):null;
    const minutes=Math.floor(typical);
    const stableDistance=distance!==null&&distanceSamples.every(r=>Math.abs(r.distanceM!/distance-1)<=.15&&
      Math.abs(r.seconds!/60/typical-1)<=.10);
    return {version:'habitual-easy-0.1.0',kind,typicalMinutes:minutes,samples:samples.length,weeks,
      ...(stableDistance?{typicalDistanceM:Math.round(distance/100)*100}:{})};
  }
  return null;
}

/** Preserve the total proposed minutes and never increase any earlier rolling window.
 * Only move minutes forward between already feasible easy sessions. */
export function applyHabitualEasy(sessions:Session[],anchor:Evidence, options:{
  caps:Map<string,number>; reducedDays:readonly string[]; limit:number; actual:Timed<Run>[];
}):Session[]|null {
  const easy=sessions.filter(s=>s.kind==='easy'&&s.minutes>0&&s.qualityMinutes===0&&!options.reducedDays.includes(s.date));
  const target=anchor.typicalMinutes;
  const near=easy.find(s=>s.minutes>=target-2&&s.minutes<=target&&s.minutes<=(options.caps.get(s.date)??0));
  function tag(s:Session,minutes:number):Session {
    return {...s,minutes,habitual:{kind:anchor.kind,minutes:anchor.typicalMinutes,samples:anchor.samples,weeks:anchor.weeks,
      ...(anchor.typicalDistanceM==null?{}:{approxDistanceM:anchor.typicalDistanceM})}};
  }
  if(near)return sessions.map(s=>s===near?tag(s,s.minutes):s);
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
    const proposed=sessions.map(s=>s===receiver?tag(s,target):{...s,minutes:s.minutes-(trims.get(s.date)??0)});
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
