import { useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import { useLang } from '../../i18n/i18n';
import { formatDate,formatDistance,formatDuration,formatPace } from '../../lib/format';
import { InfoDetails,MetricTile } from '../VisualEvidence';
import type { ownerSpeedProfile } from '../../../server/adaptiveCoach/speedProfile';

type Profile=ReturnType<typeof ownerSpeedProfile>;
const W=580,H=166,L=12,R=568,T=14,B=139;

export function SpeedProfilePanel({profile,critical}:{profile:Profile;critical:number|null}){
  const u=useMe().units, lt=useLang()==='lt';
  const label=(a:string,b:string)=>lt?a:b;
  const [picked,setPicked]=useState<string>();
  const {points,easy,configured}=profile;
  const key=(p:Profile['points'][number])=>[p.source,p.date,p.durationS,p.distanceM].join(':');
  const current=points.find(p=>key(p)===picked)??[...points].sort((a,b)=>b.date.localeCompare(a.date))[0];
  const minD=Math.min(...points.map(p=>p.durationS)),maxD=Math.max(...points.map(p=>p.durationS));
  const minP=Math.min(...points.map(p=>p.paceSPerKm)),maxP=Math.max(...points.map(p=>p.paceSPerKm));
  const x=(s:number)=>minD===maxD?(L+R)/2:L+(R-L)*(Math.log(s/minD)/Math.log(maxD/minD));
  const y=(s:number)=>minP===maxP?(T+B)/2:T+(B-T)*(s-minP)/(maxP-minP);
  const source=(value:'trial'|'finish')=>value==='trial'?label('Kontrolinis bėgimas','Time trial'):label('Patvirtintas finišas','Confirmed finish');
  const range=(fast:number,slow:number)=>formatPace(fast,u)+' – '+formatPace(slow,u);
  const vitals=(p:Profile['points'][number])=>[source(p.source),formatDate(p.date),formatDuration(p.durationS),formatDistance(p.distanceM,u),formatPace(p.paceSPerKm,u)].join(' · ');
  return <section className="space-y-3 rounded-xl border border-outline-variant bg-surface-container p-3 sm:p-4">
    <h4 className="font-headline text-lg">{label('Greičio profilis','Speed profile')}</h4>
    <dl className="grid gap-2 sm:grid-cols-3">
      <MetricTile label={label('Stebėtas lengvas tempas','Observed easy pace')} value={easy?range(easy.fastSPerKm,easy.slowSPerKm):'–'}
        extra={easy?easy.days+' '+label('bėgimo dienos','run days'):label('Trūksta įrašų','Insufficient observations')}/>
      {configured&&<MetricTile label={label('Tavo nustatyta lengvo tempo zona','Your configured easy zone')} value={range(configured.fastSPerKm,configured.slowSPerKm)}/>}
      {critical!==null&&<MetricTile label={label('Kritinio greičio įvertis','Critical-speed estimate')} value={formatPace(critical,u)}
        extra={label('Eksperimentinis · ne laktato slenkstis','Experimental · not lactate threshold')}/>}
    </dl>
    {points.length?<div className="space-y-2">
      <div className="flex flex-wrap gap-3 text-xs text-on-surface-variant">
        <span><span className="text-primary" aria-hidden="true">● </span>{source('finish')}</span>
        <span><span className="text-tertiary" aria-hidden="true">◆ </span>{source('trial')}</span>
      </div>
      <figure className="space-y-1">
        <figcaption className="flex justify-between gap-2 text-xs text-on-surface-variant">
          <span>{label('Tempas (greitesnis viršuje)','Pace (faster at top)')}</span><span>{formatPace(minP,u)}</span>
        </figcaption>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-h-56" role="img"
          aria-label={label('Faktinis tempas pagal trukmę. Duomenų taškai išvardyti žemiau.','Recorded pace by duration. Points are listed below.')}>
          {[T,(T+B)/2,B].map(v=><path key={v} d={`M${L} ${v}H${R}`} stroke="var(--color-outline-variant)" strokeDasharray="3 5"/>)}
          {points.map(p=>{
            const px=x(p.durationS),py=y(p.paceSPerKm),active=current!=null&&key(current)===key(p);
            return <g key={key(p)} onClick={()=>setPicked(key(p))} className="cursor-pointer">
              <title>{vitals(p)}</title>
              <circle cx={px} cy={py} r={13} fill="transparent"/>
              {active&&<circle cx={px} cy={py} r={11} fill="none" stroke="var(--color-on-surface)" strokeWidth="1.5"/>}
              {p.source==='trial'?<rect x={px-5} y={py-5} width="10" height="10" fill="var(--color-tertiary)" transform={`rotate(45 ${px} ${py})`}/>:
                <circle cx={px} cy={py} r={6} fill="var(--color-chart)"/>}
            </g>;
          })}
        </svg>
        <div className="flex justify-between gap-2 text-xs text-on-surface-variant" aria-hidden="true">
          <span>{formatDuration(minD)}</span><span>{label('Trukmė','Duration')}</span><span>{formatDuration(maxD)}</span>
        </div>
      </figure>
      {current&&<p className="rounded-lg bg-surface-container-high px-3 py-2 text-xs tabular-nums" aria-live="polite">{vitals(current)}</p>}
      <details className="text-xs">
        <summary className="cursor-pointer py-2 font-semibold">{label('Bėgimų taškai','Recorded points')} · {points.length}</summary>
        <ul className="space-y-1">{points.map(p=><li key={key(p)}><button type="button" aria-pressed={current!=null&&key(current)===key(p)}
          className="w-full rounded-lg border border-outline-variant px-2 py-2 text-left aria-pressed:bg-surface-container-high"
          onClick={()=>setPicked(key(p))}>{vitals(p)}</button></li>)}</ul>
      </details>
    </div>:<p className="text-xs text-on-surface-variant">{label('Nėra patvirtintų finišų ar tinkamų kontrolinių bėgimų.','No confirmed finishes or suitable time trials.')}</p>}
    <InfoDetails label={label('Tempo šaltiniai ir ribos','Pace sources and limits')}>
      <p>{label('Grafike tik užfiksuoti taškai. Trukmės skalė logaritminė; taškai nejungiami ir nėra prognozės. Finišai – iki 180 d., kontroliniai bėgimai – iki 42 d.',
        'Only recorded points are plotted. Duration uses a log scale; points are not joined and are not forecasts. Finishes: up to 180 days; trials: up to 42 days.')}</p>
      <p>{label('Stebėtas lengvas tempas – vidurinė pusė lengvų ar atsistatymo dienų tempų, iki 90 d. Sąlygos nesuvienodintos. Nekeičia plano ar tavo nustatytos zonos.',
        'Observed easy pace is the middle half of easy or recovery day paces over up to 90 days. Conditions are not adjusted. It does not change your plan or configured zone.')}</p>
      <p>{label('Laktato slenkstis neišmatuotas. Iš šių duomenų slenkstinio, tempo ar intervalų zonų nenustatome.',
        'Lactate threshold is not measured. These data do not establish threshold, tempo or interval zones.')}</p>
    </InfoDetails>
  </section>;
}
