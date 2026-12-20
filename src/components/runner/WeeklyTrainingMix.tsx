import { useId, useState } from 'react';
import { formatDate } from '../../lib/format';
import { exactShares } from '../../lib/weeklyMixShares';
import type { WeeklyMix } from '../../../server/adaptiveCoach/weeklyTrainingMix';
import './weekly-training-mix.css';

const text={
  lt:{title:'Savaitės struktūra',current:'Ši savaitė',previous:'Praėjusi savaitė',actual:'Atlikta',planned:'Išsaugotas planas',remaining:'Liko plane',empty:'Nėra įrašų',
    byPurpose:'Paskirtis',byZones:'Pulso zonos',insufficientZones:'Nepakanka pulso zonų duomenų',zone:'Zona',coverage:'Su pulso duomenimis',
    easy:'Lengva / recovery',quality:'Tempo / intervalai',long:'Ilgasis',other:'Nepriskirta',duration:'min.',hour:'val.'},
  en:{title:'Weekly training mix',current:'This week',previous:'Last week',actual:'Completed',planned:'Saved plan',remaining:'Remaining plan',empty:'No activity logged',
    byPurpose:'Purpose',byZones:'Heart-rate zones',insufficientZones:'Not enough heart-rate zone data',zone:'Zone',coverage:'With heart-rate data',
    easy:'Easy / recovery',quality:'Tempo / intervals',long:'Long run',other:'Unclassified',duration:'min',hour:'h'},
};
const purposes=['easy','quality','long','other'] as const;
const zoneColors=['zone1','zone2','zone3','zone4','zone5'] as const;
type Bucket = { label:string; seconds:number; color:string };

function formatWeeklyDuration(seconds:number,lang:'lt'|'en',labels:typeof text.lt):string {
  // Workout time is measured or planned, not a questionnaire bucket.
  if(seconds<60)return '<1 '+labels.duration;
  const rounded=Math.round(seconds/60);
  const hours=Math.floor(rounded/60), minutes=rounded%60;
  const number=new Intl.NumberFormat(lang);
  const parts=[...(hours?[number.format(hours)+' '+labels.hour]:[]),
    ...(minutes?[number.format(minutes)+' '+labels.duration]:[])];
  return (rounded*60===seconds?'':'≈ ')+parts.join(' ');
}

function MixBar({buckets,lang}:{buckets:Bucket[];lang:'lt'|'en'}){
  const number=new Intl.NumberFormat(lang,{maximumFractionDigits:1});
  const entries=buckets.filter(b=>b.seconds>0);
  const allSeconds=entries.reduce((s,b)=>s+b.seconds,0);
  const shares=exactShares(entries.map(b=>b.seconds));
  return <>
    <div className="runn-mix__bar" aria-hidden="true">
      {entries.map(b=><span key={b.color} className={'runn-mix__'+b.color} style={{width:b.seconds/allSeconds*100+'%'}}/>)}
    </div>
    <ul className="runn-mix__legend">
      {entries.map((b,i)=><li key={b.color}><span className="runn-mix__label"><i className={'runn-mix__'+b.color} aria-hidden="true"/>{b.label}</span>
        <strong>{number.format(shares[i])}%</strong></li>)}
    </ul>
  </>;
}

export function WeeklyTrainingMix({mix,lang}:{mix:WeeklyMix;lang:'lt'|'en'}){
  const [selected,setSelected]=useState<keyof WeeklyMix>('current');
  const [mode,setMode]=useState<'purpose'|'zones'>('purpose');
  const [source,setSource]=useState<'actual'|'planned'|'remaining'>('actual');
  const id=useId(),w=mix[selected],v=text[lang];
  const shown=mode==='zones'?'actual':source;
  const total=w[shown].totalSeconds;
  const date=(day:string)=>formatDate(day,{month:'short',day:'numeric'});
  const wholePercent=new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:0});
  return <section className="runn-mix" aria-labelledby={id}>
    <div className="runn-mix__head"><div><h3 id={id}>{v.title}</h3>
      <span className="runn-mix__muted">{date(w.start)} – {date(w.end)}</span></div>
      <div className="runn-mix__period" role="group" aria-label={v.title}>{(['current','previous'] as const).map(key=>
        <button key={key} type="button" aria-pressed={selected===key} onClick={()=>setSelected(key)}>{v[key]}</button>)}</div>
    </div>
    <div className="runn-mix__period" role="group" aria-label={v.byPurpose+' / '+v.byZones}>
      <button type="button" aria-pressed={mode==='purpose'} onClick={()=>setMode('purpose')}>{v.byPurpose}</button>
      <button type="button" aria-pressed={mode==='zones'} onClick={()=>setMode('zones')}>{v.byZones}</button>
    </div>
    {mode==='purpose'&&<div className="runn-mix__period" role="group" aria-label={v.actual+' / '+v.planned}>
      {(['actual','planned','remaining'] as const).map(key=><button key={key} type="button"
        aria-pressed={source===key} onClick={()=>setSource(key)}>{v[key]}</button>)}
    </div>}
    <div className="runn-mix__row" aria-live="polite">
      <div className="runn-mix__row-head"><strong>{v[shown]}</strong>
        {total>0&&<strong>{formatWeeklyDuration(total,lang,v)}</strong>}</div>
      {mode==='purpose'?total>0
        ?<MixBar lang={lang} buckets={purposes.map(p=>({label:v[p],seconds:w[shown].byPurpose[p],color:p}))}/>
        :<span className="runn-mix__muted">{v.empty}</span>
        :w.zones?<><MixBar lang={lang} buckets={zoneColors.map((color,i)=>({label:v.zone+' '+(i+1),seconds:w.zones!.secondsByZone[i],color}))}/>
          {w.zones.coverage<1&&<span className="runn-mix__muted">{v.coverage}: {wholePercent.format(w.zones.coverage)}</span>}</>
          :<span className="runn-mix__muted">{v.insufficientZones}</span>}
    </div>
  </section>;
}

