// Sleep in detail, opened from the Sleep figure on the recovery card: the last 7 nights on an hourly
// timeline (when you fell asleep, woke up, the stages and what was missing against your need), whether
// last night was enough, how regular your bedtimes are, and when to go to bed tonight.
import { useEffect, useRef, useState } from 'react';
import type { SleepNight, SleepSummary } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { t } from '../../i18n/i18n';
import { Icon } from '../ui';
import { SERIES } from '../styles';

const fmtSleep = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return m === 60 ? t('{h} h', { h: h + 1 }) : m ? t('{h} h {m} min', { h, m }) : t('{h} h', { h });
};
const fmtShort = (s: number) => (Math.abs(s) >= 3600 ? fmtSleep(Math.abs(s)) : t('{m} min', { m: Math.round(Math.abs(s) / 60) }));
/** Minutes after midnight as "23:05". */
const clock = (m: number) => {
  const v = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};

// Stage colours: deep sleep darkest, light paler, REM in the second chart colour, awake as a gap.
const STAGES: { key: number; label: () => string; fill: string; opacity: number }[] = [
  { key: 0, label: () => t('Deep'), fill: SERIES.actual, opacity: 1 },
  { key: 1, label: () => t('Light'), fill: SERIES.actual, opacity: 0.45 },
  { key: 2, label: () => t('REM'), fill: SERIES.planned, opacity: 0.9 },
  { key: 3, label: () => t('Awake'), fill: 'var(--color-outline)', opacity: 0.35 },
];

/** Clock time as minutes relative to the morning's midnight: 23:00 the evening before is −60. */
function rel(ts: string, morning: string) {
  const m = Number(ts.slice(11, 13)) * 60 + Number(ts.slice(14, 16));
  return ts.slice(0, 10) < morning ? m - 1440 : m;
}
const windowRel = (m: number) => (m >= 720 ? m - 1440 : m);

/** Width of an element in CSS pixels, kept up to date, so the chart is drawn at real size (text as large as the rest of the page). */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const FONT = 11; // the same size as the card's other small text (text-[11px])

