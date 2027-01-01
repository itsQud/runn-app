import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMe } from '../../auth/AuthContext';
import { errorText, type Insights, type RunnerOverview, type CalendarDay, type WellnessOverview } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { addDays, formatDate, formatDistance, formatRaceTime, todayIso } from '../../lib/format';
import { getLang, num, t } from '../../i18n/i18n';
import { href } from '../../router';
import { Card, CardTitle, EmptyState, ErrorNote, Field, Loading, MainCard, Page, PageHeader } from '../../components/ui';
import { btn, hero, inputClass, SERIES } from '../../components/styles';
import { GroupedBarChart, Legend } from '../../components/charts';
import { GoalCard } from '../../components/runner/GoalCard';
import { GoalEditor } from '../../components/runner/GoalEditor';
import { RecoveryCard } from '../../components/runner/RecoveryCard';
import { RaceForecastPanel } from '../../components/runner/RaceForecastPanel';
import { RaceCardInfo, RaceCardPhoto } from '../../components/runner/RaceDetails';
import { getRaceCatalog, searchRaces, type PublicRace } from '../../lib/raceCatalog';
import { DEFAULT_RACE_COUNTRY, filterRacesByCountry, raceCountryOptions } from '../../lib/raceCountry';
import { EffortRing } from '../../components/runner/EffortRing';
import { DayModal } from '../../components/runner/DayModal';
import { centerWeek } from '../../lib/progressCenter';
import './progress-center.css';

