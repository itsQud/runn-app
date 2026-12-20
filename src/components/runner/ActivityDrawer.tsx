// Side drawer (90% of the screen) with everything recorded for one activity.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSection } from '../../lib/sections';
import { useMe } from '../../auth/AuthContext';
import { ActivityInsightPanel } from './RunnTrainer';
import type { Activity, Source } from '../../lib/api';
import { formatDate, formatDistance, formatDuration, formatPace, metresToUnit, unitLabel } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { num, stored, t, tMaybe, useLang } from '../../i18n/i18n';
import { MetricStack, RouteMap, type MetricMeta } from '../activityCharts';
import { TONE_COLOR, type Band, type Tone } from '../chartBands';
import { ErrorNote, Icon, Loading } from '../ui';
import { btn } from '../styles';
import { InfoDetails } from '../VisualEvidence';

interface Lap {
  index: number;
  distanceM: number;
  durationS: number;
  avgHr?: number;
  avgPower?: number;
  avgCadence?: number;
  elevationGainM?: number;
}
interface Details {
  source: Source | 'demo';
  time: number[];
  distance: (number | null)[];
  series: Record<string, (number | null)[]>;
  route: [number, number][] | null;
  splits: Lap[];
  laps: Lap[];
  summary: Record<string, number>;
}
interface Paces {
  easySlow: number;
  easyFast: number;
  tempo: number;
  threshold: number;
  interval: number;
}
interface Response {
  activity: Activity;
  details: Details | null;
  maxHr: number | null;
  vdot: number | null;
  paces: Paces | null;
}

/** Garmin's default heart-rate zones (% of max HR) with Garmin's colours: grey, blue, green, orange, red. */
const HR_ZONES = [
  { from: 0.5, to: 0.6, color: '#8e8e93', name: () => t('Warm up') },
  { from: 0.6, to: 0.7, color: '#1f7ae0', name: () => t('Easy') },
  { from: 0.7, to: 0.8, color: '#1e9e55', name: () => t('Aerobic') },
  { from: 0.8, to: 0.9, color: '#f08c00', name: () => t('Threshold') },
  { from: 0.9, to: 10, color: '#e03131', name: () => t('Maximum') },
];
const hrBands = (maxHr: number): Band[] =>
  HR_ZONES.map((z, i) => ({ from: i === 0 ? null : Math.round(z.from * maxHr), to: i === 4 ? null : Math.round(z.to * maxHr), tone: 'zone' as Tone, color: z.color, label: `${i + 1} · ${z.name()}` }));

/** Good / fair / weak bands for running form, from Garmin's own colour gauges. */
const g = (good: [number | null, number | null], ok: [number | null, number | null][], bad: [number | null, number | null][]): Band[] => [
  { from: good[0], to: good[1], tone: 'good', label: t('Good') },
  ...ok.map(([from, to]) => ({ from, to, tone: 'ok' as Tone, label: t('Fair') })),
  ...bad.map(([from, to]) => ({ from, to, tone: 'bad' as Tone, label: t('Weak') })),
];
const FORM_BANDS: Record<string, Band[]> = {
  cadence: g([174, null], [[164, 174]], [[null, 164]]),
  groundContactTime: g([null, 240], [[240, 272]], [[272, null]]),
  verticalOscillation: g([null, 8.2], [[8.2, 9.8]], [[9.8, null]]),
  verticalRatio: g([null, 7.5], [[7.5, 8.7]], [[8.7, null]]),
  groundContactBalance: g([49.2, 50.8], [[48.5, 49.2], [50.8, 51.5]], [[null, 48.5], [51.5, null]]),
  performanceCondition: g([2, null], [[-2, 2]], [[null, -2]]),
  stamina: g([50, null], [[25, 50]], [[null, 25]]),
  potentialStamina: g([50, null], [[25, 50]], [[null, 25]]),
};
/** The runner's own pace zones (s/km), slowest first. */
const paceBands = (p: Paces): Band[] => [
  { from: p.easySlow, to: null, tone: 'zone', color: '#8e8e93', label: t('Very slow') },
  { from: p.easyFast, to: p.easySlow, tone: 'zone', color: '#1f7ae0', label: t('Easy') },
  { from: p.threshold, to: p.easyFast, tone: 'zone', color: '#1e9e55', label: t('Steady') },
  { from: p.interval, to: p.threshold, tone: 'zone', color: '#f08c00', label: t('Tempo') },
  { from: null, to: p.interval, tone: 'zone', color: '#e03131', label: t('Fast') },
];

