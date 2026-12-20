import { addDays } from '../analytics/dates.ts';
import type { Plan, Session } from './engine.ts';

export const DECISION_HISTORY_LIMIT=24;
type JournalSession=Pick<Session,'date'|'kind'|'minutes'|'qualityMinutes'>;
export type DecisionSnapshot={
  asOf:string; date:string; version:string; status:Plan['status']; phase:Plan['phase'];
  reasons:string[]; sessions:JournalSession[];
};
export type DecisionChange='first'|'status'|'phase'|'guard'|'schedule'|'new-window';
export type DecisionTrigger='enabled'|'run'|'check-in'|'wellness'|'profile'|'completed-race'|'planned';
export type DecisionEntry={at:string;trigger:DecisionTrigger;change:DecisionChange;plan:DecisionSnapshot};

export function snapshotDecision(p:Plan):DecisionSnapshot {
  // Deliberately omit paces, heart rate, symptoms, sensor values, raw logs and any owner identifier.
  const ignored=new Set(['limited-wellness','threshold-guardrail']);
  return {asOf:p.asOf,date:p.date,version:p.version,status:p.status,phase:p.phase,
    reasons:[...new Set(p.reasons.filter(r=>!ignored.has(r)))],
    sessions:p.sessions.filter(s=>s.minutes>0||s.kind==='race_review')
      .map(({date,kind,minutes,qualityMinutes})=>({date,kind,minutes,qualityMinutes}))};
}

export function significantDecision(before:DecisionSnapshot|undefined, after:DecisionSnapshot):DecisionChange|null {
  if(!before)return 'first';
  if(after.asOf<=before.asOf||after.date<before.date)return null;
  if(before.status!==after.status)return 'status';
  if(before.phase!==after.phase)return 'phase';
  const safety=['urgent-symptoms','pain-hold','post-race-protection','post-race-checkin'];
  if(safety.some(k=>before.reasons.includes(k)!==after.reasons.includes(k)))return 'guard';
  // Exclude the current day: logging a completed session, or moving to the next
  // day, should not look like cancellation by the coach.
  const end=addDays(before.date,6);
  const started=addDays(after.date,1);
  const shared=new Set([...before.sessions,...after.sessions].map(s=>s.date).filter(d=>d>=started&&d<=end));
  if (end<started) {
    // At most after completely disjoint windows; no repeat unchanging holds.
    return before.sessions.length||after.sessions.length?'new-window':null;
  }
  let durationChange=0;
  for(const date of shared) {
    const a=before.sessions.find(s=>s.date===date);
    const b=after.sessions.find(s=>s.date===date);
    if(!a||!b||a.kind!==b.kind||(a.qualityMinutes===0)!==(b.qualityMinutes===0))return 'schedule';
    if(Math.abs(a.qualityMinutes-b.qualityMinutes)>=5)return 'schedule';
    const delta=Math.abs(a.minutes-b.minutes);
    if(delta>=10)return 'schedule';
    durationChange+=delta;
  }
  return durationChange>=15?'schedule':null;
}
