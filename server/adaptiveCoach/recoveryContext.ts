import { addDays } from '../analytics/dates.ts';
import type { Timed, Wellness } from './engine.ts';

const channels=[
  ['hrvMs','hrv','low',.8],
  ['restingHr','restingHr','high',1.12],
  ['sleepS','sleep','low',.8],
] as const;
type Signal=typeof channels[number][1];
type Reading={
  signal:Signal;status:'insufficient'|'usual-side'|'deviation';
  baselineSamples:number;current:number|null;baseline:number|null;
  recentEvaluatedDays:number;recentDeviationDays:number;
};
const rounded=(x:number)=>Math.round(x*10)/10;
const adequate=(x:number|undefined):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const median=(x:number[])=>{const s=[...x].sort((a,b)=>a-b);return (s[(s.length-1)>>1]+s[s.length>>1])/2;};

/** Uses only the engine's already as-of filtered, one-reading-per-source/day inputs. */
export function recoveryContext(w:Timed<Wellness>[],date:string) {
  // Preserve the existing weekly decision's freshness and rolling baseline rules.
  const newest=w.filter(x=>x.date>=addDays(date,-1)&&x.date<=date)
    .sort((a,b)=>a.date.localeCompare(b.date)||a.knownAt.localeCompare(b.knownAt)).at(-1);
  const from=addDays(date,-35);
  const comparable=newest?w.filter(x=>x.source===newest.source&&x.date>=from&&x.date<=newest.date):[];
  let available=0,bad=0;
  const readings:Reading[]=channels.map(([field,signal,direction,factor])=>{
    function evaluate(sample:Timed<Wellness>) {
      const earlier=comparable.filter(x=>x.date<sample.date).map(x=>x[field]).filter(adequate);
      const current=sample[field];
      const baseline=earlier.length>=14?median(earlier):null;
      const isDeviation=adequate(current)&&baseline!==null?(direction==='low'?current<baseline*factor:current>baseline*factor):null;
      return {current:adequate(current)?current:null,baseline,baselineSamples:earlier.length,isDeviation};
    }
    const current=newest?evaluate(newest):null;
    const history=comparable.filter(x=>x.date>=addDays(date,-6)).map(evaluate).filter(x=>x.isDeviation!==null);
    if(current?.isDeviation!=null){available++;if(current.isDeviation)bad++;}
    const scale=signal==='sleep'?60:1;
    return {signal,status:current?.isDeviation==null?'insufficient':current.isDeviation?'deviation':'usual-side',
      baselineSamples:current?.baselineSamples??0,
      current:current?.current==null?null:rounded(current.current/scale),
      baseline:current?.baseline==null?null:rounded(current.baseline/scale),
      recentEvaluatedDays:history.length,recentDeviationDays:history.filter(x=>x.isDeviation).length};
  });
  return {version:'recovery-context-0.1.0' as const,available,bad,latestDate:newest?.date??null,readings};
}
