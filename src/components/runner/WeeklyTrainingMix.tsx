import { useId, useState } from 'react';
import { formatDate } from '../../lib/format';
import type { WeeklyMix } from '../../../server/adaptiveCoach/weeklyTrainingMix';
import './weekly-training-mix.css';

const text={
  lt:{title:'Savaitės struktūra',current:'Ši savaitė',previous:'Praėjusi savaitė',actual:'Atlikta',remaining:'Liko plane',empty:'Nėra įrašų',
    easy:'Lengva / recovery',quality:'Tempo / intervalai',long:'Ilgasis',other:'Nepriskirta',duration:'min.',hour:'val.',sum:'Iš viso',projected:'Atlikta ir liko plane'},
  en:{title:'Weekly training mix',current:'This week',previous:'Last week',actual:'Completed',remaining:'Remaining plan',empty:'No activity logged',
    easy:'Easy / recovery',quality:'Tempo / intervals',long:'Long run',other:'Unclassified',duration:'min',hour:'h',sum:'Total',projected:'Completed and remaining plan'},
};
const purposes=['easy','quality','long','other'] as const;
type Totals=WeeklyMix['current']['actual'];

function formatWeeklyDuration(seconds:number,lang:'lt'|'en',labels:typeof text.lt,hasPlan:boolean):string {
  // The proposed workouts already have minute-precise durations. Reserve the
  // quarter-hour format for the quick summary of completed activity alone.
  const unit=hasPlan?1:15;
  if(seconds<unit*60)return '<'+unit+' '+labels.duration;
  const rounded=Math.round(seconds/(unit*60))*unit;
  const hours=Math.floor(rounded/60), minutes=rounded%60;
  const number=new Intl.NumberFormat(lang);
  const parts=[...(hours?[number.format(hours)+' '+labels.hour]:[]),
    ...(minutes?[number.format(minutes)+' '+labels.duration]:[])];
  return (rounded*60===seconds?'':'≈ ')+parts.join(' ');
}

function MixRow({total,label,lang,values}:{total:Totals;label:string;lang:'lt'|'en';values:typeof text.lt}){
  const number=new Intl.NumberFormat(lang,{maximumFractionDigits:1});
  const entries=purposes.filter(p=>total.byPurpose[p]>0).map(p=>({p,percent:total.byPurpose[p]/total.totalSeconds*100}));
  return <div className="runn-mix__row">
    <div className="runn-mix__row-head"><strong>{label}</strong></div>
    {entries.length===0?<span className="runn-mix__muted">{values.empty}</span>:<>
      <div className="runn-mix__bar" aria-hidden="true">
        {entries.map(x=><span key={x.p} className={'runn-mix__'+x.p} style={{width:x.percent+'%'}}/>)}
      </div>
      <ul className="runn-mix__legend">
        {entries.map(x=><li key={x.p}><span className="runn-mix__label"><i className={'runn-mix__'+x.p} aria-hidden="true"/>{values[x.p]}</span>
          <strong>{x.percent<.1?'<' + number.format(.1):number.format(x.percent)}%</strong></li>)}
      </ul>
    </>}
  </div>;
}

export function WeeklyTrainingMix({mix,lang}:{mix:WeeklyMix;lang:'lt'|'en'}){
  const [selected,setSelected]=useState<keyof WeeklyMix>('current');
  const id=useId(),w=mix[selected],v=text[lang];
  const total=w.actual.totalSeconds+w.remaining.totalSeconds;
  const date=(day:string)=>formatDate(day,{month:'short',day:'numeric'});
  return <section className="runn-mix" aria-labelledby={id}>
    <div className="runn-mix__head"><div><h3 id={id}>{v.title}</h3>
      <span className="runn-mix__muted">{date(w.start)} – {date(w.end)}</span></div>
      <div className="runn-mix__period" role="group" aria-label={v.title}>{(['current','previous'] as const).map(key=>
        <button key={key} type="button" aria-pressed={selected===key} onClick={()=>setSelected(key)}>{v[key]}</button>)}</div>
    </div>
    {total>0&&<div className="runn-mix__row-head"><strong>{formatWeeklyDuration(total,lang,v,w.remaining.totalSeconds>0)}</strong>
      <span className="runn-mix__muted">{w.remaining.totalSeconds>0?v.projected:v.sum}</span></div>}
    <MixRow total={w.actual} label={v.actual} lang={lang} values={v}/>
    {w.remaining.totalSeconds>0&&<MixRow total={w.remaining} label={v.remaining} lang={lang} values={v}/>}
  </section>;
}
