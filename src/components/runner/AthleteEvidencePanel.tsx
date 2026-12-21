import { useState, type ReactNode } from 'react';
import { useMe } from '../../auth/AuthContext';
import { formatDate, formatDistance, formatPace, formatRaceTime } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { num, useLang } from '../../i18n/i18n';
import { Card, ErrorNote, Loading } from '../ui';
import { EstimateRange, MetricTile } from '../VisualEvidence';
import type { RaceForecast } from '../../lib/api';
import type { ProgressSignals } from '../../../server/adaptiveCoach/progressSignals';
import { ComparableAerobicPanel, type ComparableAerobicTrend } from './ComparableAerobicPanel';
import { ObservedLoadPanel, type ObservedLoad } from './ObservedLoadPanel';
import { AssessmentTrend } from './AssessmentTrend';
import type { assessmentTrends } from '../../../server/adaptiveCoach/assessmentTrends';
import { RunContextPanel } from './RunContextPanel';
import type { ownerRunContext } from '../../../server/adaptiveCoach/runContext';
import { SpeedProfilePanel } from './SpeedProfilePanel';
import type { ownerSpeedProfile } from '../../../server/adaptiveCoach/speedProfile';

type Assessment = {
  key: 'aerobic'|'recovery'|'speed'|'endurance'|'loadTolerance';
  status: 'observed'|'insufficient'|'blocked';
  metrics: {key:string;value:number;unit:string;samples:number}[];
};
export type AthleteModelResponse = {model: null | {
  throughDate:string;
  history:{
    firstDate:string|null;lastDate:string|null;
    windows:{days:number|null;runs:number;distanceM:number|null;durationMin:number|null;distanceSamples:number}[];
    weekly:{weekStart:string;runs:number;distanceM:number|null}[];
  };
  assessments: Assessment[];
  progressSignals?: ProgressSignals;
  load?:ObservedLoad;
  aerobicTrend?:ComparableAerobicTrend;
  assessmentTrends?:ReturnType<typeof assessmentTrends>;
  runContext?:ReturnType<typeof ownerRunContext>;
  speedProfile?:ReturnType<typeof ownerSpeedProfile>;
}};
const periods = [7,14,28,42,90,180,365,null] as const;
const assessments = {
  aerobic: ['Aerobinis pajėgumas', 'Aerobic fitness'],
  recovery: ['Atsistatymas ir pasirengimas','Recovery & readiness'],
  speed: ['Greičio potencialas', 'Speed potential'],
  endurance: ['Tikslinės distancijos ištvermė', 'Distance-specific endurance'],
  loadTolerance: ['Krūvio tolerancija', 'Load tolerance'],
};