/** The header of every page in the runner's menu: today's date and the page's name. */
export function CenterHeader({title,actions}:{title:string;actions?:ReactNode}){
  return <PageHeader eyebrow={formatDate(todayIso(),{weekday:'long',month:'long',day:'numeric'})} title={title} actions={actions}/>;
}
export function ProgressCenterHome(){
  const me=useMe(),lt=getLang()==='lt',today=todayIso();
  const [version,setVersion]=useState(0),[selected,setSelected]=useState<string>();
  const reload=()=>setVersion(x=>x+1);
  const overview=useApi<RunnerOverview>(`/api/runners/${me.id}?v=${version}`);
  const insights=useApi<Insights>(`/api/runners/${me.id}/insights?v=${version}`);
  const calendar=useApi<{today:string;days:CalendarDay[]}>(`/api/runners/${me.id}/calendar?from=${today}&to=${addDays(today,6)}&v=${version}`);
  const wellness=useApi<WellnessOverview>(`/api/runners/${me.id}/wellness`);
  const morning=wellness.data?.days.find(d=>d.date===today);
  const sleepMin=morning?.sleepS!=null?Math.round(morning.sleepS/60):null;
  const signals:[string,string][]=[
    [t('Sleep'),sleepMin!=null?t('{h} h {m} min',{h:Math.floor(sleepMin/60),m:sleepMin%60}):'—'],
    [t('Resting heart rate'),morning?.restingHr!=null?num(morning.restingHr):'—'],
    ['HRV',morning?.hrvMs!=null?`${num(morning.hrvMs)} ms`:'—'],
  ];
  const entries=centerWeek(today,calendar.data?.days);
  const first=entries[0],target=insights.data?.goal;
  const selectedDay=calendar.data?.days.find(d=>d.date===selected);
  const kind=(k:string)=>({easy:lt?'Lengvas bėgimas':'Easy run',recovery:lt?'Atsigavimo bėgimas':'Recovery run',long:lt?'Ilgas bėgimas':'Long run',tempo:lt?'Tempo atkarpos':'Tempo run',intervals:lt?'Intervalai':'Intervals',rest:t('Rest'),run_walk:lt?'Bėgimas / ėjimas':'Run / walk',race_review:t('Race day!')}[k]??k);
  const known=entries.filter(d=>d.distanceM!=null),completeDistance=entries.filter(d=>d.running).every(d=>d.distanceM!=null)&&entries.some(d=>d.running);
  const title=first?.running?first.title??kind(first.kind):first?.kind==='rest'?t('Rest'):lt?'Treniruotė nepaskirta':'No workout assigned';
  const amount=first?.distanceM!=null?formatDistance(first.distanceM,me.units):first?.running&&first.minutes?first.minutes+' min':null;
  const pending=calendar.loading&&!calendar.data;
  // A run planned only by time counts as if run at 6 min/km.
  const effortM=first?.running?first.distanceM??(first.minutes??0)*1000/6:null;
  return <Page><div className="progress-center page-stack">
    <CenterHeader title={lt?'Kiekvienas bėgimas turi kryptį.':'Every run has a direction.'}/>
    <ErrorNote message={calendar.error} onRetry={calendar.reload}/><ErrorNote message={insights.error} onRetry={insights.reload}/>
    <div className="center-lead"><section className={hero}><EffortRing className="center-workout-ring" distanceM={effortM}/><p className="main-card-eyebrow">{t('Today')}</p>{pending?<Loading/>:<><h2 className="main-card-title">{title}</h2>{amount&&<p className="main-card-value">{amount}</p>}
      <div className="main-card-actions"><a href={href.calendar} className={btn.primary}>{first?.running?t('View workout'):lt?'Atidaryti planą':'Open the plan'}</a></div></>}
    </section><Card className="card-pad"><p className="main-card-eyebrow">{lt?'Tavo kryptis':'Your direction'}</p>{insights.loading&&!insights.data?<Loading/>:<><div className="space-y-1"><h2 className="section-title">{target?.raceName??t('No goal race yet')}</h2>{target&&<p className="text-sm text-on-surface-variant">{formatDistance(target.distanceM,me.units)} · {formatDate(target.raceDate,{year:'numeric',month:'long',day:'numeric'})}</p>}</div><a className={btn.secondary} href={href.goal}>{target?t('Edit goal'):t('Set goal')}</a></>}</Card></div>
    <div className="center-section"><h2 className="section-title">{lt?'Tavo savaitė':'Your week'}</h2><span>{completeDistance?formatDistance(known.reduce((n,d)=>n+(d.distanceM??0),0),me.units):'—'}</span></div>
    <div className="center-week">{entries.map(d=><button key={d.date} type="button" className="center-day" data-today={d.date===today||undefined} onClick={()=>setSelected(d.date)} disabled={!calendar.data?.days.some(x=>x.date===d.date)}>
      <time dateTime={d.date}>{formatDate(d.date,{weekday:'short',day:'numeric'})}</time><strong>{d.distanceM!=null?formatDistance(d.distanceM,me.units):d.running&&d.minutes?d.minutes+' min':'—'}</strong><span>{d.title??(d.kind?kind(d.kind):t('Nothing planned'))}</span>
    </button>)}</div>
    <div className="center-lead"><Card className="card-pad"><div className="w-full"><CardTitle action={<Legend items={[{label:t('Planned'),color:SERIES.planned},{label:t('Ran'),color:SERIES.actual}]}/>}>{t('Weekly distance')}</CardTitle>{insights.data?<GroupedBarChart ariaLabel={t('Planned versus actual distance per week')} unit={me.units==='mi'?'mi':'km'} data={insights.data.weeks.slice(-8).map(w=>({label:formatDate(w.weekStart,{month:'short',day:'numeric'}),tooltip:<span>{formatDistance(w.actualDistanceM,me.units)}</span>,values:[{key:'planned',name:t('Planned'),value:w.plannedDistanceM/(me.units==='mi'?1609.344:1000),color:SERIES.planned},{key:'actual',name:t('Ran'),value:w.actualDistanceM/(me.units==='mi'?1609.344:1000),color:SERIES.actual}]}))}/>:<Loading/>}</div><a className={btn.secondary} href={href.progress}>{lt?'Peržiūrėti pažangą':'View progress'}</a></Card>
      <Card className="card-pad"><h2 className="section-title">{lt?'Atsigavimas':'Recovery'}</h2><dl className="center-signals w-full">{signals.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><a className={btn.secondary} href={href.recovery}>{lt?'Peržiūrėti atsigavimą':'View recovery'}</a></Card></div>
    {selected&&selectedDay&&<DayModal runnerId={me.id} day={selectedDay} today={today} canEditPlan={overview.data?.canEditPlan??false} canEditAvailability onClose={()=>setSelected(undefined)} onChanged={reload}/>}
  </div></Page>;
}
export function RunnerCenterPage({section}:{section:'goal'|'recovery'|'forecast'|'races'}){
  const me=useMe(),lt=getLang()==='lt';
  const [version,setVersion]=useState(0),[editing,setEditing]=useState(false),[race,setRace]=useState<PublicRace>();
  const read=useApi<Insights>(`/api/runners/${me.id}/insights?v=${version}`);
  const overview=useApi<RunnerOverview>(`/api/runners/${me.id}`);
  const titles={goal:t('Goal'),recovery:lt?'Atsigavimas':'Recovery',forecast:lt?'Prognozės':'Predictions',races:lt?'Varžybos':'Races'};
  return <Page><div className="progress-center page-stack"><CenterHeader title={titles[section]}/>
    <ErrorNote message={read.error} onRetry={read.reload}/><ErrorNote message={overview.error} onRetry={overview.reload}/>
    {section==='goal'&&(read.data?<GoalCard insights={read.data} isHero canEdit={overview.data?.canEditPlan??false} onEdit={()=>setEditing(true)} action={<a className={btn.secondary} href={href.races}>{lt?'Rasti varžybas':'Find a race'}</a>}/>:read.loading?<Loading/>:null)}
    {section==='recovery'&&<RecoveryCard key={version} runnerId={me.id} self isHero onChanged={()=>setVersion(v=>v+1)}/>}
    {section==='forecast'&&(read.data?.raceForecast?<RaceForecastPanel data={read.data.raceForecast} runnerId={me.id} reload={read.reload} isHero/>:read.loading?<Loading/>:<MainCard title={t('Race predictions today')} text={t('From current fitness, assuming race-specific training.')}>{read.data?.predictions?.length?<dl className="center-signals">{read.data.predictions.map(p=><div key={p.key}><dt>{p.label}</dt><dd>{formatRaceTime(p.timeS)}</dd></div>)}</dl>:<p>{t('Predictions appear after a few runs of 20+ minutes.')}</p>}</MainCard>)}
    {section==='races'&&<RaceCatalog canEdit={overview.data?.canEditPlan??false} onSelect={r=>{setRace(r);setEditing(true)}}/>}
    {editing&&read.data&&<GoalEditor runnerId={me.id} goal={read.data.goal} initialRace={race} onClose={()=>{setEditing(false);setRace(undefined)}} onSaved={()=>setVersion(v=>v+1)}/>}
  </div></Page>;
}
function RaceCatalog({onSelect,canEdit}:{onSelect:(r:PublicRace)=>void;canEdit:boolean}){
  const lt=getLang()==='lt';const [catalog,setCatalog]=useState<PublicRace[]>(),[error,setError]=useState<string>(),[query,setQuery]=useState(''),[country,setCountry]=useState(DEFAULT_RACE_COUNTRY),[limit,setLimit]=useState(12),[attempt,setAttempt]=useState(0);
  useEffect(()=>{let active=true;setError(undefined);void getRaceCatalog().then(r=>{if(active)setCatalog(r)}).catch(e=>{if(active)setError(errorText(e))});return()=>{active=false}},[attempt]);
  const today=todayIso();
  const countries=useMemo(()=>raceCountryOptions(catalog??[],today,lt?'lt':'en'),[catalog,today,lt]);
  const inCountry=useMemo(()=>filterRacesByCountry(catalog??[],country),[catalog,country]);
  const races=searchRaces(inCountry,query,today,limit+1);
  const pickCountry=(code:string)=>{setCountry(code);setLimit(12)};
  return <><MainCard eyebrow={lt?'Varžybų kalendorius':'Race calendar'} title={lt?'Rask kitą savo startą':'Find your next start line'}><div className="center-race-filters mt-auto"><Field label={lt?'Pavadinimas arba vieta':'Race name or place'}><input type="search" className={inputClass} value={query} onChange={e=>{setQuery(e.target.value);setLimit(12)}}/></Field><Field label={lt?'Šalis':'Country'}><select className={inputClass} value={country} onChange={e=>pickCountry(e.target.value)}><option value="">{lt?'Visos šalys':'All countries'}</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></Field></div></MainCard><ErrorNote message={error} onRetry={()=>setAttempt(a=>a+1)}/>{!catalog&&!error&&<Loading/>}<div className="center-races">{races.slice(0,limit).map(r=><Card as="article" className="card-pad" key={r.name+r.date}><RaceCardPhoto race={r}/><RaceCardInfo race={r} links/>{canEdit&&<button type="button" className={btn.secondary} onClick={()=>onSelect(r)}>{lt?'Pasirinkti tikslui':'Choose as goal'}</button>}</Card>)}</div>{catalog&&!races.length&&(country?<EmptyState icon="flag" title={lt?'Pasirinktoje šalyje tokių varžybų neradome.':'No matching races in the selected country.'}><button type="button"  className={btn.secondary} onClick={()=>pickCountry('')}>{lt?'Ieškoti visose šalyse':'Search all countries'}</button></EmptyState>:<EmptyState icon="flag" title={t('No matching races. You can type the name yourself.')}/>)}{races.length>limit&&<button type="button" className={`${btn.secondary} justify-self-center`} onClick={()=>setLimit(n=>n+12)}>{lt?'Rodyti daugiau':'Show more'}</button>}</>;
}
