import { formatDate } from '../../lib/format';
import { num } from '../../i18n/i18n';
import { DataSegments, InfoDetails, MeasuredBars, MetricTile } from '../VisualEvidence';
import type { returnContext } from '../../../server/adaptiveCoach/returnContext';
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
  'reported-break-return','break-no-load-baseline','break-checkin','missing-checkin','history-calibration','limited-history','injury-history','first-week-calibration'];

export function RecoveryDecisionPanel({evidence,returnEvidence,reasons,status,lt,reasonLabel}:{
  evidence:RecoveryEvidence;returnEvidence?:ReturnType<typeof returnContext>;reasons:string[];status:string;lt:boolean;reasonLabel:(k:string)=>string|null;
}) {
  const idx=lt?0:1, label=(a:string,b:string)=>lt?a:b;
  const actualReasons=decisionKeys.filter(k=>reasons.includes(k)).map(reasonLabel).filter(Boolean);
  return <details className="ritmas-editor">
    <summary className="font-semibold">{label('Atsistatymas ir trenerio sprendimas','Recovery and coach decision')}</summary>
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <strong className={'rounded-full px-3 py-1.5 '+(status==='hold'?'bg-error-container text-on-error-container':'bg-surface-container-high')}>{statusTitle[status as Decision]?.[idx]}</strong>
        {evidence.latestDate&&<time dateTime={evidence.latestDate}>{formatDate(evidence.latestDate)}</time>}
      </div>
      {(status==='hold'||reasons.includes('urgent-symptoms'))&&actualReasons.length>0&&<p className="text-sm font-semibold">{actualReasons[0]}</p>}
      {returnEvidence&&(returnEvidence.fatigue.samples>0||returnEvidence.load.recent!==null||returnEvidence.confirmed||returnEvidence.noRecentLogs)&&<section className="space-y-2">
        <h4 className="text-sm font-semibold">{label('Krūvis ir savijauta','Load and how you feel')}</h4>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {returnEvidence.fatigue.samples>0&&<MetricTile label={label('Nuovargio mediana · 7 d.','Median fatigue · 7 days')}
            value={returnEvidence.fatigue.median===null?'–':num(returnEvidence.fatigue.median,1)+' / 5'}
            extra={returnEvidence.fatigue.samples+' '+label('stebėtos dienos','logged days')}/>}
          {returnEvidence.confirmed&&<MetricTile label={label('Nurodyta pertrauka','Reported break')} value={returnEvidence.confirmed.days+' '+label('d.','days')}
            extra={returnEvidence.confirmed.active?label('Atsargus grįžimas','Cautious return'):label('Ribojimas nebetaikomas','Return restriction ended')}/>}
          {returnEvidence.noRecentLogs&&!returnEvidence.confirmed&&<MetricTile label={label('Paskutinis bėgimo įrašas','Last logged run')}
            value={(returnEvidence.lastRunDays??0)+' '+label('d.','days ago')} extra={label('Nežinoma, ar buvo pertrauka','Break not confirmed')}/>}
        </dl>
        {returnEvidence.load.recent!==null&&<MeasuredBars label={label('Įrašytas krūvis ir asmeninė atskaita','Logged load and personal reference')}
          rows={[
            {label:label('Įrašyta · 7 d.','Logged · 7 days'),value:returnEvidence.load.recent,display:num(returnEvidence.load.recent,0)+' min'},
            {label:label('Palyginamų savaičių mediana','Comparable weeks’ median'),value:returnEvidence.load.typical,
              display:returnEvidence.load.typical===null?'–':num(returnEvidence.load.typical,0)+' min',reference:true},
          ]}/>}
      </section>}
      <div className="grid gap-2 sm:grid-cols-3">{evidence.readings.map(r=>{
        const suffix=r.signal==='sleep'?'min':r.signal==='hrv'?'ms':label('k./min.','bpm');
        const text=(v:number|null)=>v==null?'–':num(v,1)+' '+suffix;
        const weekLabel=label('Per 7 d. nukrypo:','Flagged in 7 days:')+' '+r.recentDeviationDays+'/'+r.recentEvaluatedDays;
        const readable=r.status!=='insufficient';
        return <section key={r.signal} className="min-w-0 space-y-2 rounded-xl border border-outline-variant bg-surface-container p-3">
          <h4 className="font-semibold">{names[r.signal][idx]}</h4>
          <strong className="block font-headline text-xl tabular-nums">{text(r.current)}</strong>
          <span className={'inline-block rounded-full px-2 py-1 text-xs '+(r.status==='deviation'?'bg-warning-container text-on-warning-container':'bg-surface-container-high')}>
            {r.status==='deviation'?label('Nukrypimas','Flagged'):readable?label('Nukrypimas nežymėtas','Not flagged'):label('Trūksta palyginimo','No comparison')}
          </span>
          {readable&&<MeasuredBars label={names[r.signal][idx]} rows={[
            {label:label('Naujausias','Latest'),value:r.current,display:text(r.current)},
            {label:label('Asmeninė mediana','Personal median'),value:r.baseline,display:text(r.baseline),reference:true},
          ]}/>}
          {r.recentEvaluatedDays>0&&<div className="space-y-1">
            <DataSegments label={weekLabel} parts={[
              {key:'flag',amount:r.recentDeviationDays,label:label('Nukrypo','Flagged'),variant:'reference'},
              {key:'usual',amount:r.recentEvaluatedDays-r.recentDeviationDays,label:label('Nepažymėta','Not flagged'),variant:'empty'},
            ]}/>
            <span className="text-xs text-on-surface-variant">{weekLabel}</span>
          </div>}
        </section>;
      })}</div>
      <InfoDetails label={label('Atsistatymo vertinimo pagrindas','Recovery evidence details')}>
        {returnEvidence?.confirmed&&<p>{label('Lengvo grįžimo įrašuose:','Easy return runs logged on:')} {returnEvidence.confirmed.observedEasyDays} {label('d.','days')}</p>}
        {!evidence.latestDate&&<p>{label('Nėra šios arba vakarykštės dienos palyginimui tinkamų matavimų.','No fresh readings today or yesterday.')}</p>}
        {evidence.available>0&&<p>{evidence.bad}/{evidence.available} {label('palyginamų rodiklių nukrypo','comparable signals deviated')}</p>}
        {actualReasons.length>0&&<ul className="list-disc ps-4">{actualReasons.map(r=><li key={r}>{r}</li>)}</ul>}
        <p>{label('Lyginami tos pačios matavimo tvarkos įrašai. Pulso rodikliai gali būti susiję. Pavienis nukrypimas nėra diagnozė; neįrašytos dienos nevertinamos.',
          'Only readings from the same measuring protocol are compared. Heart-rate metrics can be related. An isolated deviation is not a diagnosis; unrecorded days are not assessed.')}</p>
      </InfoDetails>
    </div>
  </details>;
}