const metrics: Record<string,[string,string]> = {
  easyPace:['Lengvas tempas','Easy pace'], easyHr:['Pulsas lengvai bėgant','Easy-run heart rate'],
  easyEff:['Metrai per dūžį (be sąlygų korekcijos)','Metres per beat (unadjusted)'], sleep:['Miegas','Sleep'],
  hrv:['Pulso variabilumas','HRV'], rhr:['Ramybės pulsas','Resting heart rate'],
  fatigue:['Nuovargis','Fatigue'],
  observedDrift:['Paskutinio tolygaus bėgimo pulso ir tempo atsiskyrimas','Latest steady-run pace–HR decoupling'],
  observedDriftMedian:['Tolygiais bėgimais stebėtas atsiskyrimas (mediana)','Observed steady-run decoupling (median)'],
  criticalSpeedPace:['Greitis (įvertis)','Speed estimate'],
  criticalSpeedReserve:['Greičio rezervas (įvertis)','Speed reserve estimate'],
  sleepDelta:['Miego pokytis nuo asmeninės medianos','Sleep change from personal median'],
  hrvDelta:['HRV pokytis nuo asmeninės medianos','HRV change from personal median'],
  rhrDelta:['Ramybės pulso pokytis nuo asmeninės medianos','Resting HR change from personal median'], raceTime:['Varžybų laikas','Race time'],
  raceDistance:['Varžybų distancija','Race distance'],latestRacePace:['Paskutinių varžybų tempas','Latest race pace'],
  longest:['Ilgiausias bėgimas','Longest run'],target:['Tikslinė distancija','Target distance'],
  frequency:['Bėgimo dažnis','Run frequency'],volume7:['Krūvis per 7 d.','7-day volume'],
  volume28:['Krūvis per 28 d.','28-day volume'],srpe:['Krūvis pagal pastangas','Session effort load'],
  priorActiveWeeks:['Savaitės su bėgimais','Weeks with runs'],usualWeekly:['Įprastas savaitės krūvis','Typical weekly volume'],
  typicalEasy:['Tipinis lengvo bėgimo atstumas','Typical easy-run distance'],
  typicalRecovery:['Tipinis atsistatomojo bėgimo atstumas','Typical recovery-run distance'],
  typicalLong:['Tipinis ilgojo bėgimo atstumas','Typical long-run distance'],
};
export function AthleteEvidencePanel({forecast,forecastDetails,targetM}: {forecast?:RaceForecast;forecastDetails?:ReactNode;targetM?:number} = {}) {
  const lt=useLang()==='lt', u=useMe().units;
  const [period,setPeriod]=useState<number|null>(28);
  const {data,error,loading,reload}=useApi<AthleteModelResponse>('/api/adaptive-coach/athlete-model');
  const label=(a:string,b:string)=>lt?a:b;
  const captions=(map:Record<string,[string,string]>,key:string)=>map[key]?.[lt?0:1]??key.replace(/[-_]/g,' ');
  const metricValue=(value:number,unit:string)=>{
    if(unit==='m'||unit==='metres')return formatDistance(value,u);
    if(unit==='sPerKm')return formatPace(value,u);
    if(unit==='seconds'||unit==='s')return formatRaceTime(value);
    if(unit==='percent')return `${value>0?'+':''}${num(value,1)} %`;
    const suffix:Record<string,string>={bpm:label('k./min.','bpm'),ms:'ms',minutes:'min',min:'min',mPerBeat:label('m/dūž.','m/beat'),points:label('sRPE vnt.','sRPE units'),count:''};
    return [num(value,1),suffix[unit]??unit].filter(Boolean).join(' ');
  };
  const heading=label('Bėgimo rodikliai','Running evidence');
  const insufficient=label('Trūksta duomenų','Insufficient data');
  const model=data?.model;
  const window=model?.history.windows.find(w=>w.days===period);
  const cutoff=new Date(model?model.throughDate+'T00:00:00Z':'');
  if(period!==null)cutoff.setUTCDate(cutoff.getUTCDate()-period+1);
  const firstDay=Number.isFinite(cutoff.getTime())?cutoff.toISOString().slice(0,10):'';
  const observedWeeks=(model?.history.weekly??[]).filter(w=>{
    if(period===null||!firstDay)return true;
    const end=new Date(w.weekStart+'T00:00:00Z');
    end.setUTCDate(end.getUTCDate()+6);
    return Number.isFinite(end.getTime())&&end.toISOString().slice(0,10)>=firstDay;
  });
  // Expose interior gaps without allocating or drawing a bar for unknown load.
  const cursor=new Date((observedWeeks[0]?.weekStart??'')+'T00:00:00Z');
  const end=observedWeeks.at(-1)?.weekStart;
  const byWeek=new Map(observedWeeks.map(w=>[w.weekStart,w]));
  const weeks:typeof observedWeeks=[];
  if(end&&Number.isFinite(cursor.getTime())){
    while(cursor.toISOString().slice(0,10)<=end){
      const weekStart=cursor.toISOString().slice(0,10);
      weeks.push(byWeek.get(weekStart)??{weekStart,runs:0,distanceM:null});
      cursor.setUTCDate(cursor.getUTCDate()+7);
    }
  }
  const peak=weeks.reduce((n,w)=>Math.max(n,w.distanceM??0),1);
  const status=model?.progressSignals;
  const time=(minutes:number)=>{
    const total=Math.round(minutes),hours=Math.floor(total/60),rest=total%60;
    return [hours?hours+label(' val.',' h'):'',rest||!hours?rest+label(' min.',' min'):''].filter(Boolean).join(' ');
  };
  const formDelta=model?.aerobicTrend?.comparison?.heartRateDeltaBpm;
  const pace=model?.assessments.find(a=>a.key==='aerobic')?.metrics.find(m=>m.key==='easyPace')?.value;
  const liveForecast=forecast?.deviceHistoryEnabled===false?forecast:undefined;
  const rows=liveForecast?.distances??[];
  const row=rows.find(x=>targetM!=null&&Math.abs(x.distanceM-targetM)<=1)??rows.find(x=>x.today!=null);
  const estimate=row?.today;
  const canShowEstimate=estimate!=null&&[estimate.lowerSeconds,estimate.seconds,estimate.upperSeconds].every(Number.isFinite)&&
    estimate.lowerSeconds>0&&estimate.lowerSeconds<=estimate.seconds&&estimate.seconds<=estimate.upperSeconds;


  return <Card className="mb-4 space-y-4">
    <div>
      <h3 className="font-headline text-2xl text-on-surface">{heading}</h3>

    </div>
    {loading&&!data&&<Loading label={label('Kraunami rodikliai…','Loading evidence…')} />}
    <ErrorNote message={error} onRetry={reload} />
    {data?.model===null&&<p className="text-sm text-on-surface-variant">{label('Rodikliai atsiras įjungus adaptyvų trenerį ir davus sutikimą.',
      'Enable and consent to the adaptive coach to see these assessments.')} <a className="underline underline-offset-2" href="#/adaptive-coach">{label('Atverti trenerį','Open coach')}</a></p>}
    {model&&<>
      <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        <MetricTile label={label('Bėgimo forma','Running form')}
          value={formDelta!=null?(formDelta>0?'+':'')+num(formDelta,1)+' bpm':pace!=null?formatPace(pace,u):insufficient}
          extra={formDelta!=null?label('Pulsas panašiu tempu','Heart rate at similar pace'):pace!=null?label('Stebėtas lengvas tempas','Observed easy pace'):undefined}/>
        <MetricTile label={label('Pasirengimas','Readiness')}
          value={status?.readiness.status==='pain-reported'?label('Pranešta apie skausmą','Pain reported'):
            status?.readiness.status==='review'?label('Verta peržiūrėti krūvį','Review today’s load'):
            status?.readiness.status==='usual-reported'?label('Savijauta įprasta','Usual feeling reported'):insufficient}
          extra={status?.readiness.fatigue!=null?label('Nuovargis ','Fatigue ')+status.readiness.fatigue+'/5':undefined}/>
        <MetricTile label={label('Krūvio ir nuovargio balansas','Load & fatigue balance')}
          value={status?.balance.currentMinutes!=null&&status.balance.typicalMinutes!=null?
            time(status.balance.currentMinutes)+' / '+time(status.balance.typicalMinutes):insufficient}
          extra={status?.balance.typicalMinutes!=null?label('7 d. / įprasta','7 d / typical')+
            (status.balance.fatigue!=null?' · '+label('Nuovargis ','Fatigue ')+status.balance.fatigue+'/5':
              status.balance.recoveryDeviations==null?' · '+label('Nėra savijautos duomenų','No recovery data'):''):undefined}/>
        <MetricTile label={label('Perkrovos rizika','Overload risk')}
          value={status?.overload.status==='multiple-signals'?label('Keli įspėjamieji signalai','Multiple warning signals'):
            status?.overload.status==='load-signal'?label('Neįprastai didelis krūvis','Unusually high load'):
            status?.overload.status==='no-combined-signal'?label('Kelių signalų derinio nėra','No combined signal'):insufficient}
          extra={status?.overload.status==='multiple-signals'?label('Signalai, ne diagnozė','Signals, not a diagnosis'):undefined}/>
        <div className="min-w-0 rounded-xl border border-outline-variant bg-surface-container p-3">
          <dt className="text-sm font-semibold">{label('Varžybų prognozė','Race forecast')}</dt>
          {canShowEstimate&&estimate&&row?<dd className="mt-1">
            <strong className="font-headline text-lg tabular-nums">{formatRaceTime(estimate.seconds)}</strong>
            <span className="ml-2 text-xs text-on-surface-variant">{formatDistance(row.distanceM,u)} · {label('šiandien','today')}</span>
            <EstimateRange lower={estimate.lowerSeconds} upper={estimate.upperSeconds} estimate={estimate.seconds}
              optimistic={null} domain={[Math.max(0,estimate.lowerSeconds-15),estimate.upperSeconds+15]}
              label={label('Prognozės intervalas','Forecast interval')}/>
            <span className="block text-xs tabular-nums text-on-surface-variant">{formatRaceTime(estimate.lowerSeconds)} – {formatRaceTime(estimate.upperSeconds)}</span>
            <small className="text-xs text-on-surface-variant">{estimate.confidence==='low'?label('Mažas patikimumas','Low confidence'):label('Apytikslis įvertis','Approximate estimate')}</small>
          </dd>:<dd className="mt-1 text-on-surface-variant">{insufficient}</dd>}
        </div>
      </dl>
      <details className="space-y-3">
        <summary className="cursor-pointer text-sm font-semibold">{label('Išsamūs rodikliai','Detailed metrics')}</summary>
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="sr-only">{label('Tendencijų laikotarpis','Trend period')}</legend>
        {periods.map(days=><button key={days??'all'} type="button" aria-pressed={period===days} onClick={()=>setPeriod(days)}
          className={'rounded-full border px-3 py-1.5 text-xs '+(period===days?'border-primary bg-primary-container text-on-primary-container':'border-outline-variant text-on-surface-variant')}>
          {days==null?label('Visa istorija','All time'):days+' '+label('d.','d')}
        </button>)}
      </fieldset>
      <div className="grid items-start gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {model.assessments.map(a=>{
          const series=model.assessmentTrends?.series.find(s=>s.key===a.key);
          const leadKeys = {
            aerobic:['easyPace','easyEff','observedDrift'], recovery:['hrv','rhr','sleep','fatigue'],
            speed:['raceTime','criticalSpeedPace','latestRacePace'], endurance:['longest','target','frequency'],
            loadTolerance:['usualWeekly','volume28','volume7'],
          }[a.key];
          const lead=leadKeys.map(key=>a.metrics.find(m=>m.key===key)).find(m=>m!=null)??a.metrics[0];
          const shape={
            aerobic:'M2 12h4l3-7 4 14 3-7h6', recovery:'M19 15A8 8 0 0 1 9 5a8 8 0 1 0 10 10Z',
            speed:'M13 2 4 14h7l-1 8 10-12h-7l1-8Z', endurance:'M3 19 10 7l4 6 3-4 4 10H3Z',
            loadTolerance:'M5 19v-5m5 5V9m5 10V5m5 14V3',
          }[a.key];
          return <details key={a.key} className="visual-axis min-w-0 rounded-xl border border-outline-variant bg-surface-container px-3 py-1">
            <summary className="visual-axis-summary">
              <span className="visual-axis-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={shape}/></svg></span>
              <span className="min-w-0">
                <strong className="block text-sm">{assessments[a.key]?.[lt?0:1]??a.key}</strong>
                <span className="block text-xs text-on-surface-variant">{lead?captions(metrics,lead.key):a.status==='blocked'?label('Nevertinama','Not assessed'):label('Trūksta duomenų','No evidence')}</span>
              </span>
              <span className="text-right">
                {lead&&<span className="block font-headline text-sm tabular-nums">{metricValue(lead.value,lead.unit)}</span>}
                <span className="visual-axis-chevron inline-block text-xs" aria-hidden="true">⌄</span>
              </span>
            </summary>
            {lead&&<dl className="grid grid-cols-2 gap-2 pb-2">{a.metrics.map(m=><MetricTile key={m.key} label={captions(metrics,m.key)} value={metricValue(m.value,m.unit)} extra={m.samples+' '+label('įr.','obs.')} />)}</dl>}
            {series&&model.assessmentTrends&&<AssessmentTrend series={series} through={model.assessmentTrends.throughDate}
              period={period} lt={lt} units={u}/>}

          </details>;
        })}
      </div>
      {model.runContext&&<RunContextPanel context={model.runContext} lt={lt} units={u} />}
      {model.speedProfile&&<SpeedProfilePanel profile={model.speedProfile}
        critical={model.assessments.find(a=>a.key==='speed')?.metrics.find(m=>m.key==='criticalSpeedPace')?.value??null}/>}
      <section className="space-y-3 rounded-xl border border-outline-variant bg-surface-container p-3 sm:p-4">
        <h4 className="font-headline text-lg text-on-surface">{label('Bėgimų istorija','Running history')}</h4>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-on-surface-variant">{label('Įrašyti bėgimai','Recorded runs')}</dt><dd className="font-semibold">{window?.runs??'—'}</dd></div>
          <div><dt className="text-on-surface-variant">{label('Atstumas','Distance')}</dt><dd className="font-semibold">{window?.distanceM==null?'—':formatDistance(window.distanceM,u)}</dd></div>
          <div><dt className="text-on-surface-variant">{label('Trukmė','Duration')}</dt><dd className="font-semibold">{window?.durationMin==null?'—':`${num(window.durationMin,0)} min`}</dd></div>
        </dl>
        {window&&window.runs>0&&window.distanceSamples<window.runs&&<p className="text-xs text-on-surface-variant">
          {label('Atstumas žinomas tik daliai įrašytų bėgimų.','Distance is known for only some recorded runs.')}
        </p>}
        {weeks.some(w=>w.distanceM!==null)&&
          <div className="space-y-1">
            <p className="text-xs text-on-surface-variant">{label('Atstumas pagal kalendorines savaites (kraštinė savaitė gali kirsti laikotarpio ribą).',
              'Distance by calendar week (a boundary week can extend outside the selected period).')}</p>
            <div className="max-w-full overflow-x-auto pb-2">
              <div className="flex h-24 items-end gap-1" role="list" aria-label={label('Kalendorinių savaičių atstumas','Calendar-week distance')}>
                {weeks.map(w=>{
                  const title=`${formatDate(w.weekStart,{day:'numeric',month:'short'})} · ${w.distanceM===null?label('nėra duomenų','no data'):formatDistance(w.distanceM,u)}`;
                  return <div key={w.weekStart} role="listitem" aria-label={title} title={title} className="flex h-full min-w-2 flex-1 items-end">
                    <div aria-hidden="true" className={`w-full rounded-t-sm ${w.distanceM===null?'border-t border-dashed border-outline-variant':'bg-primary'}`}
                      style={{height:w.distanceM===null?'2px':`${Math.max(3,100*w.distanceM/peak)}%`}} />
                  </div>;
                })}
              </div>
            </div>
          </div>}
        {model.history.firstDate&&model.history.lastDate&&<p className="text-xs text-on-surface-variant">
          {label('Pirmas ir paskutinis įrašas:','First and latest record:')} {model.history.firstDate} · {model.history.lastDate}
        </p>}

      </section>
      {model.load&&<ObservedLoadPanel load={model.load}/>}
      {model.aerobicTrend&&<ComparableAerobicPanel trend={model.aerobicTrend}/>}
      </details>
    </>}
      {forecastDetails&&<details className="space-y-2">
        <summary className="cursor-pointer text-sm font-semibold">{label('Varžybų prognozės ir finišai','Race forecasts and finishes')}</summary>
        {forecastDetails}
      </details>}
  </Card>;
}
