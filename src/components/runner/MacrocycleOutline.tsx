import type { Macrocycle } from '../../../server/adaptiveCoach/macrocycle';
import type { racePreparationEvidence } from '../../../server/adaptiveCoach/racePreparation';
import { formatDate, formatRaceTime } from '../../lib/format';
import { DataSegments, InfoDetails, MetricTile } from '../VisualEvidence';

const labels = {
  lt: {
    title:'Pasiruošimas iki varžybų', race:'Varžybų data', review:'Kita peržiūra iki',
    overview:'Tai pasiruošimo gairės, ne suplanuotos treniruotės. Krūvis sprendžiamas pagal naujausias treniruotes ir savijautą.',
    limited:'Dar trūksta naujausių bėgimų duomenų. Gairės nerodo, ar jau pasiruošei startui.',
    hold:'Savaitės pasiūlymai sustabdyti. Šios gairės nėra leidimas atnaujinti krūvį.',
    conditional:'Tik jei pasirengimas leidžia',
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
    title:'Road to race day', race:'Race date', review:'Next review by',
    overview:'This is an outline, not scheduled workouts. Recent training and recovery still determine the workload.',
    limited:'Recent running history is too sparse. This outline does not establish race readiness.',
    hold:'Weekly suggestions are on hold. This outline is not clearance to resume running.',
    conditional:'If readiness supports it',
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
  title:string;race:string;review:string;overview:string;limited:string;hold:string;conditional:string;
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
function PreparationEvidence({e,lang}:{e:Evidence;lang:'lt'|'en'}) {
  const l=evidenceLabels[lang];
  const km=(m:number)=>new Intl.NumberFormat(lang,{maximumFractionDigits:2}).format(m/1000);
  return <section className="space-y-2 border-t border-current/15 pt-3">
    <h3 className="font-semibold">{l.title}</h3>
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
    <InfoDetails label={lang==='lt'?'Apie pasirengimo duomenis':'About race-training evidence'}>
      <p><time dateTime={e.window.from}>{day(e.window.from)}</time> – <time dateTime={e.window.to}>{day(e.window.to)}</time></p>
      {e.focus&&e.classified>0&&e.specificFrom<=e.window.to&&<p>{l.since}: {e.focusSessionsInSpecificWindow}</p>}
      {e.latestFocusDate&&<p>{l.date}: {day(e.latestFocusDate)}</p>}
      {e.focus&&!e.previousFinish&&<p>{l.noFinish}</p>}
      <p>{l.caveat}</p>
    </InfoDetails>
  </section>;
}

export function MacrocycleOutline({outline,lang,evidence}:{outline:Macrocycle;lang:'lt'|'en';evidence?:Evidence|null}) {
  const l=labels[lang];
  return <details className="ritmas-editor">
    <summary className="font-semibold">{l.title}</summary>
    <div className="mt-3 space-y-3">
      <p>{l.race}: <time dateTime={outline.goal.date}>{day(outline.goal.date)}</time> · {Math.round(outline.goal.distanceM)/1000} km</p>
      {evidence&&<PreparationEvidence e={evidence} lang={lang}/>}
      <DataSegments label={outline.phases.map(p=>l.phase[p.phase]+': '+day(p.from)+' – '+day(p.to)).join('; ')}
        parts={outline.phases.map(p=>({key:p.phase+p.from,amount:1+(Date.parse(p.to)-Date.parse(p.from))/86400000,
          label:l.phase[p.phase],variant:p.phase===evidence?.currentPhase?'current':p.phase==='race'?'reference':'context'}))}/>
      <ol className="flex flex-wrap gap-1.5" aria-label={l.title}>
        {outline.phases.map(p=><li key={p.phase+p.from} className="rounded-full border border-outline-variant px-2.5 py-1 text-xs">{l.phase[p.phase]}</li>)}
      </ol>
      {outline.baseEvidence==='insufficient' && <p className="text-xs">{l.limited}</p>}
      {outline.weeklyStatus==='hold' && <p className="text-xs font-semibold">{l.hold}</p>}
      <InfoDetails label={lang==='lt'?'Etapų datos ir gairės':'Phase dates and guidelines'}>
        <p>{l.overview}</p>
        <ol className="mt-1 space-y-2">{outline.phases.map(p=><li key={p.phase+':'+p.from}>
          <strong>{l.phase[p.phase]}</strong> · <time dateTime={p.from}>{day(p.from)}</time>{p.from!==p.to&&<> – <time dateTime={p.to}>{day(p.to)}</time></>}
          <p>{l.emphasis[p.emphasis]} {p.conditional&&p.phase!=='race'&&<small>· {l.conditional}</small>}</p>
        </li>)}</ol>
      </InfoDetails>
      <p>{l.review}: <time dateTime={outline.reviewOn}>{day(outline.reviewOn)}</time></p>
    </div>
  </details>;
}
