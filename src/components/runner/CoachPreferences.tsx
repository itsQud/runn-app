import { useState, type FormEvent } from 'react';
import { api, errorText } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { getLang, t } from '../../i18n/i18n';
import { ErrorNote, Loading, Modal } from '../ui';
import { btn, inputClass } from '../styles';
import type { CoachData } from './AdaptiveCoach';
import { href } from '../../router';

/** Edits existing consented preferences only; never opts a runner into new sources. */
export function CoachPreferences({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const read = useApi<CoachData>('/api/adaptive-coach');
  const lt = getLang() === 'lt';
  return <Modal title={lt ? 'Igno plano nustatymai' : 'Igno planas settings'} onClose={onClose}>
    <ErrorNote message={read.error} onRetry={read.reload}/>
    {!read.data ? <Loading/> : read.data.profile?.importedHistoryConsent === true ?
      <PreferencesForm data={read.data} onSaved={onSaved} onClose={onClose}/> :
      <a href={href.adaptiveCoach} onClick={onClose} className={btn.primary}>{lt ? 'Užpildyti plano nustatymus' : 'Fill in plan settings'}</a>}
  </Modal>;
}
function PreferencesForm({data,onSaved,onClose}:{data:CoachData;onSaved:()=>void;onClose:()=>void}) {
  const p=data.profile!;
  const lt=getLang()==='lt', l=(a:string,b:string)=>lt?a:b;
  const [days,setDays]=useState(p.runWeekdays??p.minutesByDay.flatMap((m,i)=>m>=10?[i]:[]));
  const [minutes,setMinutes]=useState(p.minutesByDay);
  const [count,setCount]=useState(String(p.sessionsPerWeekOptions?.[0]??''));
  const [long,setLong]=useState(String(p.longRunDays?.[0]??''));
  const [countChanged,setCountChanged]=useState(false),[longChanged,setLongChanged]=useState(false);
  const [fatigue,setFatigue]=useState('');
  const [pain,setPain]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState<string>();
  const labels=lt?['Pr','An','Tr','Kt','Pn','Št','Sk']:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  async function submit(e:FormEvent){
    e.preventDefault();setError(undefined);
    if(!days.length||days.some(d=>minutes[d]<10)||count&&Number(count)>days.length){setError(l('Patikrink dienas ir treniruočių dažnį.','Check your days and training frequency.'));return;}
    if(Boolean(fatigue)!==Boolean(pain)){setError(l('Pažymėk ir nuovargį, ir skausmą.','Select both fatigue and pain.'));return;}
    setBusy(true);
    try {
      // Explicit allowlist matches the server's strict profile schema.
      await api('/api/adaptive-coach/profile',{method:'PUT',json:{
        consent:true, importedHistoryConsent:p.importedHistoryConsent,useGpsRecordings:p.useGpsRecordings,
        age:p.age,experienceMonths:p.experienceMonths,pastInjury:p.pastInjury,method:p.method,focus:p.focus,
        maxHr:p.maxHr,maxHrSource:p.maxHrSource,easyPace:p.easyPace,easyHr:p.easyHr,
        runWeekdays:days,minutesByDay:minutes.map((m,i)=>days.includes(i)?m:0),
        sessionsPerWeekOptions:countChanged&&count?[Number(count)]:p.sessionsPerWeekOptions,
        longRunDays:longChanged?(long!==''?[Number(long)]:[]):p.longRunDays?.filter(d=>days.includes(d)),
      }});
      if(fatigue&&pain) await api('/api/adaptive-coach/check-in',{method:'POST',json:{fatigue:Number(fatigue),pain}});
      onSaved();onClose();
    } catch(e){setError(errorText(e));onSaved();} finally{setBusy(false);}
  }
  return <form onSubmit={submit} className="space-y-5">
    <ErrorNote message={error}/>
    <fieldset><legend className="mb-2">{l('Treniruočių dienos','Training days')}</legend><div className="center-day-choices">{labels.map((label,i)=><button key={i} type="button" aria-pressed={days.includes(i)} onClick={()=>{
      setDays(d=>d.includes(i)?d.filter(x=>x!==i):[...d,i].sort());
      if(String(i)===long){setLong('');setLongChanged(true);}
    }}>{label}</button>)}</div></fieldset>
    {<details className="space-y-2" open={days.some(d=>minutes[d]<10)||undefined}><summary>{l('Turimas laikas','Available time')}</summary>{days.map(d=><label key={d}>{labels[d]} · {l('Turimas laikas (min.)','Available time (min)')}<input className={inputClass} type="number" min="10" max="180" required value={minutes[d]||''} onChange={e=>setMinutes(ms=>ms.map((m,i)=>i===d?Number(e.target.value):m))}/></label>)}</details>}
    <label className="block">{l('Treniruočių per savaitę','Runs per week')}<select className={inputClass} value={count} onChange={e=>{setCount(e.target.value);setCountChanged(true)}}><option value="">{l('Pagal profilį','From profile')}</option>{[2,3,4,5,6,7].map(n=><option key={n} disabled={n>days.length}>{n}</option>)}</select></label>
    <label className="block">{l('Ilgo bėgimo diena','Long-run day')}<select className={inputClass} value={long} onChange={e=>{setLong(e.target.value);setLongChanged(true)}}><option value="">{l('Be pasirinkimo','No preference')}</option>{days.map(d=><option key={d} value={d}>{labels[d]}</option>)}</select></label>
    <div className="center-grid"><label>{l('Nuovargis šiandien','Fatigue today')}<select className={inputClass} value={fatigue} onChange={e=>setFatigue(e.target.value)}><option value="">{l('Nekeisti','Keep unchanged')}</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label>
    <label>{l('Skausmas','Pain')}<select className={inputClass} value={pain} onChange={e=>setPain(e.target.value)}><option value="">{l('Nekeisti','Keep unchanged')}</option>{[['none','Nėra','None'],['mild','Nedidelis','Mild'],['worsening','Stiprėja','Worsening'],['gait','Keičia žingsnį','Changes gait'],['urgent','Krūtinės skausmas / alpimas / stiprus dusulys','Chest pain / fainting / severe breathlessness']].map(([v,a,b])=><option key={v} value={v}>{l(a,b)}</option>)}</select></label></div>
    {pain==='urgent'&&<p role="alert" className="text-error">{l('Nesitreniruok. Jei simptomai jaučiami dabar, kreipkis skubios pagalbos.','Do not train. If symptoms are present now, seek urgent help.')}</p>}
    <p className="text-sm text-on-surface-variant">{l('Atnaujinamas pasiūlymas. Išsaugotas kalendorius lieka, kol patvirtinsi pakeitimą.','Updates your proposal. Saved calendar workouts remain until you confirm a replacement.')}</p>
    <button className={btn.primary} disabled={busy}>{busy?t('Saving…'):l('Atnaujinti rekomendacijas','Update recommendations')}</button>
  </form>;
}
