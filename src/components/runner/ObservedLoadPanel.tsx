import { useState } from 'react';
import { formatDate, formatDistance } from '../../lib/format';
import { num, useLang } from '../../i18n/i18n';
import { useMe } from '../../auth/AuthContext';
import type { observedLoadBaseline } from '../../../server/adaptiveCoach/loadBaseline';

export type ObservedLoad = ReturnType<typeof observedLoadBaseline>;
const modes = ['minutes','metres','effortPoints'] as const;
type Mode = typeof modes[number];
const captions:Record<Mode,[string,string]> = {
  minutes:['Trukmė','Duration'], metres:['Atstumas','Distance'],
  effortPoints:['Pastangų krūvis','Effort load'],
};

export function ObservedLoadPanel({load}:{load:ObservedLoad}) {
  const lt=useLang()==='lt',u=useMe().units;
  const [mode,setMode]=useState<Mode>('minutes');
  const label=(a:string,b:string)=>lt?a:b;
  const d=(date:string)=>formatDate(date,{day:'numeric',month:'short'});
  const value=(n:number|null)=>n===null?'—':mode==='metres'?formatDistance(n,u):
    mode==='minutes'?`${num(n,1)} min`:`${num(n,1)} ${label('sRPE vnt.','sRPE units')}`;
  const current=load.trend[0], ref=load.reference[mode];
  const partial=(w:ObservedLoad['trend'][number])=>mode==='metres'?w.distanceSamples<w.loggedRuns:
    mode==='effortPoints'?w.effortSamples<w.loggedRuns:false;
  const high=Math.max(1,...load.trend.flatMap(w=>w[mode]===null?[]:[w[mode]]));
  return <section className="space-y-3 rounded-xl border border-outline-variant bg-surface-container p-3 sm:p-4">
    <h4 className="font-headline text-lg text-on-surface">{label('Krūvis ir asmeninė atskaita','Load and personal reference')}</h4>
    <div className="flex flex-wrap gap-2" role="group" aria-label={label('Krūvio rodiklis','Load metric')}>
      {modes.map(m=><button type="button" key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}
        className={`rounded-full border px-3 py-1 text-sm ${mode===m?'border-primary bg-primary text-on-primary':'border-outline-variant text-on-surface'}`}>{captions[m][lt?0:1]}</button>)}
    </div>
    <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
      <div><dt className="text-on-surface-variant">{label('Paskutinės 7 užbaigtos dienos','Last 7 closed days')}</dt>
        <dd className="font-semibold">{value(current[mode])}</dd>
        <dd className="text-xs text-on-surface-variant">{d(current.from)} – {d(current.through)} · {current.loggedRuns} {label('įr.','logs')}</dd>
        {partial(current)&&<dd className="text-xs text-on-surface-variant">{label('Daliai bėgimų trūksta matavimų.','Some runs lack a measurement.')}</dd>}
      </div>
      <div><dt className="text-on-surface-variant">{label('Ankstesnių savaičių mediana','Previous weeks’ median')}</dt>
        <dd className="font-semibold">{value(ref?.typical??null)}</dd>
        {ref&&<dd className="text-xs text-on-surface-variant">{ref.weeks} {label('palyginamos savaitės','comparable weeks')}</dd>}
      </div>
      {ref&&<div><dt className="text-on-surface-variant">{label('Skirtumas nuo medianos','Difference from median')}</dt>
        <dd className="font-semibold">{ref.difference>0?'+':''}{value(ref.difference)}</dd>
        <dd className="text-xs text-on-surface-variant">{label('Vidurinė pusė:','Middle half:')} {ref.betweenQuartiles.map(value).join(' – ')}</dd>
      </div>}
    </dl>
    {!ref&&<p className="text-xs text-on-surface-variant">{label(
      `Atskaitai reikia bent ${load.minReferenceWeeks} ankstesnių savaičių su tiek pat bėgimų ir bėgimo dienų bei užpildytais šio rodiklio duomenimis.`,
      `A reference requires at least ${load.minReferenceWeeks} earlier weeks with the same count of runs and run days, and all measurements for this metric.`)}</p>}
    {mode==='effortPoints'&&<p className="text-xs text-on-surface-variant">{label(
      'Skaičiuojama tik iš bėgimų, kuriuose įrašei pastangas: minutės × įvertis nuo 1 iki 10.',
      'Calculated only for runs you rated: minutes × perceived effort from 1 to 10.')}</p>}
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{label('13 savaičių eiga','13-week trend')}</summary>
      <ol className="mt-2 space-y-2">
        {[...load.trend].reverse().map(w=><li key={w.from} className="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1">
          <span className="text-xs text-on-surface-variant">{d(w.from)} – {d(w.through)}</span>
          <span className="break-words text-xs">{w[mode]===null?label('Nėra duomenų','No data'):`${value(w[mode])}${partial(w)?label(' (dalis įrašų)',' (partial)'):''}`}</span>
          <div className="col-start-2 h-1 min-w-0" aria-hidden="true">
            {w[mode]!==null?<div className={`h-full rounded-full ${partial(w)?'bg-primary/50':'bg-primary'}`}
              style={{width:`${Math.max(3,100*w[mode]/high)}%`}}/>:<div className="w-full border-t border-dashed border-outline-variant"/>}
          </div>
        </li>)}
      </ol>
    </details>
    <p className="text-xs text-on-surface-variant">{label('Tai įrašytų bėgimų krūvis, ne visas krūvis ar saugi jo riba. Tuščia savaitė nereiškia poilsio.',
      'This is recorded running load, not total load or a safe limit. An empty week does not mean rest.')}</p>
  </section>;
}
