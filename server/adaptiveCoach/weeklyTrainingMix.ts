import { addDays, startOfWeek } from '../analytics/dates.ts';
import { known, type Plan, type Planned, type Run, type Timed } from './engine.ts';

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
const runKind=(kind:string)=>kind!=='rest'&&kind!=='race_review';

type ZoneSeconds = [number,number,number,number,number];
type HrSample = { elapsedSeconds:number; bpm:number|null; moving:boolean; reliable:boolean };
export type VerifiedZoneInput = {
  /** Private, explicitly authorized first-party measurements only. Never pass summaries or an integration cache. */
  personalThresholdsBpm: readonly [number,number,number,number];
  recordings: readonly { runId:string; samples:readonly HrSample[] }[];
};
type WeeklyZones = { secondsByZone:ZoneSeconds; measuredSeconds:number; coverage:number };
const emptyZones=():ZoneSeconds=>[0,0,0,0,0];
const plausibleBpm=(bpm:unknown):bpm is number=>typeof bpm==='number'&&Number.isFinite(bpm)&&bpm>=30&&bpm<=250;
const usableSample=(s:HrSample):s is HrSample & {bpm:number}=>s.moving===true&&s.reliable===true&&plausibleBpm(s.bpm);

/** Measured moving HR only. Data belonging to missing/ambiguous runs and large sampling gaps do not count.
 * The 10 s gap cap and 80% weekly coverage are display hygiene, not physiological limits. */
function measuredZones(runs:readonly Timed<Run>[],totalSeconds:number,input?:VerifiedZoneInput):WeeklyZones|null{
  if(!input)return null;
  const bounds=input.personalThresholdsBpm;
  if(!bounds||bounds.length!==4||!bounds.every((b,i)=>plausibleBpm(b)&&(i===0||b>bounds[i-1]))||!totalSeconds)return null;
  const recordings=new Map<string,(typeof input.recordings)[number][]>();
  for(const rec of input.recordings)recordings.set(rec.runId,[...(recordings.get(rec.runId)??[]),rec]);
  const secondsByZone=emptyZones();
  let measuredSeconds=0;
  for(const r of runs){
    const candidates=recordings.get(r.id);
    if(candidates?.length!==1||!validSeconds(r.seconds))continue;
    const samples=candidates[0].samples;
    if(samples.length<2||samples.some((s,i)=>!Number.isFinite(s.elapsedSeconds)||s.elapsedSeconds<0||
      (i>0&&s.elapsedSeconds<=samples[i-1].elapsedSeconds)))continue;
    const local=emptyZones(); let measured=0;
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i],dur=b.elapsedSeconds-a.elapsedSeconds;
      if(dur>10||!usableSample(a)||!usableSample(b))continue;
      // Use the zone at the measured start of this short sampling interval.
      const zone=bounds.reduce((z,bound)=>z+Number(a.bpm>=bound),0);
      local[zone]+=dur; measured+=dur;
    }
    // Provided samples are elapsed time with pause flags; compare measured moving duration to activity moving duration.
    if(measured>r.seconds)continue;
    local.forEach((v,i)=>{secondsByZone[i]+=v;}); measuredSeconds+=measured;
  }
  const coverage=measuredSeconds/totalSeconds;
  return coverage>=.8?{secondsByZone,measuredSeconds,coverage}:null;
}

function week(start:string,end:string,until:string,runs:readonly Timed<Run>[],cutoff:string,
  savedPlan:readonly Timed<Planned>[],preview?:Plan,verifiedZones?:VerifiedZoneInput) {
  const actual=empty(), planned=empty(), remaining=empty(), ids=new Set<string>();
  const byDay=new Map<string,Timed<Run>[]>();
  const actualRuns:Timed<Run>[]=[];
  for(const r of runs){
    if(ids.has(r.id)||!known(r,cutoff)||r.date<start||r.date>end||r.date>until||!validSeconds(r.seconds))continue;
    ids.add(r.id); actualRuns.push(r);
    byDay.set(r.date,[...(byDay.get(r.date)??[]),r]);
  }
  const savedByDay=new Map<string,Timed<Planned>[]>();
  for(const p of savedPlan){
    if(p.date<start||p.date>end||!known(p,cutoff))continue;
    savedByDay.set(p.date,[...(savedByDay.get(p.date)??[]),p]);
  }
  for(const r of actualRuns){
    // Unlike the live preview, a unique owner-authored plan may explain the session's intended
    // purpose, but only if known before that run's day. Do not assign retrospective or ambiguous changes.
    const candidates=(savedByDay.get(r.date)??[]).filter(p=>Date.parse(p.knownAt)<Date.parse(r.date+'T00:00:00'));
    const matched=byDay.get(r.date)?.length===1&&candidates.length===1&&runKind(candidates[0].kind)?candidates[0]:undefined;
    const intervals=r.intervals??[];
    const work=intervals.length&&intervals.every(validSeconds)?intervals.reduce((sum,n)=>sum+n,0):0;
    add(actual,matched?.kind??r.kind,r.seconds!,work);
  }
  for(const candidates of savedByDay.values()){
    const ordered=[...candidates].sort((a,b)=>Date.parse(b.knownAt)-Date.parse(a.knownAt));
    const s=ordered[0];
    if(ordered.length>1&&Date.parse(s.knownAt)===Date.parse(ordered[1].knownAt))continue;
    if(runKind(s.kind)&&validSeconds(s.seconds))add(planned,s.kind,s.seconds);
  }
  if(preview?.status!=='hold'&&preview){
    const plannedDates=new Set<string>();
    for(const s of preview.sessions){
      if(plannedDates.has(s.date)||s.date<start||s.date>end||s.date<until||
        byDay.has(s.date)||!runKind(s.kind)||!validSeconds(s.minutes*60))continue;
      plannedDates.add(s.date);
      add(remaining,s.kind,s.minutes*60,s.qualityMinutes*60);
    }
  }
  return {start,end,actual,planned,remaining,zones:measuredZones(actualRuns,actual.totalSeconds,verifiedZones)};
}

/** Whole-session purpose; saved plans and live preview are never merged with actual activity.
 * Without authorized measured inputs, zone data is explicitly unavailable. */
export function weeklyTrainingMix(plan:Plan,runs:readonly Timed<Run>[],savedPlan:readonly Timed<Planned>[]=[],verifiedZones?:VerifiedZoneInput) {
  const start=startOfWeek(plan.date);
  return {
    current:week(start,addDays(start,6),plan.date,runs,plan.asOf,savedPlan,plan,verifiedZones),
    previous:week(addDays(start,-7),addDays(start,-1),plan.date,runs,plan.asOf,savedPlan,undefined,verifiedZones),
  };
}
export type WeeklyMix=ReturnType<typeof weeklyTrainingMix>;

