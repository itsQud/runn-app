import { formatDate } from '../../lib/format';
import { btn } from '../styles';
import type { DecisionEntry } from '../../../server/adaptiveCoach/decisionJournal';

export type CoachJournal={enabledAt:string|null;entries:DecisionEntry[]};
const language={
  lt:{
    title:'Trenerio sprendimų istorija',enable:'Įjungti istoriją',disable:'Išjungti ir ištrinti istoriją',
    consent:'Sutinku, kad RUNN saugotų paskutinius 24 reikšmingus mano treniruočių pasiūlymų pokyčius. Istoriją galiu išjungti ir ištrinti.',
    info:'Rodomi pasiūlymai, ne atliktos treniruotės. Istorija privati ir kaupiama tik nuo įjungimo dienos.',
    before:'Ankstesnis išsaugotas pasiūlymas',after:'Naujas pasiūlymas',none:'Bėgimų nesiūlyta.',previousNone:'Ankstesnės versijos nėra.',
    changes:{first:'Istorijos pradžia',status:'Pasikeitė trenerio rekomendacija',phase:'Pasikeitė pasiruošimo etapas',guard:'Pasikeitė pristabdymo priežastis',schedule:'Reikšmingai pasikeitė siūlomos treniruotės','new-window':'Naujas savaitės laikotarpis'},
    triggers:{enabled:'Įjungus istoriją',run:'Po bėgimo įrašo','check-in':'Po savijautos įrašo',wellness:'Po atsistatymo įrašo',
      profile:'Po trenerio nustatymų pakeitimo','completed-race':'Po įvykusių varžybų įrašo',planned:'Po suplanuotos treniruotės įrašo'},
  },
  en:{
    title:'Coach decision history',enable:'Enable history',disable:'Disable and delete history',
    consent:'I agree to let RUNN keep the last 24 meaningful changes to my training suggestions. I can disable and delete this history.',
    info:'These are suggestions, not completed workouts. History is private and starts only when enabled.',
    before:'Previous saved suggestion',after:'New suggestion',none:'No runs suggested.',previousNone:'No previous version is available.',
    changes:{first:'History started',status:'Coach recommendation changed',phase:'Training phase changed',guard:'Reason for holding changed',schedule:'Suggestions changed materially','new-window':'New weekly window'},
    triggers:{enabled:'After enabling history',run:'After a run entry','check-in':'After a check-in',wellness:'After a recovery entry',
      profile:'After updating coach settings','completed-race':'After logging a completed race',planned:'After logging a planned workout'},
  },
};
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
      <p className="text-sm text-on-surface-variant">{l.info}</p>
      {history.enabledAt?<><button type="button" className={btn.secondary} disabled={busy} onClick={()=>act(false)}>{l.disable}</button>
        <ol className="space-y-2">{history.entries.map((entry,i)=>{
          const prev=history.entries[i+1];
          return <li key={entry.at}><details className="ritmas-subdetails">
            <summary>{formatDate(entry.plan.date)} · {l.changes[entry.change]}</summary>
            <p className="text-sm">{l.triggers[entry.trigger]}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><strong>{l.before}</strong>{prev?details(prev):<p className="text-sm">{l.previousNone}</p>}</div>
              <div><strong>{l.after}</strong>{details(entry)}</div>
            </div>
            {entry.plan.reasons.length>0&&<ul className="mt-2 list-disc pl-5 text-xs">
              {entry.plan.reasons.flatMap(k=>{const reason=item(k);return reason?[<li key={k}>{reason}</li>]:[]})}
            </ul>}
          </details></li>;
        })}</ol>
      </>:<form className="space-y-2" onSubmit={e=>{e.preventDefault();act(true);}}>
        <label className="block text-sm"><input type="checkbox" required name="journalConsent"/> {l.consent}</label>
        <button type="submit" className={btn.secondary} disabled={busy}>{l.enable}</button>
      </form>}
    </div>
  </details>;
}
