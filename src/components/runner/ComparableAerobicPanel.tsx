import { useMe } from '../../auth/AuthContext';
import { num, useLang } from '../../i18n/i18n';
import { formatDistance,formatPace } from '../../lib/format';
import type { comparableAerobicTrend } from '../../../server/adaptiveCoach/aerobicTrend';

export type ComparableAerobicTrend=ReturnType<typeof comparableAerobicTrend>;

export function ComparableAerobicPanel({trend}:{trend:ComparableAerobicTrend}) {
  const lt=useLang()==='lt',u=useMe().units;
  const label=(a:string,b:string)=>lt?a:b;
  const delta=(n:number)=>`${n>0?'+':''}${num(n,1)}`;
  const c=trend.comparison;
  return <section className="space-y-2 rounded-xl border border-outline-variant bg-surface-container p-3 sm:p-4">
    <h4 className="font-headline text-lg text-on-surface">{label('Palyginami aerobiniai bėgimai','Comparable aerobic runs')}</h4>
    {c?<><dl className="grid grid-cols-2 gap-3 text-sm">
      <div><dt className="text-on-surface-variant">{label('Pulso pokytis panašiu tempu','Heart-rate change at comparable pace')}</dt>
        <dd className="font-semibold">{delta(c.heartRateDeltaBpm)} {label('k./min.','bpm')}</dd></div>
      <div><dt className="text-on-surface-variant">{label('Pulso ir tempo atsiskyrimo pokytis','Pace–heart rate decoupling change')}</dt>
        <dd className="font-semibold">{delta(c.driftDeltaPercentagePoints)} {label('proc. p.','pp')}</dd></div>
    </dl>
    <p className="text-xs text-on-surface-variant">{trend.matched} {label('poros įrašų vienodomis sąlygomis','pairs logged in comparable conditions')} · {formatDistance(c.matchedDistanceM,u)} · {formatPace(c.samplePaceSPerKm,u)}</p>
    </>:<p className="text-sm text-on-surface-variant">{label(
      `Dar trūksta palyginamų bėgimų: rasta ${trend.matched} iš ${trend.minPairs} reikalingų porų.`,
      `Not enough comparable runs yet: ${trend.matched} of ${trend.minPairs} required pairs matched.`)}</p>}
    <details className="text-xs text-on-surface-variant">
      <summary className="cursor-pointer">{label('Kaip lyginama','How runs are matched')}</summary>
      <p className="mt-1">{label('Pastarųjų 28 dienų įrašai lyginami su ankstesniais tos pačios grupės bėgimais iki 90 dienų. Reikia tos pačios trasos, panašių sąlygų ir tolygių kilometro atkarpų su pulsu. Panašiu tempu mažesnis pulsas yra stebimas pokytis, ne savaiminis geresnės formos įrodymas.',
        'Runs from the last 28 days are matched to earlier runs up to 90 days back in the same group. Matching requires the same route, similar conditions and steady kilometre splits with heart rate. A lower heart rate at a similar pace is an observation, not proof of improved fitness.')}</p>
      {!c&&<a href="#/adaptive-coach" className="underline underline-offset-2">{label('Įrašyti jau atliktą tolygų bėgimą','Log an already completed steady run')}</a>}
    </details>
  </section>;
}
