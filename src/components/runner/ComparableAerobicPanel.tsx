import { useMe } from '../../auth/AuthContext';
import { DataSegments, InfoDetails, MetricTile } from '../VisualEvidence';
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
    {c?<><dl className="grid grid-cols-2 gap-2">
      <MetricTile label={label('Pulso pokytis','Heart-rate change')} value={delta(c.heartRateDeltaBpm)+' '+label('k./min.','bpm')}/>
      <MetricTile label={label('Pulso ir tempo atsiskyrimas','Pace–HR decoupling')} value={delta(c.driftDeltaPercentagePoints)+' '+label('proc. p.','pp')}/>
    </dl>
    <p className="text-xs text-on-surface-variant">{trend.matched} {label('poros','pairs')} · {formatDistance(c.matchedDistanceM,u)} · {formatPace(c.samplePaceSPerKm,u)}</p>
    </>:<div className="space-y-2">
      <p className="text-xs text-on-surface-variant">{label('Palyginamos poros','Comparable pairs')}: <strong>{trend.matched} / {trend.minPairs}</strong></p>
      <DataSegments label={label('Palyginamos poros','Comparable pairs')+': '+trend.matched+' / '+trend.minPairs}
        parts={[{key:'matched',amount:trend.matched,label:label('Rasta','Matched'),variant:'current'},
          {key:'missing',amount:Math.max(0,trend.minPairs-trend.matched),label:label('Trūksta','Missing'),variant:'empty'}]}/>
      <a href="#/adaptive-coach" className="text-xs underline underline-offset-2">{label('Įrašyti tolygų bėgimą','Log a steady run')}</a>
    </div>}
    <InfoDetails label={label('Kaip lyginama','How runs are matched')}>
      <p>{label('Pastarųjų 28 dienų įrašai lyginami su ankstesniais tos pačios grupės bėgimais iki 90 dienų. Reikia tos pačios trasos, panašių sąlygų ir tolygių kilometro atkarpų su pulsu. Panašiu tempu mažesnis pulsas yra stebimas pokytis, ne savaiminis geresnės formos įrodymas.',
        'Runs from the last 28 days are matched to earlier runs up to 90 days back in the same group. Matching requires the same route, similar conditions and steady kilometre splits with heart rate. A lower heart rate at a similar pace is an observation, not proof of improved fitness.')}</p>
    </InfoDetails>
  </section>;
}