function NightTimeline({ s }: { s: SleepSummary }) {
  const [hover, setHover] = useState<number | null>(null);
  const [box, boxW] = useWidth();
  const timed = s.nights.map((n) => (n.start && n.end ? { from: rel(n.start, n.date), to: rel(n.end, n.date) } : null));
  const froms = timed.flatMap((x) => (x ? [x.from] : []));
  const tos = timed.flatMap((x, i) => (x ? [x.to + Math.max(0, s.nights[i].needS - (s.nights[i].sleepS ?? 0)) / 60] : []));
  const win = s.tonight.window ? [windowRel(s.tonight.window[0]), windowRel(s.tonight.window[1])] : null;
  // Axis: at least 20:00–10:00, widened to whole hours that fit every night.
  const a0 = Math.min(-240, Math.floor(Math.min(...froms, win?.[0] ?? 0, windowRel(s.tonight.bedtime)) / 60) * 60);
  const a1 = Math.max(600, Math.ceil(Math.max(...tos, 0) / 60) * 60);
  const W = Math.max(280, boxW || 340);
  const wide = W >= 460; // room to show what was missing next to the hours slept
  const L = 44;
  const R = wide ? 128 : 76;
  const PW = W - L - R;
  const rowH = 22;
  const barH = 12;
  const top = 18;
  const H = top + s.nights.length * rowH + 4;
  const x = (m: number) => L + ((Math.min(Math.max(m, a0), a1) - a0) / (a1 - a0)) * PW;
  const ticks: number[] = [];
  // A label every 2 hours, or every 3–4 on a narrow screen so "22:00" labels don't run into each other.
  const perHour = PW / ((a1 - a0) / 60);
  const step = perHour * 2 >= 40 ? 120 : perHour * 3 >= 40 ? 180 : 240;
  for (let m = a0; m <= a1; m += step) ticks.push(m);
  const shown = hover != null ? s.nights[hover] : null;

  return (
    <div ref={box}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full" role="img" aria-label={t('Sleep over the last 7 nights, by the hour')} onPointerLeave={() => setHover(null)}>
        {/* Recommended bedtime (Garmin) or the bedtime Runn suggests for tonight. */}
        {win ? (
          <rect x={x(win[0])} y={top - 4} width={Math.max(2, x(win[1] <= win[0] ? win[0] + 20 : win[1]) - x(win[0]))} height={H - top} fill={SERIES.planned} opacity={0.14} />
        ) : (
          <line x1={x(windowRel(s.tonight.bedtime))} x2={x(windowRel(s.tonight.bedtime))} y1={top - 4} y2={H} stroke={SERIES.planned} strokeWidth={1.2} strokeDasharray="3 2" />
        )}
        {ticks.map((m) => (
          <g key={m}>
            <line x1={x(m)} x2={x(m)} y1={top - 2} y2={H} stroke="var(--color-outline-variant)" strokeWidth={0.5} opacity={m === 0 ? 1 : 0.5} />
            <text x={x(m)} y={11} textAnchor="middle" fontSize={FONT} fill="var(--color-outline)">
              {clock(m)}
            </text>
          </g>
        ))}
        {s.bedtime && <line x1={x(windowRel(s.bedtime.avg))} x2={x(windowRel(s.bedtime.avg))} y1={top - 2} y2={H} stroke="var(--color-on-surface-variant)" strokeWidth={0.8} strokeDasharray="1 2" />}
        {s.wake && <line x1={x(s.wake.avg)} x2={x(s.wake.avg)} y1={top - 2} y2={H} stroke="var(--color-on-surface-variant)" strokeWidth={0.8} strokeDasharray="1 2" />}
        {s.nights.map((n, i) => {
          const y = top + i * rowH;
          const tm = timed[i];
          const short = n.sleepS != null ? n.needS - n.sleepS : null;
          const active = hover === i || (hover == null && i === s.nights.length - 1);
          return (
            <g key={n.date} onPointerEnter={() => setHover(i)} opacity={active || hover == null ? 1 : 0.55}>
              <rect x={0} y={y} width={W} height={rowH} fill={hover === i ? 'var(--color-surface-container)' : 'transparent'} />
              <text x={0} y={y + rowH / 2 + 4} fontSize={FONT} fill="var(--color-on-surface-variant)" fontWeight={i === s.nights.length - 1 ? 600 : 400}>
                {formatDate(n.date, { weekday: 'short' })} {Number(n.date.slice(8))}
              </text>
              {tm ? (
                <>
                  <rect x={x(tm.from)} y={y + (rowH - barH) / 2} width={Math.max(1, x(tm.to) - x(tm.from))} height={barH} rx={2} fill={SERIES.actual} opacity={n.stages ? 0.12 : 0.75} />
                  {n.stages?.map(([f, to, lvl]) => {
                    const st = STAGES[lvl];
                    return <rect key={f} x={x(tm.from + f)} y={y + (rowH - barH) / 2} width={Math.max(0.5, x(tm.from + to) - x(tm.from + f))} height={barH} fill={st.fill} opacity={st.opacity} />;
                  })}
                  {/* What was missing against the need, after waking up. */}
                  {short != null && short > 5 * 60 && (
                    <rect x={x(tm.to)} y={y + (rowH - barH) / 2 + 0.5} width={Math.max(1, x(tm.to + short / 60) - x(tm.to))} height={barH - 1} rx={2} fill="none" stroke="var(--color-error)" strokeDasharray="2 1.5" strokeWidth={0.9} />
                  )}
                </>
              ) : (
                <text x={L + 4} y={y + rowH / 2 + 4} fontSize={FONT} fill="var(--color-outline)">
                  {n.sleepS != null ? t('times not available') : t('no data from Garmin')}
                </text>
              )}
              {n.sleepS != null && (
                <text x={W} y={y + rowH / 2 + 4} textAnchor="end" fontSize={FONT} fill="var(--color-on-surface)">
                  <tspan fontWeight={600}>{fmtSleep(n.sleepS)}</tspan>
                  {wide && short != null && short > 5 * 60 && <tspan fill="var(--color-error)"> −{fmtShort(short)}</tspan>}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="mt-1 min-h-[1.25rem] text-[11px] font-label text-on-surface-variant tabular-nums">
        {shown ? <NightLine n={shown} /> : t('Point at a night for details. Each row is a night; the date is the morning.')}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-label text-on-surface-variant">
        {STAGES.map((st) => (
          <span key={st.key} className="inline-flex items-center gap-1">
            <svg width="10" height="8" aria-hidden>
              <rect width="10" height="8" rx="1.5" fill={st.fill} opacity={st.opacity} />
            </svg>
            {st.label()}
          </span>
        ))}
        <span className="inline-flex items-center gap-1">
          <svg width="12" height="8" aria-hidden>
            <rect x="0.5" y="0.5" width="11" height="7" rx="1.5" fill="none" stroke="var(--color-error)" strokeDasharray="2 1.5" />
          </svg>
          {t('missing against your need')}
        </span>
        <span className="inline-flex items-center gap-1">
          <svg width="10" height="8" aria-hidden>
            <rect width="10" height="8" fill={SERIES.planned} opacity={0.25} />
          </svg>
          {s.tonight.window ? t('Garmin’s recommended bedtime') : t('suggested bedtime')}
        </span>
        {(s.bedtime || s.wake) && <span>{t('Dotted lines: your average bedtime and wake-up')}</span>}
      </p>
    </div>
  );
}

function NightLine({ n }: { n: SleepNight }) {
  const date = formatDate(n.date, { weekday: 'long', month: 'long', day: 'numeric' });
  if (n.sleepS == null) return <>{t('{date}: no data from Garmin', { date })}</>;
  const sum = (lvl: number) => (n.stages ?? []).filter((x) => x[2] === lvl).reduce((a, x) => a + (x[1] - x[0]) * 60, 0);
  const parts = [
    n.start && n.end ? `${n.start.slice(11)} → ${n.end.slice(11)}` : null,
    t('{slept} of the {need} you needed', { slept: fmtSleep(n.sleepS), need: fmtSleep(n.needS) }),
    n.stages ? t('deep {deep}, REM {rem}, awake {awake}', { deep: fmtShort(sum(0)), rem: fmtShort(sum(2)), awake: fmtShort(sum(3)) }) : null,
  ].filter(Boolean);
  return (
    <>
      <span className="font-semibold text-on-surface">{date}:</span> {parts.join(' · ')}
    </>
  );
}

const REGULARITY = {
  steady: () => t('Regular'),
  variable: () => t('Varies'),
  irregular: () => t('Irregular'),
};

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg bg-surface-container-low p-2.5 min-w-0">
      <p className="text-[11px] font-label text-on-surface-variant">{label}</p>
      <p className="font-headline text-base text-on-surface tabular-nums">{value}</p>
      {note && <p className="text-[11px] font-label text-on-surface-variant leading-snug">{note}</p>}
    </div>
  );
}

/** Last night against the need, in one sentence. */
function sleepVerdict(s: SleepSummary): string | null {
  if (s.lastS == null || !s.verdict) return null;
  const vars = { slept: fmtSleep(s.lastS), need: fmtSleep(s.nights[s.nights.length - 1].needS) };
  if (s.verdict === 'enough') return t('Last night you slept {slept}; you needed {need}. Enough.', vars);
  const missing = fmtShort(s.nights[s.nights.length - 1].needS - s.lastS);
  return s.verdict === 'short'
    ? t('Last night you slept {slept}; you needed {need}. {missing} short.', { ...vars, missing })
    : t('Last night you slept {slept}; you needed {need}. {missing} short: you are not fully recovered.', { ...vars, missing });
}

export function SleepPanel({ s }: { s: SleepSummary }) {
  const verdict = sleepVerdict(s);
  const needNote =
    s.needFrom === 'garmin'
      ? t('From your watch: it adjusts for training, HRV and recent nights.')
      : s.needFrom === 'usual'
        ? t('Your usual need, from your watch.')
        : t('The watch sends no sleep need, so 8 hours is used.');
  return (
    <figure className="mt-4 rounded-xl border border-outline-variant/40 p-4">
      <figcaption className="text-xs font-label text-on-surface-variant">{t('Sleep, last 7 nights')}</figcaption>
      {verdict && (
        <p className="mt-2 flex gap-1.5 text-sm font-body text-on-surface">
          <Icon name={s.verdict === 'enough' ? 'check_circle' : 'error'} filled className={`!text-[18px] ${s.verdict === 'enough' ? 'text-primary' : 'text-error'}`} />
          <span>{verdict}</span>
        </p>
      )}
      <div className="mt-3">
        <NightTimeline s={s} />
      </div>

      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-1.5 md:gap-2">
        <Fact label={t('You need')} value={fmtSleep(s.needS)} note={needNote} />
        <Fact
          label={t('Missing over 7 nights')}
          value={s.debtS < 5 * 60 ? t('nothing') : fmtSleep(s.debtS)}
          note={s.avgS != null ? t('average {avg} a night; {n} of {all} nights short', { avg: fmtSleep(s.avgS), n: s.shortNights, all: s.nightsWithData }) : undefined}
        />
        <Fact
          label={t('Asleep at')}
          value={s.bedtime ? clock(s.bedtime.avg) : '—'}
          note={s.bedtime ? t('on average, ±{m} min', { m: s.bedtime.spread }) : t('not enough nights with times')}
        />
        <Fact
          label={t('Regularity')}
          value={s.regularity ? REGULARITY[s.regularity]() : '—'}
          note={s.wake ? t('wake up at {time} on average, ±{m} min', { time: clock(s.wake.avg), m: s.wake.spread }) : undefined}
        />
      </div>

      <div className="mt-4 rounded-lg bg-surface-container-low p-3 text-xs md:text-sm font-body text-on-surface space-y-1.5">
        <p className="flex gap-1.5">
          <Icon name="bedtime" className="!text-[18px] text-on-surface-variant" />
          <span>
            {t('Tonight: sleep about {time}. Go to bed at {bed} and you wake up at about {wake}.', {
              time: fmtSleep(s.tonight.sleepS),
              bed: clock(s.tonight.bedtime),
              wake: clock(s.tonight.wake),
            })}
            {s.tonight.window && ` ${t('Garmin recommends going to bed between {from} and {to}.', { from: clock(s.tonight.window[0]), to: clock(s.tonight.window[1]) })}`}
          </span>
        </p>
        {s.regularity && s.regularity !== 'steady' && (
          <p className="flex gap-1.5">
            <Icon name="schedule" className="!text-[18px] text-on-surface-variant" />
            <span>{t('Your bedtime moves by more than half an hour from night to night. Going to bed and getting up at the same time, give or take 30 minutes, helps recovery more than sleeping in.')}</span>
          </p>
        )}
      </div>

      <p className="mt-3 text-[11px] font-label text-on-surface-variant leading-relaxed">
        {t('How much is right: under {low} is too little for an adult who trains; {low}–{high} is the healthy range; over {high} is more than most adults need, and often a sign of illness or of sleep you are making up for. Your own need is what counts: {need}.', {
          low: fmtSleep(s.lowS),
          high: fmtSleep(s.highS),
          need: fmtSleep(s.needS),
        })}
      </p>
    </figure>
  );
}
