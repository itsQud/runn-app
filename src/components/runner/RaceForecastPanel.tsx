import { useEffect, useState, type FormEvent } from 'react';
import { num, t, useLang } from '../../i18n/i18n';
import { api, errorText, type RaceForecast, type RaceForecastDistance, type RaceForecastEstimate } from '../../lib/api';
import { formatDate, formatRaceTime, parseTime } from '../../lib/format';
import { btn, inputClass } from '../styles';
import { Card, CardTitle, ErrorNote, Field } from '../ui';
import { EstimateRange, InfoDetails } from '../VisualEvidence';

const DISTANCES = [5000,10000,21097.5,42195];
const distanceLabel = (distance: number) => ({
  5000:'5 km',10000:'10 km',21097.5:t('Half marathon'),42195:t('Marathon'),
})[distance] ?? String(distance);
const shortTime = (seconds: number) => formatRaceTime(Math.round(seconds/60)*60);
const longDate = (date: string) => formatDate(date,{year:'numeric', month:'short', day:'numeric'});

const methodLabels = () => ({
  direct:t('Confirmed finish'),vdot:t('VDOT equivalent'),riegel:t('Riegel equivalent'),
  'training-proxy':t('Ordinary training pace'),
});
const factorLabels = () => ({
  'stale-race':t('The latest comparable result is older.'),
  'personal-fatigue-exponent':t('Distance conversion uses your comparable finishes.'),
  'reference-fatigue-exponent':t('Distance conversion uses a reference exponent, not a personal one.'),
  'insufficient-evidence':t('Not enough comparable evidence for this distance.'),
  'ordinary-training-proxy':t('Training-pace scenario, not a prediction of all-out performance.'),
  'multiple-race-anchors':t('Several comparable race results contribute.'),
  'discordant-anchor-excluded':t('A very different result is not used in the combined estimate.'),
  'marathon-specific-load-observed':t('Recent long runs and weekly volume support marathon endurance.'),
  'marathon-specific-load-unconfirmed':t('Marathon-specific endurance is uncertain.'),
  'temporary-recovery-strain':t('Recent signs of temporary fatigue widen the estimate.'),
  'future-assumes-maintained-fitness':t('The scenario assumes you retain current fitness; it does not promise improvement.'),
  'future-assumes-recovery':t('The race-day scenario assumes temporary fatigue has resolved.'),
});

function Estimate({ value, domain, title }: { value: RaceForecastEstimate | null; domain:[number,number]; title:string }) {
  const lt=useLang()==='lt';
  if (!value) return <p className="text-xs text-on-surface-variant">{lt?'Duomenų nepakanka':'Insufficient data'}</p>;
  const range=t('Indicative range: {from} to {to}', {from:shortTime(value.lowerSeconds),to:shortTime(value.upperSeconds)});
  return <div className="min-w-0">
    <strong className="font-headline text-2xl tabular-nums">{shortTime(value.seconds)}</strong>
    <EstimateRange lower={value.lowerSeconds} upper={value.upperSeconds} estimate={value.seconds}
      optimistic={value.optimisticSeconds} domain={domain} label={title+' · '+range}/>
    <div className="flex justify-between gap-2 text-xs tabular-nums text-on-surface-variant" aria-label={range}>
      <span>{shortTime(value.lowerSeconds)}</span><span>{shortTime(value.upperSeconds)}</span>
    </div>
    <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
      <span className="rounded-full border border-outline-variant px-2 py-1">{value.confidence === 'moderate' ? t('Data confidence: moderate') : t('Data confidence: low')}</span>
      {value.optimisticSeconds!=null&&<span className="rounded-full border border-outline-variant px-2 py-1">{t('Optimistic scenario: {time}', {time:shortTime(value.optimisticSeconds)})}</span>}
    </div>
  </div>;
}

