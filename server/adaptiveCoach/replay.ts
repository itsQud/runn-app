/** Deterministic walk-forward replay of separately authorized, versioned inputs. */
import { generateAdaptive, known, type Input } from './engine.ts';
export type ReplayData = Pick<Input, 'runs'|'wellness'|'checkIns'> & {
  profiles: Input['profile'][];
  goals: NonNullable<Input['goal']>[];
  completedRaces?:NonNullable<Input['completedRaces']>;
  // Availability requires event provenance too; never take today's calendar as known in the past.
  availability: {happenedAt:string;knownAt:string;date:string;status:'unavailable'|'low'}[];
};
export type Decision = {date:string;asOf:string};
const latest = <T extends { knownAt:string; happenedAt:string }>(records:T[], cutoff:string)=>{
  const present=records.filter(x=>known(x,cutoff));
  return present.sort((a,b)=>a.knownAt.localeCompare(b.knownAt)||a.happenedAt.localeCompare(b.happenedAt)).at(-1);
};
export function replay(data:ReplayData, decisions:Decision[]){
  return [...decisions].sort((a,b)=>a.asOf.localeCompare(b.asOf)).map(d=>{
    const p=latest(data.profiles,d.asOf);
    if(!p) return {decision:d,status:'no-profile' as const,plan:null};
    const availability=new Map<string,(typeof data.availability)[number]>();
    for(const a of [...data.availability].sort((x,y)=>x.knownAt.localeCompare(y.knownAt))) if(known(a,d.asOf))availability.set(a.date,a);
    const flags=[...availability.values()];
    return {decision:d,status:'generated' as const,plan:generateAdaptive({...d,profile:p,goal:latest(data.goals,d.asOf),
      runs:data.runs,wellness:data.wellness,checkIns:data.checkIns,completedRaces:data.completedRaces,
      blockedDays:flags.filter(a=>a.status==='unavailable').map(a=>a.date),reducedDays:flags.filter(a=>a.status==='low').map(a=>a.date)})};
  });
}

