import type { summarizeRunQuality } from '../../../server/adaptiveCoach/runQuality';
import { InfoDetails } from '../VisualEvidence';

type Quality=ReturnType<typeof summarizeRunQuality>['quality'];
const flagLabels:Record<Quality['flags'][number]['key'],readonly [string,string]>={
  'conditions-unconfirmed':['Nepatvirtintos sąlygos','Unconfirmed conditions'],
  'split-sequence-invalid':['Netinkama kilometrų seka','Invalid kilometre sequence'],
  'warmup-not-leading':['Apšilimo žyma ne pradžioje','Warm-up not at the start'],
  'not-enough-steady-distance':['Per trumpas atstumas','Not enough steady distance'],
  'not-enough-steady-time':['Per trumpa trukmė','Not enough steady time'],
  'invalid-split-time':['Netinkama kilometro trukmė','Invalid split duration'],
  'pace-not-steady':['Netolygus tempas','Uneven pace'],
  'implausible-hr':['Pulsas už analizės ribų','Heart rate outside analysis bounds'],
  'hr-coverage-too-low':['Per mažai pulso matavimų','Insufficient heart-rate coverage'],
  'abrupt-hr-change':['Staigus pulso pokytis','Abrupt heart-rate change'],
  'possible-cadence-lock':['Galimas pulso ir kadencijos sutapimas','Possible cadence lock'],
};

export function RunQualityPanel({quality:q,lt}:{quality:Quality;lt:boolean}){
  const l=(a:string,b:string)=>lt?a:b;
  const title=l('Bėgimų duomenų kokybė','Run data quality');
  const rows=[
    {label:l('Distancija','Distance'), count:q.withDistance, total:q.recentRuns},
    {label:l('Vidutinis pulsas','Average heart rate'), count:q.withUsableAverageHr, total:q.recentRuns},
    {label:l('Tinkami pulso ir tempo analizei','Usable pace–HR splits'),count:q.usableSplits,total:q.withSplits},
  ];
  const hidden=q.repeatedId+q.matchingSummary+q.invalidDuration;
  return <section aria-label={title} className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-low p-3">
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <h4 className="font-headline text-sm font-semibold">{title}</h4>
      <span className="text-xs text-on-surface-variant">{q.sampleDays} {l('d.','days')} · {q.recentRuns} {l('įrašų','records')}</span>
    </div>
    {q.recentRuns>0?<ul className="grid gap-3 sm:grid-cols-3">
      {rows.map(r=><li key={r.label} className="min-w-0">
        <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
          <span>{r.label}</span><strong className="shrink-0 tabular-nums">{r.total?r.count+'/'+r.total:l('Nėra','None')}</strong>
        </div>
        {r.total>0&&<div role="meter" aria-label={r.label} aria-valuemin={0} aria-valuemax={r.total} aria-valuenow={r.count}
          className="h-1.5 overflow-hidden rounded-full bg-surface-container-highest">
          <div className="h-full rounded-full bg-primary" style={{width:(100*r.count/r.total)+'%'}} />
        </div>}
      </li>)}
    </ul>:<p className="text-xs text-on-surface-variant">{l('Nėra įrašų šiame laikotarpyje.','No records in this period.')}</p>}
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-on-surface-variant">
      <span>{l('GPS: nevertinta','GPS: not assessed')}</span>
      <span>{q.cadenceLock.checkedNoMatch+q.cadenceLock.possible===0
        ?l('Pulso ir kadencijos sutapimas: nevertintas','Cadence lock: not assessed')
        :l('Galimas pulso ir kadencijos sutapimas: ','Possible cadence lock: ')+q.cadenceLock.possible}</span>
      {hidden>0&&<span>{l('Neįtraukta (visa istorija): ','Excluded (all history): ')}{hidden}</span>}
    </div>
    <InfoDetails label={l('Apie duomenų kokybę','About data quality')}>
      <p>{l('Tik tavo paties pateikti RUNN įrašai iki vakar. Skaičiuojamas laukų užpildymas, o ne jutiklio tikslumas.',
        'Only your own RUNN entries through yesterday. Coverage measures usable fields, not sensor accuracy.')}</p>
      {hidden>0&&<ul>
        <li>{l('Pasikartojantis įrašo ID: ','Repeated record ID: ')}{q.repeatedId}</li>
        <li>{l('Sutampanti data, trukmė ir distancija: ','Matching date, duration and distance: ')}{q.matchingSummary}</li>
        <li>{l('Netinkama trukmė: ','Invalid duration: ')}{q.invalidDuration}</li>
      </ul>}
      {q.withSplits>0&&<ul>
        {q.ineligibleIntent>0&&<li>{l('Intensyvios ar intervalinės treniruotės: ','Hard or interval runs: ')}{q.ineligibleIntent}</li>}
        {q.flags.map(({key,count})=><li key={key}>{flagLabels[key][lt?0:1]}: {count}</li>)}
        <li>{l('Trūksta sugretintų pulso ir kadencijos matavimų: ','No usable aligned HR and cadence samples: ')}{q.cadenceLock.unknown}</li>
      </ul>}
    </InfoDetails>
  </section>;
}
