import type { Macrocycle } from '../../../server/adaptiveCoach/macrocycle';
import { formatDate } from '../../lib/format';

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

export function MacrocycleOutline({outline,lang}:{outline:Macrocycle;lang:'lt'|'en'}) {
  const l=labels[lang];
  return <details className="ritmas-editor">
    <summary className="font-semibold">{l.title}</summary>
    <div className="mt-3 space-y-3">
      <p>{l.race}: <time dateTime={outline.goal.date}>{day(outline.goal.date)}</time> · {Math.round(outline.goal.distanceM)/1000} km</p>
      <p>{l.overview}</p>
      {outline.baseEvidence==='insufficient' && <p>{l.limited}</p>}
      {outline.weeklyStatus==='hold' && <p>{l.hold}</p>}
      <ol className="ritmas-plan-list">
        {outline.phases.map(p=><li key={p.phase+':'+p.from} className="space-y-1">
          <strong>{l.phase[p.phase]}</strong>
          <div className="ritmas-overview-hint"><time dateTime={p.from}>{day(p.from)}</time>{p.from!==p.to&&<> – <time dateTime={p.to}>{day(p.to)}</time></>}</div>
          <p>{l.emphasis[p.emphasis]}</p>
          {p.conditional&&p.phase!=='race'&&<small>{l.conditional}</small>}
        </li>)}
      </ol>
      <p>{l.review}: <time dateTime={outline.reviewOn}>{day(outline.reviewOn)}</time></p>
    </div>
  </details>;
}