export function ForecastEstimatePair({ row, goalDate, compact }: { row: RaceForecastDistance; goalDate: string | null; compact?: boolean }) {
  const ms = methodLabels(), fs = factorLabels();
  const values=(goalDate?[row.today,row.future]:[row.today]).flatMap(v=>v?[v.seconds,v.lowerSeconds,v.upperSeconds,v.optimisticSeconds]:[])
    .filter((v): v is number=>typeof v==='number'&&Number.isFinite(v));
  const min=values.length?Math.min(...values):0, max=values.length?Math.max(...values):0;
  const pad=Math.max(15,(max-min)*.08);
  const domain:[number,number]=[min-pad,max+pad];
  const todayTitle=t('If you raced today');
  const futureTitle=goalDate?t('Scenario on {date}', {date:longDate(goalDate)}):'';

  return <div className="grid gap-3">
    <div className="grid gap-3 min-[480px]:grid-cols-2">
      <div><p className="text-xs font-semibold">{todayTitle}</p><Estimate value={row.today} title={todayTitle} domain={domain} /></div>
      {goalDate && <div>
        <p className="text-xs font-semibold">{futureTitle}</p><Estimate value={row.future} title={futureTitle} domain={domain} />
      </div>}
    </div>
    {!compact && (row.methods.length > 0 || row.factors.length > 0) && <InfoDetails label={t('What this estimate uses')}>
      <ul className="mt-2 list-disc ps-5 text-on-surface-variant">
        {row.methods.map((m,i) => <li key={m.method + m.anchorDate + i}>
          {ms[m.method as keyof typeof ms] ?? m.method}: {shortTime(m.seconds)} ({longDate(m.anchorDate)})
          {m.weight != null && <> · {Math.round(m.weight*100)}%</>}
        </li>)}
        {row.factors.map((f) => fs[f as keyof typeof fs] && <li key={f}>{fs[f as keyof typeof fs]}</li>)}
      </ul>
      {row.change7dS != null ? <p className="mt-2">
        {Math.abs(row.change7dS) < 60 ? t('No material change over 7 days.') : t('Change over 7 days: {change} min', {change: (row.change7dS > 0 ? '+' : '') + Math.round(row.change7dS / 60)})}
      </p> : <p className="mt-2 text-on-surface-variant">{t('No comparable 7-day baseline.')}</p>}
    </InfoDetails>}
  </div>;
}