const fixed = (d: number) => (v: number) => num(v, d);

/** How each recorded metric is labelled and shown. Unknown Garmin metrics still get a chart. */
function metricCatalog(units: 'km' | 'mi'): Record<string, Omit<MetricMeta, 'key'>> {
  // Speed (m/s) → seconds per km; formatPace shows it per km or per mile.
  const paceFrom = (speed: number) => (speed > 0.6 ? 1000 / speed : null);
  const pace = (sPerKm: number) => formatPace(sPerKm, units).split(' ')[0];
  return {
    speed: { label: t('Pace'), unit: `/${unitLabel(units)}`, transform: paceFrom, format: pace, invert: true },
    gradeAdjustedSpeed: { label: t('Grade adjusted pace'), unit: `/${unitLabel(units)}`, transform: paceFrom, format: pace, invert: true },
    heartRate: { label: t('Heart rate'), unit: t('bpm'), format: fixed(0) },
    power: { label: t('Running power'), unit: 'W', format: fixed(0) },
    cadence: { label: t('Cadence'), unit: t('spm'), format: fixed(0) },
    elevation: { label: t('Elevation'), unit: units === 'mi' ? 'ft' : 'm', transform: (m) => (units === 'mi' ? m * 3.28084 : m), format: fixed(0) },
    groundContactTime: { label: t('Ground contact time'), unit: 'ms', format: fixed(0) },
    groundContactBalance: { label: t('Ground contact balance (left)'), unit: '%', format: fixed(1) },
    verticalOscillation: { label: t('Vertical oscillation'), unit: 'cm', format: fixed(1) },
    verticalRatio: { label: t('Vertical ratio'), unit: '%', format: fixed(1) },
    strideLength: { label: t('Stride length'), unit: 'm', transform: (cm) => cm / 100, format: fixed(2) },
    respirationRate: { label: t('Respiration rate'), unit: t('brpm'), format: fixed(0) },
    performanceCondition: { label: t('Performance condition'), unit: '', format: (v) => (v > 0 ? `+${num(v, 0)}` : num(v, 0)) },
    temperature: { label: t('Temperature'), unit: '°C', format: fixed(1) },
    grade: { label: t('Grade'), unit: '%', format: fixed(1) },
    stamina: { label: t('Stamina'), unit: '%', format: fixed(0) },
    potentialStamina: { label: t('Potential stamina'), unit: '%', format: fixed(0) },
    bodyBattery: { label: t('Body Battery'), unit: '', format: fixed(0) },
  };
}
const ORDER = ['speed', 'heartRate', 'power', 'cadence', 'elevation', 'gradeAdjustedSpeed', 'groundContactTime', 'verticalOscillation', 'verticalRatio', 'strideLength', 'groundContactBalance', 'respirationRate', 'performanceCondition', 'stamina', 'potentialStamina', 'temperature', 'grade', 'bodyBattery'];
const prettify = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface-container-low p-4">
      <p className="text-xs font-label text-on-surface-variant">{label}</p>
      <p className="mt-1 font-headline text-2xl text-on-surface tabular-nums">{value}</p>
      {sub && <p className="text-xs font-label text-on-surface-variant">{sub}</p>}
    </div>
  );
}

