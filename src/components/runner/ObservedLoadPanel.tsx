import { useState } from 'react';
import { InfoDetails, MetricTile } from '../VisualEvidence';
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
  const [selected,setSelected]=useState<string>();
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
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <MetricTile label={label('Paskutinės 7 dienos','Last 7 closed days')} value={value(current[mode])} extra={d(current.from)+' – '+d(current.through)}/>
      <MetricTile label={label('Ankstesnių savaičių mediana','Previous weeks’ median')} value={value(ref?.typical??null)} extra={ref?ref.weeks+' '+label('palyginamos sav.','comparable weeks'):undefined}/>
      {ref&&<MetricTile label={label('Pokytis nuo medianos','Difference from median')} value={(ref.difference>0?'+':'')+value(ref.difference)} extra={ref.betweenQuartiles.map(value).join(' – ')}/>}
    </dl>
    <div className="space-y-1">
      <h5 className="text-sm font-semibold">{label('13 savaičių eiga','13-week trend')}</h5>
      {load.trend.some(w=>w[mode]!==null)
        ? <div className="grid h-24 grid-cols-[repeat(13,minmax(0,1fr))] gap-0.5 sm:gap-1" role="group" aria-label={label('Pasirink savaitę','Select a week')}>
          {[...load.trend].reverse().map(w=>{
            const caption=d(w.from)+' – '+d(w.through)+' · '+(w[mode]===null?label('Nėra duomenų','No data'):value(w[mode])+(partial(w)?label(' · dalis įrašų',' · partial'):''));
            const active=(selected??current.from)===w.from;
            return <button type="button" key={w.from} onClick={()=>setSelected(w.from)} aria-pressed={active} aria-label={caption} title={caption}
              className={'flex min-w-0 items-end rounded-sm px-px outline-offset-1 hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-primary '+(active?'bg-surface-container-high':'')}>
              {w[mode]===null?<span aria-hidden="true" className="w-full border-t border-dashed border-outline-variant"/>:
                <span aria-hidden="true" className={'w-full rounded-t-sm '+(partial(w)?'bg-primary/55':'bg-primary')}
                  style={{height:Math.max(3,100*w[mode]/high)+'%'}}/>}
            </button>;
          })}
        </div>:<p className="text-xs text-on-surface-variant">{label('Trūksta duomenų','No observations')}</p>}
      {(()=>{const w=load.trend.find(w=>w.from===selected)??current;return <p className="text-xs text-on-surface-variant" aria-live="polite">
        {d(w.from)} – {d(w.through)} · {value(w[mode])} · {w.loggedRuns} {label('įr.','logs')}{w[mode]!==null&&partial(w)?label(' · dalis įrašų',' · partial'):''}
      </p>;})()}
    </div>
    <InfoDetails label={label('Apie krūvį ir atskaitą','About load and reference')}>
      {!ref&&<p>{label(
        `Atskaitai reikia bent ${load.minReferenceWeeks} ankstesnių savaičių su tiek pat bėgimų ir bėgimo dienų bei užpildytais šio rodiklio duomenimis.`,
        `A reference requires at least ${load.minReferenceWeeks} earlier weeks with the same count of runs and run days, and all measurements for this metric.`)}</p>}
      {mode==='effortPoints'&&<p>{label('Įrašytos minutės × pastangų įvertis nuo 1 iki 10.','Logged minutes × reported effort from 1 to 10.')}</p>}
      <p>{label('Tai įrašytų bėgimų krūvis, ne visas krūvis ar saugi jo riba. Tuščia savaitė nereiškia poilsio.',
        'This is recorded running load, not total load or a safe limit. An empty week does not mean rest.')}</p>
    </InfoDetails>
  </section>;
}
