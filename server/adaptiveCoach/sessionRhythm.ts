import { addDays, daysBetween } from '../analytics/dates.ts';
import type { Run } from './engine.ts';
import type { FocusBlock } from './specificity.ts';

const exertionReportedHigh = (r: Run) =>
  r.hard === true || r.perceivedActual === 'hard' || (r.rpe !== undefined && r.rpe >= 7 && r.rpe <= 10);

export function isDemanding(r: Run): boolean {
  if (exertionReportedHigh(r) || r.kind === 'tempo' || r.kind === 'intervals') return true;
  // Brief strides inside an otherwise easy run are not a full quality workout.
  // This is a conservative scheduling signal, not a reconstruction of intensity.
  const work = r.intervals?.filter(n=>Number.isFinite(n)&&n>0) ?? [];
  return work.some(n=>n>=120) || work.reduce((s,n)=>s+n,0)>=360;
}

type Comparable = { date: string; reps: number; work: number; total: number };
export type FamiliarDose = { reps: number; work: number; repeated: boolean; totalMinutes: number };

/** Call only with unique, timestamp-visible, completed workouts. Never infer
 * work durations or positive response from GPS pace, a proposed plan, or missing RPE. */
export function familiarDose(runs: readonly Run[], date: string, kind: FocusBlock['kind']|'long'): FamiliarDose|undefined {
  const relevant=runs.filter(r=>r.date<date&&r.date>=addDays(date,-28));
  const counts=new Map<string,number>();
  for (const r of relevant) counts.set(r.date,(counts.get(r.date)??0)+1);
  const same=relevant.filter(r=>r.kind===kind).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
  const completed=(r:Run):Comparable|undefined=>{
    if(counts.get(r.date)!==1||exertionReportedHigh(r)||r.rpe===undefined||!Number.isFinite(r.rpe)||r.rpe<1||
      r.seconds===undefined||!Number.isFinite(r.seconds)||r.seconds>18*3600) return undefined;
    const steps=r.intervals;
    if(!steps||steps.length>12||steps.length<1||steps.some(n=>!Number.isFinite(n)||n<60||n>1800))return undefined;
    const min=Math.min(...steps), max=Math.max(...steps);
    if(max>min*1.25||steps.reduce((s,n)=>s+n,0)+1200>r.seconds) return undefined;
    return {date:r.date,reps:steps.length,work:Math.floor(min/60),total:Math.floor(r.seconds/60)};
  };
  if(!same[0]||same[0].date<addDays(date,-14))return undefined;
  const last=completed(same[0]);
  if(!last)return undefined;
  const before=same[1]&&completed(same[1]);
  const repeat=before&&daysBetween(before.date,last.date)>=4&&before.reps===last.reps&&
    Math.abs(before.work-last.work)<=1&&Math.min(before.work,last.work)>=.8*Math.max(before.work,last.work);
  return repeat ? {reps:last.reps,work:Math.min(last.work,before.work),repeated:true,totalMinutes:Math.min(last.total,before.total)}
    : {reps:last.reps,work:last.work,repeated:false,totalMinutes:last.total};
}

export function calibrateBlock(template: FocusBlock, dose: FamiliarDose|undefined, allowBuild: boolean) {
  if(!dose)return {...template,increasesWork:false};
  const reps=Math.min(template.reps,dose.reps);
  const work=Math.min(template.work,dose.work);
  // Progress only one lever; count OR duration, never effort or both.
  // Limit either form to at most two additional total work minutes.
  const mayExtend=allowBuild&&dose.repeated&&reps===dose.reps&&work===dose.work;
  const addRep=mayExtend&&template.reps>reps&&work<=2;
  const addMinute=mayExtend&&!addRep&&reps<=2&&template.work>work;
  return {...template,reps:reps+Number(addRep),work:work+Number(addMinute),increasesWork:addRep||addMinute};
}