/** Time in each heart-rate zone (% of max heart rate), from every sample. */
function HrZones({ time, hr, maxHr }: { time: number[]; hr: (number | null)[]; maxHr: number }) {
  const zones = useMemo(() => {
    const bounds = [...HR_ZONES.map((z) => z.from), 10];
    const secs = [0, 0, 0, 0, 0];
    for (let i = 1; i < hr.length; i++) {
      const v = hr[i];
      if (v == null) continue;
      const f = v / maxHr;
      const z = bounds.findIndex((b, j) => j < 5 && f >= b && f < bounds[j + 1]);
      if (z >= 0) secs[z] += Math.min(30, time[i] - time[i - 1]);
    }
    const total = secs.reduce((s, v) => s + v, 0) || 1;
    return secs.map((s, i) => ({ zone: i + 1, secs: s, share: s / total, from: Math.round(bounds[i] * maxHr), to: i < 4 ? Math.round(bounds[i + 1] * maxHr) - 1 : maxHr }));
  }, [time, hr, maxHr]);
  return (
    <ul className="space-y-2">
      {zones.map((z) => (
        <li key={z.zone} className="grid grid-cols-[112px_1fr_96px] items-center gap-3 text-sm font-label">
          <span className="text-on-surface leading-tight">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: HR_ZONES[z.zone - 1].color }} />
              {z.zone} · {HR_ZONES[z.zone - 1].name()}
            </span>
            <span className="text-xs text-on-surface-variant">{z.from}–{z.to}</span>
          </span>
          <span className="h-3 rounded-full bg-surface-container-high overflow-hidden" role="img" aria-label={`${t('Zone {n}', { n: z.zone })}: ${Math.round(z.share * 100)}%`}>
            <span className="block h-full rounded-full" style={{ width: `${z.share * 100}%`, background: HR_ZONES[z.zone - 1].color }} />
          </span>
          <span className="text-right tabular-nums text-on-surface">
            {formatDuration(z.secs)} <span className="text-xs text-on-surface-variant">{Math.round(z.share * 100)}%</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

interface Finding {
  tone: Exclude<Tone, 'zone'>;
  title: string;
  text: string;
  /** Informational line: own icon, no good/weak colour. */
  icon?: string;
}

/** Physical condition from this recording: aerobic base (heart-rate drift), effort, running form. */
function conditionFindings(d: Details, isRun: boolean, maxHr: number | null, vdot: number | null): Finding[] {
  const out: Finding[] = [];
  const hr = d.series.heartRate;
  const speed = d.series.speed;
  const dur = d.time.length ? d.time[d.time.length - 1] - d.time[0] : 0;

  // Aerobic base: on a steady run of 20+ minutes, how much more heart rate the same pace costs at the end.
  if (isRun && hr && speed && dur >= 20 * 60) {
    const half = d.time[0] + dur / 2;
    const start = d.time[0] + Math.min(600, dur * 0.15); // skip the warm-up
    const eff = (from: number, to: number) => {
      let sp = 0;
      let h = 0;
      let n = 0;
      for (let i = 0; i < d.time.length; i++) {
        if (d.time[i] < from || d.time[i] >= to || hr[i] == null || speed[i] == null || speed[i]! < 1) continue;
        sp += speed[i]!;
        h += hr[i]!;
        n++;
      }
      return n > 30 ? sp / h : null;
    };
    const e1 = eff(start, half);
    const e2 = eff(half, d.time[0] + dur);
    if (e1 && e2) {
      const drift = Math.round((1 - e2 / e1) * 1000) / 10;
      const tone = drift < 5 ? 'good' : drift < 10 ? 'ok' : 'bad';
      out.push({
        tone,
        title: t('Aerobic base'),
        text:
          tone === 'good'
            ? t('Heart rate stayed steady for the pace (drift {n} %): a good aerobic base.', { n: num(Math.max(0, drift), 1) })
            : tone === 'ok'
              ? t('Heart rate crept up {n} % for the same pace in the second half. More easy runs will help.', { n: num(drift, 1) })
              : t('Heart rate rose {n} % for the same pace: tiredness, heat or too little easy running.', { n: num(drift, 1) }),
      });
    }
  }

  // Effort: where the heart rate spent its time.
  if (hr && maxHr) {
    const secs = [0, 0, 0, 0, 0];
    for (let i = 1; i < hr.length; i++) {
      const v = hr[i];
      if (v == null) continue;
      const z = HR_ZONES.findIndex((zz) => v / maxHr >= zz.from && v / maxHr < zz.to);
      if (z >= 0) secs[z] += Math.min(30, d.time[i] - d.time[i - 1]);
    }
    const total = secs.reduce((x, y) => x + y, 0);
    if (total > 300) {
      const easy = (secs[0] + secs[1]) / total;
      const hard = (secs[3] + secs[4]) / total;
      const main = secs.indexOf(Math.max(...secs));
      out.push({
        tone: 'good',
        icon: 'favorite',
        title: t('Effort'),
        text:
          hard >= 0.4
            ? t('A hard session: {n} % of the time in zones 4–5. Give yourself an easy day after it.', { n: Math.round(hard * 100) })
            : easy >= 0.7
              ? t('An easy session: {n} % of the time in zones 1–2. This is what builds endurance.', { n: Math.round(easy * 100) })
              : t('Mostly in zone {z} ({name}).', { z: main + 1, name: HR_ZONES[main].name() }),
      });
    }
  }

  // Running form: Garmin's running dynamics against Garmin's gauges.
  if (isRun) {
    const avgOf = (k: string) => {
      const v = (d.series[k] ?? []).filter((x): x is number => x != null && x > 0);
      return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null;
    };
    const checks: [string, number | null, Band[]][] = [
      [t('cadence'), avgOf('cadence'), FORM_BANDS.cadence],
      [t('ground contact'), avgOf('groundContactTime'), FORM_BANDS.groundContactTime],
      [t('bounce'), avgOf('verticalOscillation'), FORM_BANDS.verticalOscillation],
    ];
    const graded = checks
      .filter(([, v]) => v != null)
      .map(([name, v, bands]) => ({ name, tone: (bands.find((b) => (b.from == null || v! >= b.from) && (b.to == null || v! < b.to))?.tone ?? 'ok') as Exclude<Tone, 'zone'> }));
    if (graded.length) {
      const weak = graded.filter((x) => x.tone === 'bad').map((x) => x.name);
      const fair = graded.filter((x) => x.tone === 'ok').map((x) => x.name);
      const tone = weak.length ? 'bad' : fair.length ? 'ok' : 'good';
      out.push({
        tone,
        title: t('Running form'),
        text: tone === 'good' ? t('Cadence and form are in Garmin’s good range.') : t('To work on: {list}.', { list: [...weak, ...fair].join(', ') }),
      });
    }
  }

  if (vdot) out.push({ tone: 'good', icon: 'trending_up', title: t('Fitness now'), text: t('Your current fitness: VDOT {n}. The pace zones on the pace chart come from it.', { n: num(vdot, 1) }) });
  return out;
}

function ConditionPanel({ details, isRun, maxHr, vdot }: { details: Details; isRun: boolean; maxHr: number | null; vdot: number | null }) {
  const findings = useMemo(() => conditionFindings(details, isRun, maxHr, vdot), [details, isRun, maxHr, vdot]);
  if (!findings.length) return null;
  const icon = { good: 'check_circle', ok: 'error', bad: 'cancel' } as const;
  return (
    <section className="space-y-3">
      <h3 className="font-headline text-lg text-on-surface">{t('Physical condition')}</h3>
      <ul className="grid gap-3 md:grid-cols-2">
        {findings.map((f) => (
          <li key={f.title} className="flex gap-3 rounded-2xl bg-surface-container-low p-4">
            <span aria-hidden className="material-symbols-outlined shrink-0" style={{ fontSize: 22, color: f.icon ? 'var(--color-primary)' : TONE_COLOR[f.tone] }}>
              {f.icon ?? icon[f.tone]}
            </span>
            <span>
              <span className="block font-label text-sm font-semibold text-on-surface">{f.title}</span>
              <span className="block text-sm font-body text-on-surface-variant">{f.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LapTable({ laps, units, title }: { laps: Lap[]; units: 'km' | 'mi'; title: string }) {
  const paces = laps.map(l=>Number.isFinite(l.distanceM)&&Number.isFinite(l.durationS)&&l.distanceM>50&&l.durationS>0 ? l.durationS/(l.distanceM/1000) : null);
  const valid = paces.filter((p): p is number => p != null);
  const fastest = Math.min(...valid);
  return (
    <section className="space-y-3">
      <h3 className="font-headline text-lg text-on-surface">{title}</h3>
      <div className="overflow-x-auto rounded-2xl border border-outline-variant/30">
        <table className="w-full text-sm font-label tabular-nums">
          <thead className="bg-surface-container-low text-xs text-on-surface-variant">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">#</th>
              <th className="px-3 py-2 text-right font-semibold">{t('Distance')}</th>
              <th className="px-3 py-2 text-right font-semibold">{t('Time')}</th>
              <th className="px-3 py-2 text-left font-semibold">{t('Pace')}</th>
              <th className="px-3 py-2 text-right font-semibold">{t('Heart rate')}</th>
              <th className="px-3 py-2 text-right font-semibold">{t('Power')}</th>
              <th className="px-3 py-2 text-right font-semibold">{t('Cadence')}</th>
              <th className="px-3 py-2 text-right font-semibold">{t('Elev. gain')}</th>
            </tr>
          </thead>
          <tbody>
            {laps.map((l, i) => {
              const p = paces[i];
              // Bar length represents speed relative to the fastest recorded lap.
              const share=p==null?null:fastest/p;
              return (
                <tr key={l.index} className="border-t border-outline-variant/20">
                  <td className="px-3 py-2 text-on-surface-variant">{l.index}</td>
                  <td className="px-3 py-2 text-right">{formatDistance(l.distanceM, units, 2)}</td>
                  <td className="px-3 py-2 text-right">{formatDuration(l.durationS)}</td>
                  <td className="px-3 py-2 min-w-40">
                    <div className="flex items-center gap-2">
                      <span className="w-16">{p != null ? formatPace(p, units) : '–'}</span>
                      {share!==null&&<span className="h-2 flex-1 rounded-full bg-surface-container-high" aria-hidden="true">
                        <span className="block h-full rounded-full bg-[var(--color-chart)]" style={{width:share*100+'%'}} />
                      </span>}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right">{l.avgHr != null ? num(l.avgHr, 0) : '–'}</td>
                  <td className="px-3 py-2 text-right">{l.avgPower != null ? `${num(l.avgPower, 0)} W` : '–'}</td>
                  <td className="px-3 py-2 text-right">{l.avgCadence != null ? num(l.avgCadence, 0) : '–'}</td>
                  <td className="px-3 py-2 text-right">{l.elevationGainM != null ? `${num(units === 'mi' ? l.elevationGainM * 3.28084 : l.elevationGainM, 0)} ${units === 'mi' ? 'ft' : 'm'}` : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ActivityDrawer({ runnerId, activityId, onClose }: { runnerId: string; activityId: string; onClose: () => void }) {
  const lt=useLang()==='lt';
  const me = useMe();
  const units = me.units;
  const showInsights = useSection('activity.insights');
  const { data, error, loading, reload } = useApi<Response>(`/api/runners/${runnerId}/activities/${encodeURIComponent(activityId)}`);
  const [xMode, setXMode] = useState<'distance' | 'time'>('distance');
  const [hover, setHover] = useState<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    panel.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const d = data?.details ?? null;
  const a = data?.activity;
  const catalog = useMemo(() => metricCatalog(units), [units]);
  const metrics = useMemo<MetricMeta[]>(() => {
    if (!d) return [];
    const isRun = a?.isRun ?? true;
    const maxHr = data?.maxHr ?? d.summary.maxHr;
    // Pace and running form say nothing for strength, cycling or other non-runs.
    const runOnly = new Set(['speed', 'gradeAdjustedSpeed', 'groundContactTime', 'groundContactBalance', 'verticalOscillation', 'verticalRatio', 'strideLength']);
    const keys = Object.keys(d.series)
      .filter((k) => isRun || !runOnly.has(k))
      .sort((x, y) => (ORDER.indexOf(x) + 1 || 99) - (ORDER.indexOf(y) + 1 || 99));
    return keys.map((key) => {
      const base: MetricMeta = { key, ...(catalog[key] ?? { label: prettify(key), unit: '', format: fixed(1) }) };
      if (key === 'heartRate' && maxHr) return { ...base, bands: hrBands(maxHr) };
      if (key === 'speed' && data?.paces && units === 'km') return { ...base, bands: paceBands(data.paces), smooth: 30 };
      if (isRun && FORM_BANDS[key]) return { ...base, bands: FORM_BANDS[key] };
      return base;
    });
  }, [d, a, data, catalog, units]);
  const hasDistance = Boolean(d?.distance.some((v) => v != null));
  const mode = hasDistance ? xMode : 'time';
  const toUnit = useMemo(() => (m: number) => metresToUnit(m, units), [units]);
  const s = d?.summary ?? {};

  const hoverRoutePoint = useMemo(() => {
    if (hover == null || !d?.route || !d.time.length) return null;
    return d.route[Math.min(d.route.length - 1, Math.round((hover / (d.time.length - 1)) * (d.route.length - 1)))];
  }, [hover, d]);

  return (
    <div className="fixed inset-0 z-[120] flex justify-end bg-inverse-surface/40 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="activity-title"
        onMouseDown={(e) => e.stopPropagation()}
        className="relative h-full w-full sm:w-[90vw] bg-surface shadow-2xl flex flex-col outline-none animate-[drawer-in_0.35s_cubic-bezier(0.2,0.7,0.2,1)]"
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-4 border-b border-outline-variant/20 bg-surface-container-lowest px-5 py-4 md:px-8">
          <div className="min-w-0">
            {a && (
              <p className="text-xs font-label text-on-surface-variant">
                {formatDate(a.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · {a.start.slice(11, 16)} · {tMaybe(a.type)} · {a.sources.map((x) => ({ garmin: 'Garmin', strava: 'Strava', suunto: 'Suunto', whoop: 'WHOOP', oura: 'Oura' })[x]).join(' + ')}
              </p>
            )}
            <h2 id="activity-title" className="font-headline text-2xl md:text-3xl text-on-surface truncate">
              {a ? stored(a.name) : t('Activity')}
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="rounded-full p-2 text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface">
            <Icon name="close" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-6 md:px-8 space-y-8">
          {loading && !data && <Loading label={t('Loading the recording…')} />}
          <ErrorNote message={error} onRetry={reload} />
          {a && (
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
              <Stat label={t('Distance')} value={a.distanceM != null ? formatDistance(a.distanceM, units, 2) : '–'} />
              <Stat label={t('Time')} value={a.durationS != null ? formatDuration(a.durationS) : '–'} />
              <Stat label={t('Avg pace')} value={a.paceSPerKm ? formatPace(a.paceSPerKm, units) : '–'} />
              <Stat label={t('Heart rate')} value={s.avgHr ?? a.avgHr ? `${num(s.avgHr ?? a.avgHr!, 0)}` : '–'} sub={s.maxHr || a.maxHr ? t('max {n} bpm', { n: num(s.maxHr ?? a.maxHr!, 0) }) : undefined} />
            </div>
          )}

          {data && !d && <p className="text-sm font-body text-on-surface-variant">{t('No detailed recording is available for this activity.')}</p>}

          {d && a && <ConditionPanel details={d} isRun={a.isRun} maxHr={data?.maxHr ?? s.maxHr ?? null} vdot={data?.vdot ?? null} />}

          {d && (
            <div className="grid gap-8 xl:grid-cols-[1fr_380px]">
              <section className="space-y-4 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-headline text-lg text-on-surface">{t('Recording')}</h3>
                  <div className="flex items-center gap-3">
                    <p className="text-xs font-label text-on-surface-variant tabular-nums">
                      {hover != null
                        ? `${d.distance[hover] != null ? formatDistance(d.distance[hover], units, 2) : ''} · ${formatDuration(d.time[hover])}`
                        : t('{n} data points · hover a chart to compare', { n: num(d.time.length, 0) })}
                    </p>
                    {hasDistance && (
                      <div className="inline-flex rounded-full bg-surface-container p-0.5" role="group" aria-label={t('X axis')}>
                        {(['distance', 'time'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            aria-pressed={mode === m}
                            onClick={() => setXMode(m)}
                            className={`rounded-full px-3 py-1 text-xs font-label font-semibold ${mode === m ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant'}`}
                          >
                            {m === 'distance' ? t('Distance') : t('Time')}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <MetricStack metrics={metrics} series={d.series} time={d.time} distance={d.distance} xMode={mode} hover={hover} onHover={setHover} unitLabel={unitLabel(units)} toUnit={toUnit} />
              </section>

              <aside className="space-y-8 min-w-0">
                {d.route && (
                  <section className="space-y-3">
                    <h3 className="font-headline text-lg text-on-surface">{t('Route')}</h3>
                    <RouteMap route={d.route} hoverPoint={hoverRoutePoint} />
                    <p className="text-xs font-label text-on-surface-variant flex gap-4">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#1b6d24]" /> {t('Start')}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-3 w-3 rounded-full border-[3px] border-on-surface bg-surface-container-lowest" /> {t('Finish')}
                      </span>
                    </p>
                  </section>
                )}
                {d.series.heartRate && (data?.maxHr ?? s.maxHr) && (
                  <section className="space-y-3">
                    <h3 className="font-headline text-lg text-on-surface">{t('Heart rate zones')}</h3>
                    <HrZones time={d.time} hr={d.series.heartRate} maxHr={(data?.maxHr ?? s.maxHr)!} />
                    <p className="text-xs font-label text-on-surface-variant">{t('Garmin zones: % of your max heart rate ({n} bpm).', { n: num((data?.maxHr ?? s.maxHr)!, 0) })}</p>
                  </section>
                )}
              </aside>
            </div>
          )}

          {d && d.splits.length > 0 && <LapTable laps={d.splits} units={units} title={units === 'mi' ? t('Splits') : t('Kilometre splits')} />}
          {d && d.laps.length > 1 && <LapTable laps={d.laps} units={units} title={t('Laps from the device')} />}
          {a&&[s.avgPower,s.normalizedPower,s.avgCadence,s.elevationGain??a.elevationM,s.calories??a.calories,s.aerobicTrainingEffect,s.anaerobicTrainingEffect,s.vo2Max,s.trainingStressScore,s.avgGroundContactTime,s.avgVerticalOscillation,s.avgStrideLength,s.avgVerticalRatio,s.relativeEffort].some(v=>v!=null)&&
            <InfoDetails label={lt?'Papildomi veiklos rodikliai':'Additional activity metrics'}>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {s.avgPower != null && <Stat label={t('Running power')} value={`${num(s.avgPower, 0)} W`} sub={s.maxPower ? t('max {n} W', { n: num(s.maxPower, 0) }) : undefined} />}
              {s.normalizedPower != null && <Stat label={t('Normalized power')} value={`${num(s.normalizedPower, 0)} W`} />}
              {s.avgCadence != null && <Stat label={t('Cadence')} value={num(s.avgCadence, 0)} sub={t('spm')} />}
              {(s.elevationGain ?? a.elevationM) != null && <Stat label={t('Elevation gain')} value={`${num(units === 'mi' ? (s.elevationGain ?? a.elevationM!) * 3.28084 : (s.elevationGain ?? a.elevationM!), 0)} ${units === 'mi' ? 'ft' : 'm'}`} />}
              {(s.calories ?? a.calories) != null && <Stat label={t('Calories')} value={num(s.calories ?? a.calories!, 0)} />}
              {s.aerobicTrainingEffect != null && <Stat label={t('Aerobic training effect')} value={num(s.aerobicTrainingEffect, 1)} />}
              {s.anaerobicTrainingEffect != null && <Stat label={t('Anaerobic training effect')} value={num(s.anaerobicTrainingEffect, 1)} />}
              {s.vo2Max != null && <Stat label="VO₂ max" value={num(s.vo2Max, 0)} />}
              {s.trainingStressScore != null && <Stat label={t('Training stress score')} value={num(s.trainingStressScore, 0)} />}
              {s.avgGroundContactTime != null && <Stat label={t('Ground contact time')} value={`${num(s.avgGroundContactTime, 0)} ms`} />}
              {s.avgVerticalOscillation != null && <Stat label={t('Vertical oscillation')} value={`${num(s.avgVerticalOscillation, 1)} cm`} />}
              {s.avgStrideLength != null && <Stat label={t('Stride length')} value={`${num(s.avgStrideLength > 10 ? s.avgStrideLength / 100 : s.avgStrideLength, 2)} m`} />}
              {s.avgVerticalRatio != null && <Stat label={t('Vertical ratio')} value={`${num(s.avgVerticalRatio, 1)} %`} />}
              {s.relativeEffort != null && <Stat label={t('Relative effort')} value={num(s.relativeEffort, 0)} />}
              </div>
            </InfoDetails>}
          {a && showInsights && <ActivityInsightPanel runnerId={runnerId} activityId={activityId} />}
          {d?.source === 'demo' && <p className="text-xs font-label text-on-surface-variant">{t('Demo activity: the recording is generated for trying out this screen.')}</p>}
          <div className="pb-4">
            <button type="button" className={btn.secondary} onClick={onClose}>
              {t('Close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