export function RaceForecastPanel({ data, runnerId, reload }: { data: RaceForecast; runnerId: string; reload: () => void }) {
  const lt=useLang()==='lt';
  const label=(a:string,b:string)=>lt?a:b;
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<string>();
  const path = '/api/runners/' + runnerId + '/race-forecast/finishes';
  const canRecord = !data.deviceHistoryEnabled && data.distances.some((d) => d.today != null);
  const day = data.asOf.slice(0,10);
  useEffect(() => {
    if (canRecord && day) void api('/api/runners/' + runnerId + '/race-forecast/observation', {method:'POST',json:{}}).catch(() => undefined);
  }, [runnerId,day,canRecord]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const date=String(fd.get('date') ?? ''), distanceM=Number(fd.get('distance')), time=String(fd.get('time') ?? '').trim();
    const seconds=/^(?:[0-9]{1,2}:)?[0-5]?[0-9]:[0-5][0-9]$/.test(time) ? parseTime(time) : null;
    if (!seconds) { setError(t('Use h:mm:ss or mm:ss for the finish time.')); return; }
    if (data.finishes.some((r) => r.date===date && r.distanceM===distanceM) &&
        !window.confirm(t('Replace the saved finish for this date and distance?'))) return;
    setBusy(true);setError(undefined);
    try {
      await api(path,{ method:'POST',json:{ date,distanceM,seconds,confirmed: fd.get('confirmed') === 'on' } });
      form.reset();reload();
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm(t('Remove this confirmed finish?'))) return;
    setBusy(true);setError(undefined);
    try { await api(path + '/' + encodeURIComponent(id),{method:'DELETE'});reload(); }
    catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  return <Card className="ritmas-progress-panel">
    <CardTitle>{t('Personal race forecasts')}</CardTitle>
    <InfoDetails label={label('Apie prognozės intervalus','About forecast ranges')}>{t('Ranges are indicative, not calibrated probabilities. Conditions and training can change the result.')} {label('Peržiūrint tos pačios distancijos scenarijus, jų skalė vienoda.','Scenarios for the same distance share an axis.')}</InfoDetails>
    <div className="grid gap-3 md:grid-cols-2">
      {data.distances.map((row) => <section key={row.distanceM} className="min-w-0 rounded-xl border border-outline-variant p-3">
        <h3 className="mb-2 font-semibold">{distanceLabel(row.distanceM)}</h3>
        <ForecastEstimatePair row={row} goalDate={data.goalDate} />
      </section>)}
    </div>
    <details className="mt-4 border-t border-outline-variant pt-3">
      <summary className="cursor-pointer font-semibold">{t('Training data behind the forecast')}</summary>
      <p className="mt-2 text-sm text-on-surface-variant">{data.deviceHistoryEnabled
        ? t('Activity totals reflect available records only, not unrecorded training or rest.')
        : t('Device history is not enabled for these estimates.')}</p>
      <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
        {data.trainingWindows.map((w) => <li key={w.weeks} className="rounded-lg border border-outline-variant p-2">
          <strong>{t('{weeks}-week history', {weeks:w.weeks})}</strong>
          <div>{w.distanceM == null ? t('No observed runs in this window.') : t('{distance} km · {days} days with runs · longest {longest} km', {
            distance:Math.round(w.distanceM/1000),days:w.observedRunDays,longest:Math.round((w.longestM ?? 0)/100)/10,
          })}</div>
        </li>)}
      </ul>
    </details>
    <details className="mt-4 border-t border-outline-variant pt-3">
      <summary className="cursor-pointer font-semibold">{label('Užfiksuotos prognozės ir finišai','Saved estimates and finishes')}</summary>
      <p className="my-2 text-sm text-on-surface-variant">{label(
        'Lyginamas 7–14 dienų iki starto išsaugotas tos pačios distancijos „Jei bėgtum šiandien“ įvertis, ne varžybų dienos prognozė. Senų įverčių iš naujo neskaičiuojame.',
        'This compares the same-distance “If you raced today” estimate saved 7–14 days before the race, not a race-day forecast. Old estimates are never reconstructed.')}</p>
      {!data.savedComparisons?.length?<p className="text-sm">{label('Per pastarąsias 90 dienų nėra patvirtintų finišų palyginimui.',
        'No confirmed finishes in the last 90 days are available for comparison.')}</p>:
        <ul className="space-y-2 text-sm">{data.savedComparisons.map(r=><li key={r.finishId} className="rounded-lg border border-outline-variant p-2.5">
          <strong>{longDate(r.raceDate)} · {distanceLabel(r.distanceM)}</strong>
          <div>{label('Faktinis finišas:','Actual finish:')} {formatRaceTime(r.actualSeconds)}</div>
          {r.snapshot?<><div>{label('Išsaugotas įvertis:','Saved estimate:')} {formatRaceTime(r.snapshot.seconds)} · {longDate(r.snapshot.date)} ({r.snapshot.daysBefore} {label('d. iki starto','days before')})</div>
            <div>{label('Paklaida:','Error:')} {r.snapshot.errorSeconds===0?label('sutapo','exact match'):
              <>{formatRaceTime(Math.abs(r.snapshot.errorSeconds))} {r.snapshot.errorSeconds>0?label('lėčiau','slower'):label('greičiau','faster')} · {num(r.snapshot.absErrorPct,1)}%</>}</div>
          </>:<div className="text-on-surface-variant">{label('Šiam finišui tinkamo ankstesnio įverčio nėra.','No eligible earlier estimate for this finish.')}</div>}
        </li>)}</ul>}
    </details>
    <details className="mt-4 border-t border-outline-variant pt-3">
      <summary className="cursor-pointer font-semibold">{t('Manage confirmed race finishes')}</summary>
      <p className="my-2 text-sm text-on-surface-variant">{t('Enter official finish times, not watch moving time. Only you can manage these records.')}</p>
      <ErrorNote message={error} />
      <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => void save(e)}>
        <Field label={t('Race date')}><input name="date" type="date" max={data.asOf.slice(0,10)} required className={inputClass} /></Field>
        <Field label={t('Distance')}><select name="distance" className={inputClass}>{DISTANCES.map((d) => <option key={d} value={d}>{distanceLabel(d)}</option>)}</select></Field>
        <Field label={t('Official finish time')}><input name="time" placeholder="3:30:00" required className={inputClass} /></Field>
        <label className="flex items-start gap-2 text-sm sm:col-span-3"><input type="checkbox" name="confirmed" required />{t('This is a confirmed race result.')}</label>
        <button type="submit" className={btn.primary} disabled={busy}>{t('Save race finish')}</button>
      </form>
      {data.finishes.length > 0 && <ul className="mt-4 space-y-2 text-sm">
        {data.finishes.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-2">
          <span>{longDate(r.date)} · {distanceLabel(r.distanceM)} · {formatRaceTime(r.seconds)}</span>
          <button type="button" className={btn.ghost} disabled={busy} onClick={() => void remove(r.id)}>{t('Remove')}</button>
        </li>)}
      </ul>}
    </details>
  </Card>;
}
