import { useState } from 'react';
import { formatDistance, formatRaceTime } from '../../lib/format';
import { num } from '../../i18n/i18n';
import { addDays, daysBetween } from '../../../server/analytics/dates';
import { type assessmentTrends, summarizeTrend } from '../../../server/adaptiveCoach/assessmentTrends';

type Series=ReturnType<typeof assessmentTrends>['series'][number];
type Units=Parameters<typeof formatDistance>[1];
const captions:Record<Series['key'],readonly [string,string]>={
  aerobic:['Pulsas palyginamu tempu','HR at comparable pace'],
  recovery:['Pažymėtas nuovargis','Reported fatigue'],
  speed:['Tos pačios distancijos finišai','Same-distance finishes'],
  endurance:['Ilgiausias savaitės bėgimas','Longest recorded run per week'],
  loadTolerance:['Užfiksuota savaitės distancija','Recorded weekly distance'],
};
export function AssessmentTrend({series,through,period,lt,units}:{series:Series;through:string;period:number|null;lt:boolean;units:Units}){
  const [picked,setPicked]=useState<string|null>(null);
  const l=(a:string,b:string)=>lt?a:b;
  const first=period!=null?addDays(through,1-period):series.points[0]?.date??through;
  const points=series.points.filter(p=>p.date>=first&&p.date<=through);
  const {coverage,latest,delta}=summarizeTrend(points);
  const label=captions[series.key][lt?0:1]+(series.distanceM?' · '+formatDistance(series.distanceM,units):'');
  const val=(v:number)=>series.unit==='seconds'?formatRaceTime(v):series.unit==='metres'?formatDistance(v,units):
    series.unit==='bpm'?num(v,1)+' '+l('k./min.','bpm'):num(v,0)+'/5';
  const difference=(v:number)=>(v===0?'':v>0?'+':'−')+
    (series.unit==='fatigue'?num(Math.abs(v),0):val(Math.abs(v)));
  const selected=points.find(p=>p.date===picked)??latest;
  if(!latest||!selected)return <div className="mb-2 rounded-lg bg-surface-container-low px-2 py-1 text-xs text-on-surface-variant">
    {label} · {l('Nėra įrašų laikotarpiu','No observations in this period')}
  </div>;
  const vals=points.map(p=>p.value);
  const min=series.unit==='fatigue'?1:vals.reduce((m,x)=>Math.min(m,x),latest.value);
  const max=series.unit==='fatigue'?5:vals.reduce((m,x)=>Math.max(m,x),latest.value);
  const duration=Math.max(1,daysBetween(first,through));
  const graph=points.map(p=>({p,x:6+daysBetween(first,p.date)*188/duration,y:min===max?32:53-(p.value-min)*44/(max-min)}));
  return <div aria-label={label} className="mb-2 space-y-1 rounded-lg bg-surface-container-low p-2 text-xs">
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <b>{label}</b>
      <span className="tabular-nums">{coverage} {l('tašk.','pts')} · {val(latest.value)}</span>
    </div>
    <div className="flex items-stretch gap-1">
      <div className="flex shrink-0 flex-col justify-between py-1 text-[10px] tabular-nums text-on-surface-variant">
        <span>{val(max)}</span>{max!==min&&<span>{val(min)}</span>}
      </div>
      <svg viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true" className="h-14 min-w-0 flex-1 text-primary">
        <path d="M6 9h188M6 53h188" stroke="currentColor" strokeOpacity=".22" vectorEffect="non-scaling-stroke" fill="none" />
        {series.cadence==='week'&&graph.map((g,i)=>i>0&&daysBetween(graph[i-1].p.date,g.p.date)===7?
          <line key={'line-'+g.p.date} x1={graph[i-1].x} y1={graph[i-1].y} x2={g.x} y2={g.y} stroke="currentColor" vectorEffect="non-scaling-stroke"/>:null)}
        {graph.map(g=><circle key={g.p.date} cx={g.x} cy={g.y} r={g.p.date===selected.date?3.5:2.1} fill="currentColor"/>)}
      </svg>
    </div>
    <div className="flex flex-wrap justify-between gap-1 text-[10px] text-on-surface-variant"><span>{first}</span><span>{through}</span></div>
    {delta!=null&&<p className="tabular-nums">{l('Nuo pirmo iki paskutinio taško:','First to last:')} {difference(delta)}</p>}
    <label className="flex flex-wrap items-baseline justify-between gap-1">
      <span>{l('Matavimas','Observation')} <b>{val(selected.value)}</b></span>
      <select aria-label={label+' · '+l('data','date')} value={selected.date} onChange={e=>setPicked(e.currentTarget.value)}
        className="max-w-full rounded border border-outline-variant bg-surface-container px-1 py-1">
        {points.map(p=><option key={p.date} value={p.date}>{p.date} · {val(p.value)}</option>)}
      </select>
    </label>
  </div>;
}
