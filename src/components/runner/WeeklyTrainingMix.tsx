import { useId, useState } from 'react';
import { formatDate } from '../../lib/format';
import type { WeeklyMix } from '../../../server/adaptiveCoach/weeklyTrainingMix';
import './weekly-training-mix.css';

const text={
  lt:{title:'Savaitės struktūra',current:'Ši savaitė',previous:'Praėjusi savaitė',actual:'Atlikta',remaining:'Liko plane',empty:'Nėra įrašų',
    easy:'Lengva / recovery',quality:'Tempo / intervalai',long:'Ilgasis',other:'Nepriskirta',duration:'min.',work:'Žinomos darbo atkarpos'},
  en:{title:'Weekly training mix',current:'This week',previous:'Last week',actual:'Completed',remaining:'Remaining plan',empty:'No activity logged',
    easy:'Easy / recovery',quality:'Tempo / intervals',long:'Long run',other:'Unclassified',duration:'min',work:'Known work intervals'},
};
const purposes=['easy','quality','long','other'] as const;
type Totals=WeeklyMix['current']['actual'];

function MixRow({total,label,lang,values}:{total:Totals;label:string;lang:'lt'|'en';values:typeof text.lt}){
  const number=new Intl.NumberFormat(lang,{maximumFractionDigits:1});
  const minutes=(seconds:number)=>number.format(seconds/60)+' '+values.duration;
  const entries=purposes.filter(p=>total.byPurpose[p]>0).map(p=>({p,seconds:total.byPurpose[p],percent:total.byPurpose[p]/total.totalSeconds*100}));
  return <div className="runn-mix__row">
    <div className="runn-mix__row-head"><strong>{label}</strong>{total.totalSeconds>0&&<strong>{minutes(total.totalSeconds)}</strong>}</div>
    {entries.length===0?<span className="runn-mix__muted">{values.empty}</span>:<>
      <div className="runn-mix__bar" aria-hidden="true">
        {entries.map(x=><span key={x.p} className={'runn-mix__'+x.p} style={{width:x.percent+'%'}}/>)}
      </div>
      <ul className="runn-mix__legend">
        {entries.map(x=><li key={x.p}><span className="runn-mix__label"><i className={'runn-mix__'+x.p} aria-hidden="true"/>{values[x.p]}</span>
          <strong>{x.percent<.1?'<' + number.format(.1):number.format(x.percent)}% · {minutes(x.seconds)}</strong></li>)}
      </ul>
      {total.knownWorkSeconds>0&&<div className="runn-mix__muted">{values.work} · {minutes(total.knownWorkSeconds)}</div>}
    </>}
  </div>;
}

export function WeeklyTrainingMix({mix,lang}:{mix:WeeklyMix;lang:'lt'|'en'}){
  const [selected,setSelected]=useState<keyof WeeklyMix>('current');
  const id=useId(),w=mix[selected],v=text[lang];
  const date=(day:string)=>formatDate(day,{month:'short',day:'numeric'});
  return <section className="runn-mix" aria-labelledby={id}>
    <div className="runn-mix__head"><div><h3 id={id}>{v.title}</h3>
      <span className="runn-mix__muted">{date(w.start)} – {date(w.end)}</span></div>
      <div className="runn-mix__period" role="group" aria-label={v.title}>{(['current','previous'] as const).map(key=>
        <button key={key} type="button" aria-pressed={selected===key} onClick={()=>setSelected(key)}>{v[key]}</button>)}</div>
    </div>
    <MixRow total={w.actual} label={v.actual} lang={lang} values={v}/>
    {w.remaining.totalSeconds>0&&<MixRow total={w.remaining} label={v.remaining} lang={lang} values={v}/>}
  </section>;
}
