import { useId, useState } from 'react';
import { raceCourse, type CoursePoint } from '../../lib/raceCourse';
import './ritmas-race-course.css';
import type { Macrocycle } from '../../../server/adaptiveCoach/macrocycle';
import type { racePreparationEvidence } from '../../../server/adaptiveCoach/racePreparation';
import { formatDate, formatRaceTime } from '../../lib/format';
import { DataSegments, MetricTile } from '../VisualEvidence';

const labels = {
  lt: {
    title:'Pasiruošimo trasa', current:'Dabar', days:'d. iki starto', close:'Uždaryti etapo kortelę',
    empty:'Nėra būsimo starto', hold:'Treniruotės pristabdytos',
    phase:{base:'Bazė',build:'Nuoseklus krūvio ugdymas',specific:'Pasiruošimas distancijai',taper:'Krūvio mažinimas',race:'Varžybos',recovery:'Atsistatymo peržiūra'},
    emphasis:{routine:'Pirmiausia nustatyti reguliarų bėgimo ritmą.', 'aerobic-base':'Remtis jau įprastu lengvų bėgimų krūviu.',
      'gradual-development':'Apimtį keisti tik jei atliktas krūvis ir savijauta tam palankūs.',
      'short-repetitions':'Daugiau dėmesio trumpesnėms kontroliuojamoms greičio atkarpoms.',
      'longer-repetitions':'Daugiau dėmesio ilgesnėms kontroliuojamoms atkarpoms.',
      'sustained-control':'Lavinti gebėjimą ilgiau išlaikyti kontroliuojamą tempą.',
      'long-run-durability':'Lavinti ištvermę ilgesniems bėgimams.',
      'general-preparation':'Šiai distancijai atskiros metodikos dar nėra.',
      'reduce-load':'Mažesnė apimtis, be bandymo atsigriebti už praleistas treniruotes.',
      'race-review':'Prieš startą iš naujo įvertinti savijautą ir pasirengimą.',
      'reassess-recovery':'Spręsti pagal savijautą ir tikrai įvykusių varžybų įrašą.'}
  },
  en: {
    title:'Road to race day', current:'Now', days:'days to race', close:'Close stage details',
    empty:'No upcoming race', hold:'Workouts on hold',
    phase:{base:'Base',build:'Gradual development',specific:'Distance-specific preparation',taper:'Taper',race:'Race day',recovery:'Recovery review'},
    emphasis:{routine:'First establish a regular running routine.', 'aerobic-base':'Build on the easy running load already familiar to you.',
      'gradual-development':'Change volume only when completed load and recovery support it.',
      'short-repetitions':'Emphasize shorter controlled speed repetitions.',
      'longer-repetitions':'Emphasize longer controlled repetitions.',
      'sustained-control':'Develop the ability to sustain a controlled pace longer.',
      'long-run-durability':'Develop endurance for longer runs.',
      'general-preparation':'There is not yet a specific method for this distance.',
      'reduce-load':'Reduce volume without trying to make up missed training.',
      'race-review':'Review recovery and readiness before the start.',
      'reassess-recovery':'Review how you feel and whether you actually raced.'}
  }
} satisfies Record<'lt'|'en', {
  title:string;current:string;days:string;close:string;empty:string;hold:string;
  phase:Record<Macrocycle['phases'][number]['phase'],string>;
  emphasis:Record<Macrocycle['phases'][number]['emphasis'],string>;
}>;
const day = (date: string) => formatDate(date,{day:'numeric',month:'short',year:'numeric'});

