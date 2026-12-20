import { addDays,isDate,startOfWeek } from '../analytics/dates.ts';
import { type OwnerCriticalSpeedEffort } from './criticalSpeed.ts';
import type { Run } from './engine.ts';

type RunRow=Pick<Run,'date'|'kind'|'hard'|'perceivedActual'|'rpe'|'id'|'seconds'|'distanceM'> & {knownAt:string};
type Finish={date:string;distanceM:number;seconds:number;knownAt:string};
type In={date:string;asOf:string;runs:readonly RunRow[];results:readonly Finish[];trials:readonly OwnerCriticalSpeedEffort[];configuredEasyPace?:readonly [number,number]};
type Point={date:string;durationS:number;distanceM:number;paceSPerKm:number;source:'trial'|'finish'};
const finite=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const civil=(d:string)=>isDate(d)&&addDays(d,0)===d;
const unix=(s:string)=>civil(s.slice(0,10))&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z$/.test(s)?Date.parse(s):NaN;
const quantile=(s:number[],q:number)=>{
  const at=(s.length-1)*q,lo=Math.floor(at),hi=Math.ceil(at);
  return Math.round(s[lo]+(at-lo)*(s[hi]-s[lo]));
};

/** Factual recorded speeds and an easy-run pace reference. No physiological threshold is derived. */
export function ownerSpeedProfile({date,asOf,runs,results,trials,configuredEasyPace}:In){
  const cutoff=unix(asOf), closed=civil(date)?addDays(date,-1):'';
  const dateOK=(day:string,n:number)=>closed!==''&&civil(day)&&day<=closed&&day>=addDays(date,-n);
  const known=(at:string)=>unix(at)<=cutoff;
  const seen=new Set<string>();
  const points:Point[]=[];
  function append(day:string,durationS:number,distanceM:number,source:Point['source']){
    const key=[day,durationS,distanceM].join(':');
    if(seen.has(key))return;
    seen.add(key);
    points.push({date:day,durationS,distanceM,paceSPerKm:Math.round(1000*durationS/distanceM),source});
  }
  for(const f of results){
    if(dateOK(f.date,180)&&known(f.knownAt)&&f.knownAt.slice(0,10)>=f.date&&finite(f.distanceM,800,200000)&&finite(f.seconds/f.distanceM,.145,.95))
      append(f.date,f.seconds,f.distanceM,'finish');
  }
  for(const t of trials){
    const ended=unix(t.endedAt),receipt=unix(t.knownAt),day=t.endedAt.slice(0,10);
    if(dateOK(day,42)&&ended<=receipt&&receipt<=cutoff&&t.source==='owner-attested'&&t.ownerAttested&&t.continuous&&t.maximal&&
      ['marked-track','measured-course','calibrated-treadmill'].includes(t.measurement)&&
      finite(t.elapsedS,120,900)&&finite(t.distanceM/t.elapsedS,1.5,10))
      append(day,t.elapsedS,t.distanceM,'trial');
  }
  const paceByDay=new Map<string,number[]>();
  for(const r of runs){
    if(!dateOK(r.date,90)||!known(r.knownAt)||r.knownAt.slice(0,10)<r.date||!['easy','recovery'].includes(r.kind??'')||
      r.hard===true||r.perceivedActual==='hard'||(r.rpe??0)>=6||!finite(r.seconds,900,10800)||!finite(r.distanceM,1000,100000))continue;
    const pace=1000*r.seconds/r.distanceM;
    if(finite(pace,150,1200))paceByDay.set(r.date,[...(paceByDay.get(r.date)??[]),pace]);
  }
  const easyDays=[...paceByDay.keys()].sort(), weeks=new Set(easyDays.map(startOfWeek)).size;
  const dailyPace=[...paceByDay.values()].map(v=>quantile(v.sort((a,b)=>a-b),.5)).sort((a,b)=>a-b);
  const easy=easyDays.length>=6&&weeks>=3?{
    fastSPerKm:quantile(dailyPace,.25),slowSPerKm:quantile(dailyPace,.75),medianSPerKm:quantile(dailyPace,.5),
    days:easyDays.length,weeks,lastDate:easyDays.at(-1)!,
  }:null;
  const configured=configuredEasyPace&&finite(configuredEasyPace[0],150,900)&&finite(configuredEasyPace[1],configuredEasyPace[0],900)
    ?{fastSPerKm:configuredEasyPace[0],slowSPerKm:configuredEasyPace[1]}:null;
  return {version:'owner-speed-profile-0.1.0' as const,
    points:points.sort((a,b)=>b.date.localeCompare(a.date)||a.durationS-b.durationS).slice(0,24).sort((a,b)=>a.durationS-b.durationS||a.date.localeCompare(b.date)),
    easy, easySamples:{days:easyDays.length,weeks}, configured,
  };
}
