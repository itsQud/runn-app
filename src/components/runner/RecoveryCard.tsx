// Sleep and recovery from the watch: this morning compared with the runner's own normal and with the
// day and week before; tap a figure for its last two weeks (days without data are marked). From Garmin
// WHOOP and/or Oura: Body Battery, WHOOP recovery and strain, and Oura readiness are shown only when there is data for them.
// Sleep opens the last 7 nights by the hour, with the runner's need, the healthy range and tonight's bedtime.
// For the runner, a one-tap way to make a hard day easy.
import { useState } from 'react';
import { api, errorText, type Readiness, type ReadinessLevel, type SleepSummary, type WellnessDay, type WellnessOverview } from '../../lib/api';
import { addDays, formatDate, todayIso } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { num, t } from '../../i18n/i18n';
import { Card, CardTitle, ErrorNote, Icon, Loading, MainCard } from '../ui';
import { btn, hero, SERIES } from '../styles';
import { NoticeCard } from '../NoticeCard';
import { SleepPanel } from './SleepPanel';

// Only a grey "!" next to the title when recovery isn't good; the words are its label for screen readers.
const LEVEL: Record<ReadinessLevel, { label: () => string; icon: string }> = {
  good: { label: () => t('Recovered'), icon: 'check_circle' },
  fair: { label: () => t('A bit tired'), icon: 'error' },
  poor: { label: () => t('Not recovered'), icon: 'error' },
};

const fmtSleep = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return m === 60 ? t('{h} h', { h: h + 1 }) : m ? t('{h} h {m} min', { h, m }) : t('{h} h', { h });
};

type MetricKey = 'sleep' | 'restingHr' | 'hrv' | 'bodyBattery' | 'recovery' | 'strain' | 'readiness';

interface Metric {
  key: MetricKey;
  icon: string;
  label: () => string;
  value: (d: WellnessDay) => number | null;
  fmt: (v: number) => string;
  /** Formats a difference ("+25 min", "−3"). */
  delta: (v: number) => string;
  unit?: () => string;
  /** Bars from zero (sleep, Body Battery) or a line in a padded range (heart rate, HRV). */
  bars: boolean;
  max?: number;
  /** Shown only when some day has a value (the metric comes from one source only). */
  optional?: boolean;
  ref?: (r: Readiness, s: SleepSummary | null) => { value?: number; band?: [number, number]; label: string } | null;
}

const sign = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '±');

