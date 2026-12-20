import { addDays, isDate } from '../analytics/dates.ts';
import { known, type Run, type Timed } from './engine.ts';
import type { DecisionEntry } from './decisionJournal.ts';

export type DecisionObservation = {
  decisionAt: string;
  date: string;
  status: 'observed' | 'no-record' | 'ambiguous' | 'pending' | 'same-day-revision';
  suggested: { kind: string; seconds: number };
  actual: null | { kind: Run['kind'] | null; seconds: number };
};

const day = (s: string) => isDate(s) && addDays(s,0) === s;
type Journal={enabledAt:string|null;entries:ReadonlyArray<DecisionEntry>};

/** Tie a later owner log only to a previously saved suggestion. Never rewrite a journal or grade a workout. */
export function decisionObservations(journal: Journal, runs: ReadonlyArray<Timed<Run>>, date: string, asOf:string): DecisionObservation[] {
  const cutoff=Date.parse(asOf);
  const grant=Date.parse(journal.enabledAt??'');
  if(!day(date)||!Number.isFinite(cutoff)||!Number.isFinite(grant)||grant>cutoff)return [];
  const entries=journal.entries.filter(e=>day(e.plan.date)&&e.plan.date<=date&&
    e.at===e.plan.asOf&&Date.parse(e.at)>=grant&&Date.parse(e.at)<=cutoff)
    .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  const training=runs.filter(r=>known(r,asOf)&&day(r.date)&&r.date<date&&
    (r.sources==null||r.sources.length===1&&r.sources[0]==='owner-manual'));
  const byDay=new Map<string,Map<string,Timed<Run>>>();
  for(const run of training){
    const same=byDay.get(run.date)??new Map();
    const previous=same.get(run.id);
    // Keep an ambiguous repeated identity ambiguous if it disagrees.
    if(!previous||previous===run)same.set(run.id,run);
    else if(previous.seconds!==run.seconds||previous.kind!==run.kind||previous.happenedAt!==run.happenedAt)
      same.set(run.id+':duplicate',run);
    byDay.set(run.date,same);
  }
  const ends=entries.map(e=>addDays(e.plan.date,6));
  const futureDays=new Set<string>();
  for(const e of entries)for(const s of e.plan.sessions)
    if(day(s.date)&&s.date>e.plan.date&&s.date<=addDays(e.plan.date,6)&&
      ['run_walk','easy','long','tempo','intervals'].includes(s.kind)&&Number.isFinite(s.minutes)&&s.minutes>0&&s.minutes<=180)
      futureDays.add(s.date);
  return [...futureDays].sort().reverse().flatMap((d):DecisionObservation[]=>{
    const i=entries.findIndex((e,j)=>e.plan.date<d&&d<=ends[j]);
    if(i===-1)return [];
    const e=entries[i];
    const suggested=e.plan.sessions.find(s=>s.date===d);
    // If a later saved snapshot covering the day removed a running proposal,
    // the earlier proposal cannot be used to judge missing or actual activity.
    if(!suggested||!['run_walk','easy','long','tempo','intervals'].includes(suggested.kind)||
      !Number.isFinite(suggested.minutes)||suggested.minutes<=0||suggested.minutes>180)return [];
    const row={decisionAt:e.at,date:d,suggested:{kind:suggested.kind,seconds:suggested.minutes*60}};
    if(d>=date)return [{...row,status:'pending',actual:null}];
    const actual=[...(byDay.get(d)?.values()??[])].filter(r=>Date.parse(r.happenedAt)>Date.parse(e.at));
    const recorded=actual.length===1 ? Date.parse(actual[0].knownAt) : Infinity;
    // A revision made after the unique run was already logged could not have
    // governed that run. Before receipt, a day-only record cannot order the two.
    const next=entries.slice(0,i).find(x=>x.plan.date===d&&Date.parse(x.at)<recorded);
    const revised=next?.plan.sessions.find(s=>s.date===d);
    if(next&&(!revised||revised.kind!==suggested.kind||revised.minutes!==suggested.minutes||
      revised.qualityMinutes!==suggested.qualityMinutes))return [{...row,status:'same-day-revision',actual:null}];
    if(actual.length!==1)return [{...row,status:actual.length?'ambiguous':'no-record',actual:null}];
    const r=actual[0], seconds=r.seconds;
    if(typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<=0||seconds>64800)
      return [{...row,status:'no-record',actual:null}];
    return [{...row,status:'observed',actual:{kind:r.kind??null,seconds}}];
  });
}
