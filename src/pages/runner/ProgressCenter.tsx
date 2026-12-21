import { useEffect, useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import { defaultsToRunnCoach, canOpenRunnCoach } from '../../lib/adaptiveCoachEntry';
import { api, errorText, type Insights, type RunnerOverview, type CalendarDay, type DailyRecommendation } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { addDays, formatDate, formatDistance, formatRaceTime, todayIso } from '../../lib/format';
import { getLang, t } from '../../i18n/i18n';
import { href } from '../../router';
import { Card, ErrorNote, Loading, Modal, Page } from '../../components/ui';
import { btn, inputClass, SERIES } from '../../components/styles';
import { GroupedBarChart, Legend } from '../../components/charts';
import { FiveAssessments } from '../../components/runner/FiveAssessments';
import { CoachPreferences } from '../../components/runner/CoachPreferences';
import { GoalCard } from '../../components/runner/GoalCard';
import { GoalEditor } from '../../components/runner/GoalEditor';
import { RecoveryCard } from '../../components/runner/RecoveryCard';
import { RaceForecastPanel } from '../../components/runner/RaceForecastPanel';
import { RaceCardInfo, RaceCardPhoto } from '../../components/runner/RaceDetails';
import { MacrocycleOutline } from '../../components/runner/MacrocycleOutline';
import type { CoachData } from '../../components/runner/AdaptiveCoach';
import type { AthleteModelResponse } from '../../components/runner/AthleteEvidencePanel';
import { getRaceCatalog, searchRaces, type PublicRace } from '../../lib/raceCatalog';
import { TodayCard } from '../../components/runner/TodayCard';
import { NutritionCard } from '../../components/runner/NutritionCard';
import { DayModal } from '../../components/runner/DayModal';
import { centerWeek, coachDistance, coachHeartRate } from '../../lib/progressCenter';
import './progress-center.css';

export function CenterHeader({title,onSettings}:{title:string;onSettings?:()=>void}){
  const lt=getLang()==='lt';
  return <header className="center-heading"><div><p>{formatDate(todayIso(),{weekday:'long',month:'long',day:'numeric'})}</p><h1>{title}</h1></div>{onSettings&&<button className="center-action" onClick={onSettings}>{lt?'Igno plano nustatymai':'Igno planas settings'}</button>}</header>;
}
export function ProgressCenterHome(){
  const me=useMe(),lt=getLang()==='lt',self=defaultsToRunnCoach(me),today=todayIso();
  const [version,setVersion]=useState(0),[settings,setSettings]=useState(false),[selected,setSelected]=useState<string>();
  const reload=()=>setVersion(x=>x+1);
  const read=useApi<CoachData>(self?`/api/adaptive-coach?v=${version}`:null);
  const overview=useApi<RunnerOverview>(`/api/runners/${me.id}?v=${version}`);
  const insights=useApi<Insights>(`/api/runners/${me.id}/insights?v=${version}`);
  const calendar=useApi<{today:string;days:CalendarDay[]}>(`/api/runners/${me.id}/calendar?from=${today}&to=${addDays(today,6)}&v=${version}`);
  const daily=useApi<{active:boolean;recommendation:DailyRecommendation|null}>(me.runnTrainer?.active?`/api/runners/${me.id}/daily?v=${version}`:null);
  const [mode,setMode]=useState<'proposal'|'saved'>(self?'proposal':'saved');
  const proposal=self&&mode==='proposal';
  const entries=centerWeek(today,proposal?read.data?.plan:undefined,proposal?undefined:calendar.data?.days);
  const first=entries[0],target=insights.data?.goal;
  const selectedDay=calendar.data?.days.find(d=>d.date===selected);
  const selectedSession=read.data?.plan?.sessions.find(s=>s.date===selected);
  const kind=(k:string)=>({easy:lt?'Lengvas bėgimas':'Easy run',recovery:lt?'Atsigavimo bėgimas':'Recovery run',long:lt?'Ilgas bėgimas':'Long run',tempo:lt?'Tempo atkarpos':'Tempo run',intervals:lt?'Intervalai':'Intervals',rest:t('Rest'),run_walk:lt?'Bėgimas / ėjimas':'Run / walk',race_review:t('Race day!')}[k]??k);
  const [applyBusy,setApplyBusy]=useState(false),[applyError,setApplyError]=useState<string>();
  async function apply(){setApplyBusy(true);setApplyError(undefined);try{await api('/api/adaptive-coach/apply',{method:'POST',json:{replace:false}});setMode('saved');reload();}catch(e){setApplyError(errorText(e));}finally{setApplyBusy(false);}}
  const known=entries.filter(d=>d.distanceM!=null),completeDistance=entries.filter(d=>d.running).every(d=>d.distanceM!=null)&&entries.some(d=>d.running);
  const title=first?.running?first.title??kind(first.kind):first?.kind==='rest'?t('Rest'):lt?'Treniruotė nepaskirta':'No workout assigned';
  const pending=proposal?read.loading&&!read.data:calendar.loading&&!calendar.data;
  return <Page wide><div className="progress-center">
    <CenterHeader title={lt?'Kiekvienas bėgimas turi kryptį.':'Every run has a direction.'} onSettings={self?()=>setSettings(true):undefined}/>
    <ErrorNote message={read.error} onRetry={read.reload}/><ErrorNote message={calendar.error} onRetry={calendar.reload}/><ErrorNote message={insights.error} onRetry={insights.reload}/>
    <div className="center-grid center-lead"><section className="center-workout"><p className="center-eyebrow">{proposal?(lt?'Šiandienos pasiūlymas':'Today’s suggestion'):t('Today')}</p>{pending?<Loading/>:<><h2>{title}</h2><div className="center-amount">{first?.distanceM!=null?formatDistance(first.distanceM,me.units):first?.running&&first.minutes?first.minutes+' min':'—'}</div>{first?.hr&&<p>{first.hr}</p>}
      {read.data?.plan?.reasons.includes('urgent-symptoms')&&<p role="alert" className="font-semibold">{lt?'Nesitreniruok. Jei simptomai jaučiami dabar, kreipkis skubios pagalbos.':'Do not train. If symptoms are present now, seek urgent help.'}</p>}
      {read.data?.plan?.status==='hold'&&<p role="alert" className="font-semibold">{lt?'Treniruotės pristabdytos. Peržiūrėk savijautą ir trenerio pranešimą.':'Training is on hold. Review your check-in and coach notice.'}</p>}
      <a href={proposal?href.adaptiveCoach:href.calendar} className="center-hero-link">{proposal&&!read.data?.profile?(lt?'Pradėti su RUNN treneriu':'Start with RUNN coach'):t('View workout')}</a></>}
    </section><section className="center-card center-goal"><p className="center-eyebrow">{lt?'Tavo kryptis':'Your direction'}</p><h2>{target?.raceName??t('No goal race yet')}</h2>{target&&<><strong>{formatDistance(target.distanceM,me.units)}</strong><p>{formatDate(target.raceDate,{year:'numeric',month:'long',day:'numeric'})}</p></>}<a className={btn.secondary} href={href.goal}>{target?t('Edit goal'):t('Set goal')}</a></section></div>
    <div key={'assessments'+version}><FiveAssessments/></div>
    <div className="center-section"><h2>{lt?'Tavo savaitė':'Your week'}</h2><span>{completeDistance?formatDistance(known.reduce((n,d)=>n+(d.distanceM??0),0),me.units):'—'}</span></div>
    {self&&<div className="center-segments"><button aria-pressed={proposal} onClick={()=>setMode('proposal')}>{lt?'Trenerio pasiūlymas':'Coach proposal'}</button><button aria-pressed={!proposal} onClick={()=>setMode('saved')}>{lt?'Išsaugotas kalendorius':'Saved calendar'}</button></div>}
    <div className="center-week">{entries.map(d=><button key={d.date} className="center-day" data-today={d.date===today||undefined} onClick={()=>setSelected(d.date)} disabled={proposal?!d.session:!calendar.data?.days.some(x=>x.date===d.date)}>
      <time dateTime={d.date}>{formatDate(d.date,{weekday:'short',day:'numeric'})}</time><strong>{d.distanceM!=null?formatDistance(d.distanceM,me.units):d.running&&d.minutes?d.minutes+' min':'—'}</strong><span>{d.title??(d.kind?kind(d.kind):t('Nothing planned'))}</span>{d.hr&&<small>{d.hr}</small>}
    </button>)}</div>
    {proposal&&entries.some(d=>d.running)&&<div className="space-y-2"><button className={btn.primary} disabled={applyBusy||read.loading} onClick={()=>void apply()}>{lt?'Įtraukti savaitę į kalendorių':'Add week to calendar'}</button><ErrorNote message={applyError}/></div>}
    <div className="center-grid"><section className="center-card"><div className="center-section"><h2>{t('Weekly distance')}</h2><a href={href.progress}>{t('Progress')}</a></div>{insights.data?<><Legend items={[{label:t('Planned'),color:SERIES.planned},{label:t('Ran'),color:SERIES.actual}]}/><GroupedBarChart ariaLabel={t('Planned versus actual distance per week')} unit={me.units==='mi'?'mi':'km'} data={insights.data.weeks.slice(-8).map(w=>({label:formatDate(w.weekStart,{month:'short',day:'numeric'}),tooltip:<span>{formatDistance(w.actualDistanceM,me.units)}</span>,values:[{key:'planned',name:t('Planned'),value:w.plannedDistanceM/(me.units==='mi'?1609.344:1000),color:SERIES.planned},{key:'actual',name:t('Ran'),value:w.actualDistanceM/(me.units==='mi'?1609.344:1000),color:SERIES.actual}]}))}/></>:<Loading/>}</section><section className="center-card"><h2>{lt?'Atsigavimas ir krūvis':'Recovery & load'}</h2><SignalSummary key={version}/><a className={btn.secondary} href={href.recovery}>{lt?'Peržiūrėti atsigavimą':'View recovery'}</a></section></div>
    {daily.data?.recommendation&&<TodayCard runnerId={me.id} day={calendar.data?.days.find(d=>d.date===today)} loading={calendar.loading} units={me.units} rec={daily.data.recommendation} restNote={t('Rest')} onChanged={reload} onOpenWorkout={()=>{setMode('saved');setSelected(today)}}/>}
    {me.runnTrainer?.active&&<details className="center-card"><summary>{lt?'Mityba':'Nutrition'}</summary><NutritionCard runnerId={me.id}/></details>}
    {settings&&<CoachPreferences onClose={()=>setSettings(false)} onSaved={reload}/>}
    {selected&&proposal&&selectedSession&&<Modal title={kind(selectedSession.kind)} onClose={()=>setSelected(undefined)}><div className="space-y-4"><strong className="text-3xl">{coachDistance(selectedSession)!=null?formatDistance(coachDistance(selectedSession),me.units):selectedSession.minutes+' min'}</strong><p>{coachHeartRate(selectedSession,lt)}</p>{selectedSession.rpe&&<p>RPE {selectedSession.rpe.join('–')}/10</p>}<ol className="center-steps">{selectedSession.steps?.map((s,i)=><li key={i}><span>{s.kind==='work'?(lt?'Darbas':'Work'):s.kind==='warmup'?(lt?'Apšilimas':'Warm-up'):s.kind==='cooldown'?(lt?'Atvėsimas':'Cool-down'):t('Recovery')}</span><b>{s.distanceM?formatDistance(s.distanceM,me.units):s.minutes+' min'}</b></li>)}</ol><a className={btn.secondary} href={href.adaptiveCoach} onClick={()=>setSelected(undefined)}>{lt?'Visos treniruotės detalės':'Full workout details'}</a></div></Modal>}
    {selected&&!proposal&&selectedDay&&<DayModal runnerId={me.id} day={selectedDay} today={today} canEditPlan={overview.data?.canEditPlan??false} canEditAvailability onClose={()=>setSelected(undefined)} onChanged={reload}/>}
  </div></Page>;
}
export function SignalSummary(){
  const me=useMe(),lt=getLang()==='lt';
  const read=useApi<AthleteModelResponse>(canOpenRunnCoach(me)?'/api/adaptive-coach/athlete-model':null);
  const s=read.data?.model?.progressSignals;
  const labels={ 'pain-reported':lt?'Skausmas':'Pain reported',review:lt?'Peržiūrėti krūvį':'Review load','usual-reported':lt?'Įprasta savijauta':'Usual feeling',insufficient:lt?'Trūksta duomenų':'Insufficient data','multiple-signals':lt?'Keli įspėjamieji signalai':'Multiple warning signals','load-signal':lt?'Neįprastai didelis krūvis':'Unusually high load','no-combined-signal':lt?'Kelių signalų derinio nėra':'No combined signal'};
  return <><ErrorNote message={read.error} onRetry={read.reload}/><dl className="center-signals"><div><dt>{lt?'Šiandienos būklė':'Today’s condition'}</dt><dd>{labels[s?.readiness.status??'insufficient']}</dd></div><div><dt>{lt?'Krūvio signalai':'Load signals'}</dt><dd>{labels[s?.overload.status??'insufficient']}</dd></div></dl><p className="text-sm text-on-surface-variant">{lt?'Signalai nėra traumų diagnozė.':'Signals are not an injury diagnosis.'}</p></>;
}
export function RunnerCenterPage({section}:{section:'goal'|'recovery'|'forecast'|'races'}){
  const me=useMe(),lt=getLang()==='lt';
  const [version,setVersion]=useState(0),[editing,setEditing]=useState(false),[settings,setSettings]=useState(false),[race,setRace]=useState<PublicRace>();
  const read=useApi<Insights>(`/api/runners/${me.id}/insights?v=${version}`);
  const overview=useApi<RunnerOverview>(`/api/runners/${me.id}`);
  const self=defaultsToRunnCoach(me);
  const coach=useApi<CoachData>(self&&section==='goal'?`/api/adaptive-coach?v=${version}`:null);
  const titles={goal:t('Goal'),recovery:lt?'Atsigavimas':'Recovery',forecast:lt?'Prognozės':'Predictions',races:lt?'Varžybos':'Races'};
  return <Page wide><div className="progress-center"><CenterHeader title={titles[section]} onSettings={self?()=>setSettings(true):undefined}/>
    <ErrorNote message={read.error} onRetry={read.reload}/><ErrorNote message={overview.error} onRetry={overview.reload}/>
    {section==='goal'&&(read.data?<><GoalCard insights={read.data} canEdit={overview.data?.canEditPlan??false} onEdit={()=>setEditing(true)}/>{coach.data&&<MacrocycleOutline outline={coach.data.macrocycle} lang={lt?'lt':'en'} daysToRace={coach.data.racePreparation?.daysToRace}/>}<a className={btn.secondary} href={href.races}>{lt?'Rasti varžybas':'Find a race'}</a></>:read.loading?<Loading/>:null)}
    {section==='recovery'&&<><div className="center-card"><SignalSummary key={version}/></div><RecoveryCard key={version} runnerId={me.id} self onChanged={()=>setVersion(v=>v+1)}/>{self&&<button className={btn.secondary} onClick={()=>setSettings(true)}>{lt?'Pažymėti savijautą':'Log how you feel'}</button>}</>}
    {section==='forecast'&&(read.data?.raceForecast?<RaceForecastPanel data={read.data.raceForecast} runnerId={me.id} reload={read.reload}/>:read.loading?<Loading/>:<Card className="p-6"><h2>{t('Race predictions today')}</h2>{read.data?.predictions?.length?<dl className="center-signals">{read.data.predictions.map(p=><div key={p.key}><dt>{p.label}</dt><dd>{formatRaceTime(p.timeS)}</dd></div>)}</dl>:<p>{t('Predictions appear after a few runs of 20+ minutes.')}</p>}<p className="text-sm text-on-surface-variant">{t('From current fitness, assuming race-specific training.')}</p></Card>)}
    {section==='races'&&<RaceCatalog canEdit={overview.data?.canEditPlan??false} onSelect={r=>{setRace(r);setEditing(true)}}/>}
    {editing&&read.data&&<GoalEditor runnerId={me.id} goal={read.data.goal} initialRace={race} onClose={()=>{setEditing(false);setRace(undefined)}} onSaved={()=>setVersion(v=>v+1)}/>}
    {settings&&<CoachPreferences onClose={()=>setSettings(false)} onSaved={()=>setVersion(v=>v+1)}/>}
  </div></Page>;
}
function RaceCatalog({onSelect,canEdit}:{onSelect:(r:PublicRace)=>void;canEdit:boolean}){
  const lt=getLang()==='lt';const [catalog,setCatalog]=useState<PublicRace[]>(),[error,setError]=useState<string>(),[query,setQuery]=useState(''),[limit,setLimit]=useState(12),[attempt,setAttempt]=useState(0);
  useEffect(()=>{let active=true;setError(undefined);void getRaceCatalog().then(r=>{if(active)setCatalog(r)}).catch(e=>{if(active)setError(errorText(e))});return()=>{active=false}},[attempt]);
  const races=searchRaces(catalog??[],query,todayIso(),limit+1);
  return <><label className="block">{lt?'Pavadinimas arba vieta':'Race name or place'}<input type="search" className={inputClass} value={query} onChange={e=>{setQuery(e.target.value);setLimit(12)}}/></label><ErrorNote message={error} onRetry={()=>setAttempt(a=>a+1)}/>{!catalog&&!error&&<Loading/>}<div className="center-races">{races.slice(0,limit).map(r=><article className="center-card" key={r.name+r.date}><RaceCardPhoto race={r}/><RaceCardInfo race={r} links/>{canEdit&&<button className={btn.primary} onClick={()=>onSelect(r)}>{lt?'Pasirinkti tikslui':'Choose as goal'}</button>}</article>)}</div>{catalog&&!races.length&&<p>{t('No matching races. You can type the name yourself.')}</p>}{races.length>limit&&<button className={btn.secondary} onClick={()=>setLimit(n=>n+12)}>{lt?'Rodyti daugiau':'Show more'}</button>}</>;
}