const METRICS: Metric[] = [
  {
    key: 'sleep',
    icon: 'bedtime',
    label: () => t('Sleep'),
    value: (d) => d.sleepS,
    fmt: fmtSleep,
    delta: (v) => `${sign(v)}${Math.abs(v) >= 3600 ? fmtSleep(Math.abs(v)) : t('{m} min', { m: Math.round(Math.abs(v) / 60) })}`,
    bars: true,
    max: 10 * 3600,
    ref: (_r, s) => ({
      band: [s?.lowS ?? 7 * 3600, s?.highS ?? 9 * 3600],
      value: s?.needS ?? 8 * 3600,
      label: t('Shaded band: healthy range {low}–{high} · dashed line: your need ({need})', {
        low: fmtSleep(s?.lowS ?? 7 * 3600),
        high: fmtSleep(s?.highS ?? 9 * 3600),
        need: fmtSleep(s?.needS ?? 8 * 3600),
      }),
    }),
  },
  {
    key: 'restingHr',
    icon: 'favorite',
    label: () => t('Resting heart rate'),
    value: (d) => d.restingHr,
    fmt: (v) => `${Math.round(v)}`,
    delta: (v) => `${sign(Math.round(v))}${Math.abs(Math.round(v))}`,
    unit: () => t('bpm'),
    bars: false,
    ref: (r) => (r.restingHrNormal != null ? { value: r.restingHrNormal, label: t('Dashed line: your normal ({v})', { v: Math.round(r.restingHrNormal) }) } : null),
  },
  {
    key: 'hrv',
    icon: 'monitor_heart',
    label: () => 'HRV',
    value: (d) => d.hrvMs,
    fmt: (v) => `${Math.round(v)} ms`,
    delta: (v) => `${sign(Math.round(v))}${Math.abs(Math.round(v))} ms`,
    bars: false,
    ref: (r) => (r.hrvNormal ? { band: r.hrvNormal, label: t('Shaded band: your normal range ({low}–{high} ms)', { low: Math.round(r.hrvNormal[0]), high: Math.round(r.hrvNormal[1]) }) } : null),
  },
  {
    key: 'bodyBattery',
    icon: 'battery_3_bar',
    label: () => 'Body Battery',
    value: (d) => d.bodyBattery,
    fmt: (v) => num(Math.round(v)),
    delta: (v) => `${sign(Math.round(v))}${Math.abs(Math.round(v))}`,
    bars: true,
    max: 100,
    optional: true,
  },
  {
    key: 'recovery',
    icon: 'ecg_heart',
    label: () => t('Recovery'),
    value: (d) => d.recoveryScore ?? null,
    fmt: (v) => `${num(Math.round(v))} %`,
    delta: (v) => `${sign(Math.round(v))}${Math.abs(Math.round(v))} %`,
    bars: true,
    max: 100,
    optional: true,
    ref: () => ({ value: 34, label: t('Dashed line: 34 %, below it WHOOP shows red') }),
  },
  {
    key: 'strain',
    icon: 'local_fire_department',
    label: () => t('Strain'),
    value: (d) => d.strain ?? null,
    fmt: (v) => num(Math.round(v * 10) / 10, 1),
    delta: (v) => `${sign(Math.round(v * 10))}${num(Math.abs(Math.round(v * 10) / 10), 1)}`,
    bars: true,
    max: 21,
    optional: true,
  },
  {
    key: 'readiness',
    icon: 'bolt',
    label: () => t('Oura readiness'),
    value: (d) => d.readinessScore ?? null,
    fmt: (v) => num(Math.round(v)),
    delta: (v) => `${sign(Math.round(v))}${Math.abs(Math.round(v))}`,
    bars: true,
    max: 100,
    optional: true,
    ref: () => ({ value: 60, label: t('Dashed line: 60, below it Oura says pay attention') }),
  },
];