type Evidence = ReturnType<typeof racePreparationEvidence>;
const evidenceLabels = {
  lt: {
    title:'Ką rodo tavo treniruotės', countdown:'Iki starto (d.)', phase:'Dabartinis etapas',
    scope:'Įrašyti bėgimai', classified:'su nurodytu tipu', since:'Šiame laikotarpyje nuo specialaus pasiruošimo pradžios',
    date:'Paskutinė tokia treniruotė', longest:'Ilgiausias pažymėtas ilgasis bėgimas', finish:'Ankstesnis tos distancijos finišas',
    noFinish:'Per 180 dienų nėra patvirtinto tos distancijos finišo.',
    caveat:'Rodomi tavo įrašų tipai, ne patvirtintas varžybinis tempas. Tai nėra pasirengimo balas ar finišo prognozė.',
    focus:{intervals:'Intervalinės treniruotės',tempo:'Tempo treniruotės',long:'Ilgieji bėgimai'},
    state:{unsupported:'Šiai distancijai dar nėra atskiro vertinimo.', 'no-runs':'Šiame laikotarpyje įrašų nėra. Tai nereiškia, kad nebėgai.',
      unclassified:'Įrašytiems bėgimams nenurodytas tipas.', 'not-observed':'Tokių pažymėtų treniruočių nėra. Tai nereiškia, kad jų neatlikai.', observed:''},
  },
  en: {
    title:'What your training shows', countdown:'Days to race', phase:'Current phase',
    scope:'Logged runs', classified:'with an activity type', since:'In this window since specific preparation began',
    date:'Last such workout', longest:'Longest marked long run', finish:'Previous finish at this distance',
    noFinish:'No confirmed finish at this distance in the last 180 days.',
    caveat:'The figures use your logged workout types, not verified race-pace work. This is not a readiness score or finish forecast.',
    focus:{intervals:'Interval sessions',tempo:'Tempo sessions',long:'Long runs'},
    state:{unsupported:'There is no separate assessment for this distance yet.', 'no-runs':'There are no logs in this window. This does not mean you did not run.',
      unclassified:'Logged runs do not have a workout type.', 'not-observed':'No workouts are marked this way. This does not mean you did not do them.', observed:''},
  },
};
export function PreparationEvidence({e,lang}:{e:Evidence;lang:'lt'|'en'}) {
  const l=evidenceLabels[lang];
  const km=(m:number)=>new Intl.NumberFormat(lang,{maximumFractionDigits:2}).format(m/1000);
  return <details className="ritmas-editor">
    <summary className="mb-2">{l.title}</summary>
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <MetricTile label={l.countdown} value={e.daysToRace}/>
      {e.currentPhase&&<MetricTile label={l.phase} value={labels[lang].phase[e.currentPhase]}/>}
      {e.focus&&e.classified>0&&<MetricTile label={l.focus[e.focus]} value={e.focusSessions}/>}
      {e.longestMarkedLongM!==null&&<MetricTile label={l.longest} value={km(e.longestMarkedLongM)+' km'}/>}
      {e.previousFinish&&<MetricTile label={l.finish} value={formatRaceTime(e.previousFinish.seconds)} extra={day(e.previousFinish.date)}/>}
    </dl>
    {e.runs>0&&<div>
      <DataSegments label={l.scope+': '+e.runs+' · '+l.classified+': '+e.classified} parts={[
        {key:'typed',amount:e.classified,label:l.classified,variant:'current'},
        {key:'untyped',amount:e.runs-e.classified,label:lang==='lt'?'Be tipo':'Untyped',variant:'empty'},
      ]}/>
      <div className="mt-1 flex justify-between gap-2 text-xs text-on-surface-variant">
        <span>{l.scope}: {e.runs}</span><span>{l.classified}: {e.classified}</span>
      </div>
    </div>}
    {l.state[e.status]&&<p className="text-xs text-on-surface-variant">{l.state[e.status]}</p>}
  </details>;
}

type Stage = Macrocycle['phases'][number];
const stageKey = (p: Stage) => p.phase+':'+p.from;
const segment = (a: CoursePoint, b: CoursePoint) => {
  const turn = (b.x-a.x)*.58;
  return `M${a.x},${a.y} C${a.x+turn},${a.y} ${b.x-turn},${b.y} ${b.x},${b.y}`;
};

