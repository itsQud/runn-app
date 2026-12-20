import { formatDate, formatDuration } from '../../lib/format';
import { InfoDetails } from '../VisualEvidence';
import type { DecisionObservation } from '../../../server/adaptiveCoach/decisionObservations';
import { btn } from '../styles';
import type { DecisionEntry } from '../../../server/adaptiveCoach/decisionJournal';

export type CoachJournal={enabledAt:string|null;entries:DecisionEntry[];observations?:DecisionObservation[]};
const language={
  lt:{
    title:'Trenerio sprendimų istorija',enable:'Įjungti istoriją',disable:'Išjungti ir ištrinti istoriją',
    consent:'Sutinku, kad RUNN saugotų paskutinius 24 reikšmingus mano treniruočių pasiūlymų pokyčius. Istoriją galiu išjungti ir ištrinti.',
    info:'Rodomi pasiūlymai, ne atliktos treniruotės. Istorija privati ir kaupiama tik nuo įjungimo dienos.',
    observation:'Pasiūlyta ir atlikta', suggested:'Pasiūlyta', actual:'Įrašyta', unknownKind:'Tipas nenurodytas',
    note:'Lyginama tos pačios dienos trukmė. Tai ne įrodymas, kad bėgimas atliktas pagal planą ar kad korekcija pagerino rezultatą.',
    state:{observed:'Yra įrašas','no-record':'Nėra įrašo','ambiguous':'Keli įrašai',pending:'Dar nevertinama','same-day-revision':'Pakeista tą pačią dieną'},
    before:'Ankstesnis išsaugotas pasiūlymas',after:'Naujas pasiūlymas',none:'Bėgimų nesiūlyta.',previousNone:'Ankstesnės versijos nėra.',
    changes:{first:'Istorijos pradžia',status:'Pasikeitė trenerio rekomendacija',phase:'Pasikeitė pasiruošimo etapas',guard:'Pasikeitė pristabdymo priežastis',schedule:'Reikšmingai pasikeitė siūlomos treniruotės','new-window':'Naujas savaitės laikotarpis'},
    triggers:{enabled:'Įjungus istoriją',run:'Po bėgimo įrašo','check-in':'Po savijautos įrašo',wellness:'Po atsistatymo įrašo',
      profile:'Po trenerio nustatymų pakeitimo','completed-race':'Po įvykusių varžybų įrašo',planned:'Po suplanuotos treniruotės įrašo'},
  },
  en:{
    title:'Coach decision history',enable:'Enable history',disable:'Disable and delete history',
    consent:'I agree to let RUNN keep the last 24 meaningful changes to my training suggestions. I can disable and delete this history.',
    info:'These are suggestions, not completed workouts. History is private and starts only when enabled.',
    observation:'Suggested and logged', suggested:'Suggested', actual:'Logged', unknownKind:'Type not recorded',
    note:'Compares duration for the same date. This is not proof that the workout followed the plan or that the change improved performance.',
    state:{observed:'Run logged','no-record':'No log','ambiguous':'Multiple logs',pending:'Not yet assessed','same-day-revision':'Changed on the day'},
    before:'Previous saved suggestion',after:'New suggestion',none:'No runs suggested.',previousNone:'No previous version is available.',
    changes:{first:'History started',status:'Coach recommendation changed',phase:'Training phase changed',guard:'Reason for holding changed',schedule:'Suggestions changed materially','new-window':'New weekly window'},
    triggers:{enabled:'After enabling history',run:'After a run entry','check-in':'After a check-in',wellness:'After a recovery entry',
      profile:'After updating coach settings','completed-race':'After logging a completed race',planned:'After logging a planned workout'},
  },
};
function ObservationRows({rows,l,item}:{rows:DecisionObservation[];l:typeof language.lt|typeof language.en;item:(k:string)=>string|null}){
  if(!rows.length)return null;
  return <section className="space-y-2 border-b border-outline-variant pb-3">
    <strong className="text-sm">{l.observation}</strong>
    <ul className="grid gap-2 sm:grid-cols-2">
      {rows.map(o=>{
        const suggested=formatDuration(o.suggested.seconds), actual=o.actual?formatDuration(o.actual.seconds):null;
        const max=Math.max(o.suggested.seconds,o.actual?.seconds??0);
        const bars=[{key:'suggested',label:l.suggested,time:suggested,type:item(o.suggested.kind)??o.suggested.kind,value:o.suggested.seconds,color:'var(--color-chart-planned)'},
          ...(o.actual?[{key:'actual',label:l.actual,time:actual,type:o.actual.kind?item(o.actual.kind)??o.actual.kind:l.unknownKind,value:o.actual.seconds,color:'var(--color-chart)'}]:[])];
        return <li key={o.date} className="min-w-0 space-y-2 rounded-xl border border-outline-variant bg-surface-container p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <time className="text-xs font-semibold" dateTime={o.date}>{formatDate(o.date)}</time>
            {o.status!=='observed'&&<small className="text-on-surface-variant">{l.state[o.status]}</small>}
          </div>
          <dl className="space-y-1.5">
            {bars.map(bar=><div key={bar.key} className="space-y-1">
              <div className="flex justify-between gap-2 text-xs"><dt>{bar.label} · {bar.type}</dt><dd className="font-semibold tabular-nums">{bar.time}</dd></div>
              {o.actual&&<div className="h-1.5 overflow-hidden rounded-full bg-surface-container-high" aria-hidden="true">
                <div className="h-full rounded-full" style={{width:100*bar.value/max+'%',background:bar.color}}/>
              </div>}
            </div>)}
          </dl>
        </li>;
      })}
    </ul>
  </section>;
}