const GRID_COLS: Record<number, string> = { 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4', 5: 'sm:grid-cols-5', 6: 'sm:grid-cols-3' };

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Value per date for the 14 days ending on `end` (null when the watch sent nothing for that day). */
function series(days: WellnessDay[], m: Metric, end: string) {
  const byDate = new Map(days.map((d) => [d.date, d]));
  return Array.from({ length: 14 }, (_, i) => {
    const date = addDays(end, i - 13);
    const d = byDate.get(date);
    return { date, value: d ? m.value(d) : null };
  });
}

/** Change against the day before and against the previous week (7-day averages, at least 3 days each). */
function compare(points: { date: string; value: number | null }[]) {
  const vals = points.map((p) => p.value);
  const today = vals[13];
  const yesterday = vals[12];
  const thisWeek = vals.slice(7).filter((v): v is number => v != null);
  const lastWeek = vals.slice(0, 7).filter((v): v is number => v != null);
  return {
    day: today != null && yesterday != null ? today - yesterday : null,
    week: thisWeek.length >= 3 && lastWeek.length >= 3 ? avg(thisWeek) - avg(lastWeek) : null,
  };
}

function Stat({
  m,
  points,
  note,
  off,
  open,
  onToggle,
}: {
  m: Metric;
  points: { date: string; value: number | null }[];
  note?: string;
  off?: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const value = points[13].value;
  const c = compare(points);
  const empty = value == null;
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={`rounded-xl p-2.5 md:p-3 min-w-0 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
        open ? 'bg-surface-container ring-1 ring-outline-variant' : empty ? 'bg-surface-container-high/60 opacity-60' : 'bg-surface-container-low hover:bg-surface-container'
      }`}
    >
      <p className="flex items-center gap-1 text-xs font-label text-on-surface-variant">
        <Icon name={m.icon} className="!text-[14px] md:!text-base" /> <span className="truncate">{m.label()}</span>
        <Icon name={open ? 'expand_less' : 'expand_more'} className="ml-auto !text-[16px] md:!text-lg" />
      </p>
      <p className="mt-0.5 md:mt-1 font-headline text-base md:text-xl text-on-surface tabular-nums">
        {empty ? <span className="font-label text-xs text-on-surface-variant">{t('no data')}</span> : m.fmt(value)}
        {off && <Icon name="error" filled className="ml-1 !text-[15px] md:!text-base text-on-surface-variant align-middle" />}
      </p>
      {note && !empty && <p className="text-xs font-label text-on-surface-variant">{note}</p>}
      {!empty && (c.day != null || c.week != null) && (
        <p className="mt-1.5 border-t border-outline-variant/40 pt-1.5 text-xs leading-snug font-label text-on-surface-variant tabular-nums">
          {c.day != null && <span className="block">{t('{d} vs the day before', { d: m.delta(c.day) })}</span>}
          {c.week != null && <span className="block">{t('{d} vs last week', { d: m.delta(c.week) })}</span>}
        </p>
      )}
    </button>
  );
}

/** One metric over the last 14 days. Days the watch sent nothing for are marked, so gaps are visible. */
function MetricChart({ m, r, s, points, source }: { m: Metric; r: Readiness; s: SleepSummary | null; points: { date: string; value: number | null }[]; source: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 280;
  const H = 64;
  const n = points.length;
  const bw = W / n;
  const have = points.filter((p) => p.value != null).map((p) => p.value!);
  const ref = m.ref?.(r, s) ?? null;
  // Scale: bars start at zero; lines get a padded range that also fits the normal value/band.
  let lo = 0;
  let hi = m.max ?? Math.max(1, ...have);
  if (!m.bars) {
    const all = [...have, ...(ref?.value != null ? [ref.value] : []), ...(ref?.band ?? [])];
    const min = Math.min(...all);
    const max = Math.max(...all);
    const pad = Math.max(2, (max - min) * 0.2);
    lo = min - pad;
    hi = max + pad;
  }
  const y = (v: number) => H - ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo)) * H;
  const cx = (i: number) => i * bw + bw / 2;
  const shownIdx = hover ?? n - 1;
  const shown = points[shownIdx];
  const missing = n - have.length;

  // Line segments only join neighbouring days that both have data.
  const segments: string[] = [];
  if (!m.bars) {
    let cur: string[] = [];
    points.forEach((p, i) => {
      if (p.value == null) {
        if (cur.length > 1) segments.push(cur.join(' '));
        cur = [];
      } else cur.push(`${cx(i)},${y(p.value)}`);
    });
    if (cur.length > 1) segments.push(cur.join(' '));
  }

  return (
    <figure className="mt-4 rounded-xl border border-outline-variant/40 p-4">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs font-label text-on-surface-variant">
        <span>
          {t('{metric}, last 14 days', { metric: m.label() })} ·{' '}
          <span>{t('data from {source} for {have} of {n} days', { source, have: have.length, n })}</span>
        </span>
        <span className="tabular-nums">
          {formatDate(shown.date, { month: 'long', day: 'numeric' })}:{' '}
          <span className="font-semibold text-on-surface">{shown.value != null ? `${m.fmt(shown.value)}${m.unit ? ` ${m.unit()}` : ''}` : t('no data from {source}', { source })}</span>
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + 12}`} className="mt-3 w-full" role="img" aria-label={t('{metric}, last 14 days', { metric: m.label() })} onPointerLeave={() => setHover(null)}>
        {ref?.band && <rect x={0} width={W} y={y(ref.band[1])} height={Math.max(1, y(ref.band[0]) - y(ref.band[1]))} fill={SERIES.actual} opacity={0.08} />}
        {ref?.value != null && <line x1={0} x2={W} y1={y(ref.value)} y2={y(ref.value)} stroke="var(--color-outline-variant)" strokeDasharray="3 3" strokeWidth={1} />}
        {!m.bars && segments.map((pts) => <polyline key={pts} points={pts} fill="none" stroke={SERIES.actual} strokeWidth={1.5} strokeLinejoin="round" />)}
        {points.map((p, i) => {
          const active = hover === i || (hover == null && i === n - 1);
          return (
            <g key={p.date} onPointerEnter={() => setHover(i)}>
              <rect x={i * bw} y={0} width={bw} height={H + 12} fill="transparent" />
              {p.value == null ? (
                // No data: an empty dashed slot on the baseline.
                <rect x={i * bw + 3} y={H - 10} width={Math.max(2, bw - 6)} height={10} rx={2} fill="none" stroke="var(--color-outline)" strokeDasharray="2 2" strokeWidth={0.8} opacity={active ? 1 : 0.7} />
              ) : m.bars ? (
                <rect x={i * bw + 2} y={y(p.value)} width={Math.max(2, bw - 4)} height={H - y(p.value)} rx={3} fill={SERIES.actual} opacity={active ? 1 : 0.45} />
              ) : (
                <circle cx={cx(i)} cy={y(p.value)} r={active ? 3.2 : 2.4} fill={active ? SERIES.actual : 'var(--color-surface-container-lowest)'} stroke={SERIES.actual} strokeWidth={1.4} />
              )}
              {(i === 0 || i === n - 1 || i === 6 || i === 7) && (
                <text x={cx(i)} y={H + 10} textAnchor="middle" fontSize={6} fill="var(--color-outline)">
                  {formatDate(p.date, { month: 'numeric', day: 'numeric' })}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-label text-on-surface-variant">
        {ref && <span>{ref.label}</span>}
        {missing > 0 && (
          <span className="inline-flex items-center gap-1">
            <svg width="12" height="8" aria-hidden>
              <rect x="1" y="1" width="10" height="6" rx="1.5" fill="none" stroke="var(--color-outline)" strokeDasharray="2 2" />
            </svg>
            {t('no data from {source} that day', { source })}
          </span>
        )}
      </p>
    </figure>
  );
}

function Stats({ r, s, days, source }: { r: Readiness; s: SleepSummary | null; days: WellnessDay[]; source: string }) {
  const [open, setOpen] = useState<MetricKey | null>(null);
  const shown = METRICS.filter((m) => !m.optional || days.some((d) => m.value(d) != null));
  const pts = Object.fromEntries(shown.map((m) => [m.key, series(days, m, r.date)])) as Record<MetricKey, { date: string; value: number | null }[]>;
  const notes: Record<MetricKey, { note?: string; off?: boolean }> = {
    sleep: {
      note: s ? t('need {v}', { v: fmtSleep(s.nights[s.nights.length - 1].needS) }) : r.sleepScore != null ? t('score {v}', { v: Math.round(r.sleepScore) }) : undefined,
      off: (r.sleepS != null && r.sleepS < 6 * 3600) || s?.verdict === 'very_short',
    },
    restingHr: {
      note: r.restingHrNormal != null ? t('normally {v}', { v: Math.round(r.restingHrNormal) }) : t('bpm'),
      off: r.restingHr != null && r.restingHrNormal != null && r.restingHr >= r.restingHrNormal + 5,
    },
    hrv: {
      note: r.hrvNormal ? t('normally {low}–{high}', { low: Math.round(r.hrvNormal[0]), high: Math.round(r.hrvNormal[1]) }) : undefined,
      off: r.hrvMs != null && r.hrvNormal != null && r.hrvMs < r.hrvNormal[0],
    },
    bodyBattery: { note: t('of 100'), off: r.bodyBattery != null && r.bodyBattery < 35 },
    recovery: { note: 'WHOOP', off: r.recoveryScore != null && r.recoveryScore < 34 },
    strain: { note: t('of 21') },
    readiness: { note: t('of 100'), off: r.readinessScore != null && r.readinessScore < 60 },
  };
  const openMetric = shown.find((m) => m.key === open);
  return (
    <>
      <div className={`grid grid-cols-2 ${GRID_COLS[shown.length] ?? 'sm:grid-cols-4'} gap-1.5 md:gap-2`}>
        {shown.map((m) => (
          <Stat key={m.key} m={m} points={pts[m.key]} {...notes[m.key]} open={open === m.key} onToggle={() => setOpen(open === m.key ? null : m.key)} />
        ))}
      </div>
      {open === 'sleep' && s && <SleepPanel s={s} />}
      {openMetric && <MetricChart m={openMetric} r={r} s={s} points={pts[openMetric.key]} source={source} />}
    </>
  );
}

export function RecoveryCard({
  runnerId,
  self,
  hardToday,
  todayFlagged,
  onChanged,
  isHero,
}: {
  isHero?: boolean;
  runnerId: string;
  /** The runner looking at their own data (can make today easier). */
  self: boolean;
  /** Title of today's planned hard session, if any. */
  hardToday?: string | null;
  todayFlagged?: boolean;
  onChanged?: () => void;
}) {
  const { data, loading } = useApi<WellnessOverview>(`/api/runners/${runnerId}/wellness`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!data) return loading ? <Loading /> : null;
  const r = data.readiness;
  const sources = data.sources ?? (data.garminConnected ? ['Garmin'] : []);
  const source = sources.join(' + ') || 'Garmin';

  if (!r) {
    // Nothing from this morning: say why, briefly (runner only; trainers don't need the nudge).
    if (!self) return null;
    const why = sources.length ? t('No sleep data from last night yet. Wear your watch or ring to bed and sync in the morning.') : t('Connect Garmin, WHOOP or an Oura Ring and Runn will take your sleep, resting heart rate and HRV into account.');
    const connect = sources.length ? undefined : { href: href.dataSources, label: t('Connect') };
    if (!isHero) return <NoticeCard icon="bedtime" title={t('Sleep and recovery')} text={why} action={connect} />;
    return <MainCard eyebrow={t('This morning')} title={t('Sleep and recovery')} text={why} actions={connect && <a href={connect.href} className={btn.primary}>{connect.label}</a>} />;
  }

  const lvl = LEVEL[r.level];
  const makeEasy = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/runners/${runnerId}/availability/${todayIso()}`, { method: 'PUT', json: { status: 'low', note: t('Watch shows I am not recovered') } });
      onChanged?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className={isHero ? hero : 'card-pad'}>
      <CardTitle>
        <span className="inline-flex items-center gap-1.5">
          {t('Sleep and recovery')}
          <span
            className={`ml-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-label font-semibold ${
              r.level === 'good' ? 'bg-primary/10 text-primary' : 'bg-error-container text-on-error-container'
            }`}
          >
            <Icon name={lvl.icon} filled className="!text-[14px]" /> {lvl.label()}
          </span>
        </span>
      </CardTitle>
      {r.level === 'good' && (
        <p className="-mt-1 mb-3 text-xs md:text-sm font-body text-on-surface-variant">{t('Sleep, resting heart rate and HRV are within your normal. Tap a figure for details.')}</p>
      )}
      <Stats r={r} s={data.sleep ?? null} days={data.days} source={source} />
      {r.reasons.length > 0 && (
        <div className="mt-3 md:mt-4 rounded-xl bg-surface-container-low p-3 md:p-4">
          <ul className="space-y-1 text-xs md:text-sm font-body text-on-surface">
            {r.reasons.map((x) => (
              <li key={x} className="flex gap-1.5">
                <Icon name="arrow_right" className="!text-[16px] text-on-surface-variant" /> {x}
              </li>
            ))}
          </ul>
          {!self && (
            <p className="mt-2 text-xs font-label text-on-surface-variant">{t('The runner sees this too. Consider an easier day.')}</p>
          )}
          {self && hardToday && !todayFlagged && (
            <button type="button" className={`${btn.secondary} mt-3`} disabled={busy} onClick={() => void makeEasy()}>
              <Icon name="battery_3_bar" className="!text-[16px]" /> {t('Make today easy instead of “{title}”', { title: hardToday })}
            </button>
          )}
          <ErrorNote message={error ?? undefined} />
        </div>
      )}
      <p className="mt-2 text-xs font-label text-on-surface-variant">
        {t('From {source}, morning of {date}. Compared with the last four weeks.', { source, date: formatDate(r.date, { month: 'long', day: 'numeric' }) })}
      </p>
    </Card>
  );
}
