import { addDays, daysBetween, isDate, todayLocal } from '../analytics/dates.ts';
import { observedLoadBaseline } from './loadBaseline.ts';
import { known, type CheckIn, type Run, type Timed } from './engine.ts';

const validDay=(d:string)=>isDate(d)&&addDays(d,0)===d;
export const validBreakDays=(n:unknown):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=7&&n<=365;

/** Descriptive owner records and a bounded precaution. Gaps are not rest or lost fitness. */
export function returnContext(input:{date:string;asOf:string;runs:ReadonlyArray<Timed<Run>>;checkIns:ReadonlyArray<Timed<CheckIn>>}){
  const {date,asOf}=input;
  const runs=input.runs.filter(r=>known(r,asOf)&&validDay(r.date)&&r.date<=date&&
    typeof r.seconds==='number'&&Number.isFinite(r.seconds)&&r.seconds>0&&r.seconds<=64800&&
    (r.sources==null||r.sources.length===1&&r.sources[0]==='owner-manual'));
  const checkIns=input.checkIns.filter(c=>known(c,asOf)&&Number.isInteger(c.fatigue)&&c.fatigue>=1&&c.fatigue<=5)
    .sort((a,b)=>Date.parse(a.happenedAt)-Date.parse(b.happenedAt)||Date.parse(a.knownAt)-Date.parse(b.knownAt));
  const recent=new Map<string,(typeof checkIns)[number]>();
  for(const c of checkIns){
    const d=todayLocal(new Date(c.happenedAt));
    if(d>=addDays(date,-6)&&d<=date)recent.set(d,c);
  }
  const scores=[...recent.values()].map(c=>c.fatigue).sort((a,b)=>a-b);
  const median=scores.length>=3 ? (scores[(scores.length-1)>>1]+scores[scores.length>>1])/2 : null;
  const unique=[...new Map(runs.map(r=>[r.id,r])).values()];
  const duration=observedLoadBaseline(date,unique.map(r=>({date:r.date,seconds:r.seconds!,knownAt:r.knownAt})));
  const load={recent:duration.trend[0].minutes,typical:duration.reference.minutes?.typical??null,referenceWeeks:duration.reference.minutes?.weeks??0};
  const lastRun=runs.map(r=>r.date).sort().at(-1)??null;
  const lastRunDays=lastRun?daysBetween(lastRun,date):null;
  const reported=checkIns.findLast(c=>validBreakDays(c.breakDays)&&todayLocal(new Date(c.happenedAt))<=date);
  const reportedOn=reported?todayLocal(new Date(reported.happenedAt)):null;
  const elapsed=reportedOn?daysBetween(reportedOn,date):null;
  const settled=reportedOn?runs.filter(r=>r.date>reportedOn&&r.date<date&&
    (r.kind==='easy'||r.kind==='recovery')&&r.hard!==true&&r.perceivedActual!=='hard'&&(r.rpe??0)<6):[];
  const easyDays=new Set(settled.map(r=>r.date)).size;
  const active=elapsed!==null&&elapsed>=0&&elapsed<14&&(elapsed<7||easyDays<2);
  return {version:'coach-return-0.1.0' as const,
    load,fatigue:{median,samples:scores.length,high:scores.filter(n=>n>=4).length},
    lastRun, lastRunDays, noRecentLogs:lastRunDays!==null&&lastRunDays>=10,
    confirmed:reportedOn&&elapsed!==null&&elapsed<14?{date:reportedOn,days:reported!.breakDays!,active,observedEasyDays:easyDays}:null,
  };
}