export function CoachDecisionJournal({history,lt,busy,act,item}:{history:CoachJournal;lt:boolean;busy:boolean;act:(on:boolean)=>void;item:(k:string)=>string|null}){
  const l=language[lt?'lt':'en'];
  const details=(entry:DecisionEntry)=>{
    const rows=entry.plan.sessions;
    return <><p className="text-sm">{item(entry.plan.status)} · {item(entry.plan.phase)}</p>
      {rows.length?<ul className="space-y-1 text-sm">{rows.map(s=><li key={s.date}>
        {formatDate(s.date)} · {item(s.kind)??s.kind}{s.minutes>0?' · '+s.minutes+' min':''}
      </li>)}</ul>:<p className="text-sm">{l.none}</p>}</>;
  };
  return <details className="ritmas-editor">
    <summary className="font-semibold">{l.title}</summary>
    <div className="mt-3 space-y-3">
      <InfoDetails label={lt?'Apie sprendimų istoriją':'About decision history'}><p>{l.info}</p><p>{l.note}</p></InfoDetails>
      {history.enabledAt?<><button type="button" className={btn.secondary} disabled={busy} onClick={()=>act(false)}>{l.disable}</button>
        <ol className="space-y-2">{history.entries.map((entry,i)=>{
          const prev=history.entries[i+1];
          const rows=history.observations?.filter(o=>o.decisionAt===entry.at)??[];
          const compared=rows.filter(o=>o.status==='observed').length;
          return <li key={entry.at}><details className="ritmas-subdetails">
            <summary>{formatDate(entry.plan.date)} · {l.changes[entry.change]}{compared>0&&<span className="ms-2 rounded-full bg-surface-container-high px-2 py-1 text-xs">{l.actual}: {compared}</span>}</summary>
            <ObservationRows rows={rows} l={l} item={item}/>
            <InfoDetails label={lt?'Sprendimo detalės':'Decision details'}>
            <p className="text-sm">{l.triggers[entry.trigger]}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><strong>{l.before}</strong>{prev?details(prev):<p className="text-sm">{l.previousNone}</p>}</div>
              <div><strong>{l.after}</strong>{details(entry)}</div>
            </div>
            {entry.plan.reasons.length>0&&<ul className="mt-2 list-disc pl-5 text-xs">
              {entry.plan.reasons.flatMap(k=>{const reason=item(k);return reason?[<li key={k}>{reason}</li>]:[]})}
            </ul>}
            </InfoDetails>
          </details></li>;
        })}</ol>
      </>:<form className="space-y-2" onSubmit={e=>{e.preventDefault();act(true);}}>
        <label className="block text-sm"><input type="checkbox" required name="journalConsent"/> {l.consent}</label>
        <button type="submit" className={btn.secondary} disabled={busy}>{l.enable}</button>
      </form>}
    </div>
  </details>;
}
