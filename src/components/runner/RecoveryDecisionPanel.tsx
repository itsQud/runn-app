import { formatDate } from '../../lib/format';
import { num } from '../../i18n/i18n';
import type { recoveryContext } from '../../../server/adaptiveCoach/recoveryContext';

export type RecoveryEvidence=ReturnType<typeof recoveryContext>;
type Decision='hold'|'reduced'|'conservative'|'normal';
const names={
  hrv:['Pulso variabilumas (HRV)','Heart-rate variability (HRV)'],
  restingHr:['Ramybės pulsas','Resting heart rate'],
  sleep:['Miego trukmė','Sleep duration'],
};
const statusTitle:Record<Decision,[string,string]>={
  hold:['Pasiūlymai sustabdyti','Suggestions on hold'],
  reduced:['Siūlomas mažesnis krūvis','Lower load suggested'],
  conservative:['Siūlomas atsargesnis planas','More conservative plan suggested'],
  normal:['Įprastas planavimo režimas','Usual planning mode'],
};
const decisionKeys=['urgent-symptoms','pain-hold','adult-scope','post-race-protection','post-race-checkin','post-race-rest',
  'pain-reduce','fatigue-reduce','distance-and-effort','effort-and-recovery','recovery-signals','single-recovery-signal',
  'missing-checkin','history-calibration','limited-history','injury-history','first-week-calibration'];

export function RecoveryDecisionPanel({evidence,reasons,status,lt,reasonLabel}:{
  evidence:RecoveryEvidence;reasons:string[];status:string;lt:boolean;reasonLabel:(k:string)=>string|null;
}) {
  const idx=lt?0:1, label=(a:string,b:string)=>lt?a:b;
  const actualReasons=decisionKeys.filter(k=>reasons.includes(k)).map(reasonLabel).filter(Boolean);
  return <details className="ritmas-editor">
    <summary className="font-semibold">{label('Atsistatymas ir trenerio sprendimas','Recovery and coach decision')}</summary>
    <div className="mt-3 space-y-3">
      <p className="font-semibold">{statusTitle[status as Decision]?.[idx]}</p>
      {actualReasons.length>0&&<ul className="list-disc space-y-1 pl-5 text-sm">{actualReasons.map(r=><li key={r}>{r}</li>)}</ul>}
      {evidence.latestDate?<p className="text-sm">{label('Naujausias įrašas:','Latest reading:')} {formatDate(evidence.latestDate)} · {evidence.available>0?`${evidence.bad}/${evidence.available} ${label('palyginamų rodiklių nukrypo','comparable signals deviated')}`:label('atskaitai dar trūksta matavimų','not enough readings for a reference')}</p>:
        <p className="text-sm">{label('Nėra šios arba vakarykštės dienos palyginimui tinkamų matavimų.','No fresh readings today or yesterday.')}</p>}
      <dl className="space-y-2 text-sm">{evidence.readings.map(r=>{
        const suffix=r.signal==='sleep'?'min':r.signal==='hrv'?'ms':label('k./min.','bpm');
        return <div key={r.signal} className="rounded-lg border border-outline-variant p-2.5">
          <dt className="font-semibold">{names[r.signal][idx]}</dt>
          {r.status==='insufficient'?<dd>{label('Palyginimui trūksta duomenų.','Insufficient comparable data.')}</dd>:
            <dd>{num(r.current!,1)} {suffix} · {label('asmeninė mediana','personal median')} {num(r.baseline!,1)} {suffix} · {r.status==='deviation'?label('nukrypimas','deviation'):label('nukrypimo nežymėta','not flagged')}</dd>}
          {r.recentEvaluatedDays>0&&<dd className="text-xs text-on-surface-variant">
            {label('Per 7 d. nukrypo:','Flagged in 7 days:')} {r.recentDeviationDays}/{r.recentEvaluatedDays} {label('vertintų dienų','assessed days')}
          </dd>}
        </div>;
      })}</dl>
      <p className="text-xs text-on-surface-variant">{label(
        'Lyginami tos pačios matavimo tvarkos įrašai. Pulso rodikliai gali būti susiję. Pavienis nukrypimas nėra diagnozė; neįrašytos dienos nevertinamos.',
        'Only readings from the same measuring protocol are compared. Heart-rate metrics can be related. An isolated deviation is not a diagnosis; unrecorded days are not assessed.')}</p>
    </div>
  </details>;
}