export function MacrocycleOutline({outline,lang,daysToRace}:{outline?:Macrocycle|null;lang:'lt'|'en';daysToRace?:number}) {
  const l=labels[lang];
  const titleId=useId();
  const popoverId=useId();
  const [picked,setPicked]=useState<string>();
  if(!outline?.phases.length)return <section className="ritmas-course ritmas-course--empty" aria-labelledby={titleId}>
    <h2 id={titleId}>{l.title}</h2><p>{l.empty}</p>
  </section>;

  const stages=outline.phases;
  const geometry=raceCourse(stages.length);
  const selected=stages.find(p=>stageKey(p)===picked);
  const current=stages[0];
  const raceIndex=stages.findIndex(p=>p.phase==='race');
  const distance=new Intl.NumberFormat(lang,{maximumFractionDigits:3}).format(outline.goal.distanceM/1000);
  return <section className="ritmas-course" aria-labelledby={titleId} onKeyDown={e=>{
    if(e.key==='Escape'&&selected){
      // A stage control remains mounted when its detail closes.
      document.getElementById(popoverId+'-point-'+stages.indexOf(selected))?.focus();
      setPicked(undefined);
    }
  }}>
    <header className="ritmas-course__head">
      <div><h2 id={titleId}>{l.title}</h2>
        <p><time dateTime={outline.goal.date}>{day(outline.goal.date)}</time> <span aria-hidden="true">·</span> {distance} km</p>
      </div>
      {daysToRace!==undefined&&<span className="ritmas-course__count"><b>{daysToRace}</b> {l.days}</span>}
    </header>
    <div className="ritmas-course__map">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <g className="ritmas-course__contours">
          <path d="M-15 93 C14 71 30 101 54 75 S80 50 114 66"/>
          <path d="M-15 99 C13 82 30 110 57 84 S83 62 114 76"/>
          <path d="M-15 109 C14 90 31 119 61 91 S85 72 114 85"/>
          <path d="M-4 24 C12 27 16 -1 39 5 S63 29 92 3"/>
          <path d="M-4 30 C13 34 19 6 39 12 S65 38 101 5"/>
          <path d="M-4 37 C13 40 22 13 40 20 S66 46 106 9"/>
        </g>
        {geometry.slice(1).map((b,i)=>{
          const d=segment(geometry[i],b);
          return <g key={stages[i+1].from} className={raceIndex>=0&&i>=raceIndex?'ritmas-course__after':i===0?'ritmas-course__first':''}>
            <path d={d} className="ritmas-course__edge"/>
            <path d={d} className="ritmas-course__lane"/>
            <path d={d} className="ritmas-course__dash"/>
          </g>;
        })}
      </svg>
      <ol aria-label={l.title}>
        {stages.map((phase,i)=>{
          const key=stageKey(phase);
          const isOpen=key===picked;
          return <li key={key} style={{left:geometry[i].x+'%',top:geometry[i].y+'%'}}>
            <button type="button" className="ritmas-course__point" id={popoverId+'-point-'+i}
              data-current={i===0} data-race={phase.phase==='race'}
              aria-current={i===0?'step':undefined} aria-expanded={isOpen}
              aria-controls={isOpen?popoverId:undefined}
              aria-label={`${i+1}. ${l.phase[phase.phase]}, ${day(phase.from)}${phase.from===phase.to?'':' – '+day(phase.to)}`}
              onClick={()=>setPicked(isOpen?undefined:key)}>
              {phase.phase==='race'?<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 21V4m0 1h14l-2.8 4 2.8 4H5m4-8v8m4-8v8m-8-4h11"/>
              </svg>:<span aria-hidden="true">{i+1}</span>}
            </button>
          </li>;
        })}
      </ol>
    </div>
    <footer className="ritmas-course__foot">
      <span className="ritmas-course__current"><span aria-hidden="true"/> {l.current} · {l.phase[current.phase]}</span>
      {outline.weeklyStatus==='hold'&&<small>{l.hold}</small>}
    </footer>
    <div aria-live="polite">
      {selected&&<div className="ritmas-course__detail" id={popoverId}>
        <div><h3>{l.phase[selected.phase]}</h3>
          <p className="ritmas-course__date"><time dateTime={selected.from}>{day(selected.from)}</time>{selected.from!==selected.to&&<> – <time dateTime={selected.to}>{day(selected.to)}</time></>}</p>
          <p>{l.emphasis[selected.emphasis]}</p></div>
        <button type="button" aria-label={l.close} onClick={()=>{
          document.getElementById(popoverId+'-point-'+stages.indexOf(selected))?.focus();
          setPicked(undefined);
        }}><span aria-hidden="true">×</span></button>
      </div>}
    </div>
  </section>;
}
