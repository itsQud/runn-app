// Charts for one activity recording: a stack of single-metric line charts that share the x axis
// (distance or time) and one hover cursor. Every recorded sample is drawn — no smoothing, no thinning.
import { memo, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { num, t } from '../i18n/i18n';
import { formatDuration } from '../lib/format';
import { SERIES } from './styles';

export interface MetricMeta {
  key: string;
  label: string;
  unit: string;
  /** Turns a raw sample into the displayed value (e.g. speed → pace). */
  transform?: (v: number) => number | null;
  format: (v: number) => string;
  /** Lower is better / faster (pace): flip the y axis so better is up. */
  invert?: boolean;
}

/** Measures the container so the charts draw at their real width. */
function useContainerWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const H = 132;
const PAD = { top: 10, right: 12, bottom: 22, left: 52 };

/** Index of the sample closest to x (x values ascending, nulls skipped). */
function nearestIndex(xs: (number | null)[], x: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const v = xs[mid];
    if (v == null || v < x) lo = mid + 1;
    else hi = mid;
  }
  const prev = lo > 0 ? xs[lo - 1] : null;
  return prev != null && xs[lo] != null && Math.abs(prev - x) < Math.abs((xs[lo] as number) - x) ? lo - 1 : lo;
}

function niceTicks(min: number, max: number, count = 4): number[] {
  if (max === min) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

interface ChartProps {
  meta: MetricMeta;
  xs: (number | null)[];
  values: (number | null)[];
  xMax: number;
  width: number;
  hover: number | null;
  onHover: (i: number | null) => void;
  xLabel: (x: number) => string;
}

/** One metric. The line path is memoised so moving the cursor only redraws the cursor. */
const MetricChart = memo(function MetricChart({ meta, xs, values, xMax, width, hover, onHover, xLabel }: ChartProps) {
  const ys = useMemo(() => values.map((v) => (v == null ? null : meta.transform ? meta.transform(v) : v)), [values, meta]);
  const geo = useMemo(() => {
    const finite = ys.filter((v): v is number => v != null && Number.isFinite(v));
    if (!finite.length || width <= 0) return null;
    // Robust range (0.5–99.5 percentile) so a single GPS spike doesn't flatten the chart.
    const sorted = [...finite].sort((a, b) => a - b);
    let min = sorted[Math.floor(sorted.length * 0.005)];
    let max = sorted[Math.ceil(sorted.length * 0.995) - 1];
    if (max === min) {
      min -= 1;
      max += 1;
    }
    const pad = (max - min) * 0.08;
    min -= pad;
    max += pad;
    const innerW = width - PAD.left - PAD.right;
    const innerH = H - PAD.top - PAD.bottom;
    const sx = (x: number) => PAD.left + (x / (xMax || 1)) * innerW;
    const sy = (y: number) => {
      const c = Math.min(max, Math.max(min, y));
      const f = (c - min) / (max - min);
      return PAD.top + (meta.invert ? f : 1 - f) * innerH;
    };
    let d = '';
    let pen = false;
    for (let i = 0; i < ys.length; i++) {
      const x = xs[i];
      const y = ys[i];
      if (x == null || y == null || !Number.isFinite(y)) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`;
      pen = true;
    }
    const avg = finite.reduce((s, v) => s + v, 0) / finite.length;
    return { d, sx, sy, min, max, avg, ticks: niceTicks(min, max), innerW, innerH };
  }, [ys, xs, xMax, width, meta.invert]);

  if (!geo) return null;
  const hv = hover != null ? ys[hover] : null;
  const hx = hover != null ? xs[hover] : null;

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left - PAD.left) / geo.innerW) * xMax;
    onHover(nearestIndex(xs, Math.max(0, Math.min(xMax, x))));
  };

  return (
    <figure className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest px-3 pt-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 px-1">
        <span className="font-label text-sm font-semibold text-on-surface">{meta.label}</span>
        <span className="font-label text-xs text-on-surface-variant tabular-nums">
          {hv != null && Number.isFinite(hv) ? (
            <>
              <span className="text-base font-semibold text-on-surface">{meta.format(hv)}</span> {meta.unit}
            </>
          ) : (
            <>
              {t('avg')} <span className="font-semibold text-on-surface">{meta.format(geo.avg)}</span> {meta.unit}
            </>
          )}
        </span>
      </figcaption>
      <svg width={width} height={H} className="block touch-none" onPointerMove={move} onPointerDown={move} onPointerLeave={() => onHover(null)} role="img" aria-label={`${meta.label}, ${t('avg')} ${meta.format(geo.avg)} ${meta.unit}`}>
        {geo.ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={width - PAD.right} y1={geo.sy(v)} y2={geo.sy(v)} stroke="var(--color-surface-variant)" strokeWidth={1} />
            <text x={PAD.left - 8} y={geo.sy(v) + 4} textAnchor="end" className="fill-on-surface-variant text-[11px] font-label tabular-nums">
              {meta.format(v)}
            </text>
          </g>
        ))}
        <path d={geo.d} fill="none" stroke={SERIES.actual} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <text key={f} x={PAD.left + f * geo.innerW} y={H - 6} textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'} className="fill-on-surface-variant text-[11px] font-label tabular-nums">
            {xLabel(f * xMax)}
          </text>
        ))}
        {hx != null && (
          <g pointerEvents="none">
            <line x1={geo.sx(hx)} x2={geo.sx(hx)} y1={PAD.top} y2={PAD.top + geo.innerH} stroke="var(--color-on-surface)" strokeOpacity={0.35} strokeWidth={1} />
            {hv != null && Number.isFinite(hv) && <circle cx={geo.sx(hx)} cy={geo.sy(hv)} r={4.5} fill={SERIES.actual} stroke="var(--color-surface-container-lowest)" strokeWidth={2} />}
          </g>
        )}
      </svg>
    </figure>
  );
});

export function MetricStack({
  metrics,
  series,
  time,
  distance,
  xMode,
  hover,
  onHover,
  unitLabel,
  toUnit,
}: {
  metrics: MetricMeta[];
  series: Record<string, (number | null)[]>;
  time: number[];
  distance: (number | null)[];
  xMode: 'distance' | 'time';
  hover: number | null;
  onHover: (i: number | null) => void;
  unitLabel: string;
  toUnit: (m: number) => number;
}) {
  const [ref, width] = useContainerWidth();
  const xs = useMemo(() => (xMode === 'distance' ? distance.map((d) => (d == null ? null : toUnit(d))) : time), [xMode, distance, time, toUnit]);
  const xMax = useMemo(() => xs.reduce<number>((m, v) => (v != null && v > m ? v : m), 0), [xs]);
  const xLabel = (x: number) => (xMode === 'distance' ? `${num(x, x < 10 ? 1 : 0)} ${unitLabel}` : formatDuration(x));
  const chartWidth = Math.max(0, width - 26);
  return (
    <div ref={ref} className="space-y-3 [&>*]:min-w-0">
      {width > 0 &&
        metrics.map((m) => <MetricChart key={m.key} meta={m} xs={xs} values={series[m.key]} xMax={xMax} width={chartWidth} hover={hover} onHover={onHover} xLabel={xLabel} />)}
    </div>
  );
}

/** The route as a line, north up (equirectangular projection is fine at running distances). */
export function RouteShape({ route, hoverPoint }: { route: [number, number][]; hoverPoint?: [number, number] | null }) {
  const geo = useMemo(() => {
    const lat0 = route.reduce((s, p) => s + p[0], 0) / route.length;
    const k = Math.cos((lat0 * Math.PI) / 180);
    const pts = route.map(([la, lo]) => [lo * k, -la]);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1;
    const size = 280;
    const proj = (la: number, lo: number) => [12 + ((lo * k - minX) / span) * (size - 24), 12 + ((-la - minY) / span) * (size - 24)];
    const d = route.map(([la, lo], i) => `${i ? 'L' : 'M'}${proj(la, lo).map((v) => v.toFixed(1)).join(',')}`).join('');
    return { d, proj, size, start: proj(route[0][0], route[0][1]), end: proj(route[route.length - 1][0], route[route.length - 1][1]) };
  }, [route]);
  const hp = hoverPoint ? geo.proj(hoverPoint[0], hoverPoint[1]) : null;
  return (
    <svg viewBox={`0 0 ${geo.size} ${geo.size}`} className="w-full max-w-[320px] aspect-square" role="img" aria-label={t('Route')}>
      <rect width={geo.size} height={geo.size} rx={20} className="fill-surface-container-low" />
      <path d={geo.d} fill="none" stroke={SERIES.actual} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      {/* Finish as a ring, start as a dot on top: both stay visible on loop routes. */}
      <circle cx={geo.end[0]} cy={geo.end[1]} r={9} fill="var(--color-surface-container-lowest)" stroke="var(--color-on-surface)" strokeWidth={3} />
      <circle cx={geo.start[0]} cy={geo.start[1]} r={5} fill="#1b6d24" />
      {hp && <circle cx={hp[0]} cy={hp[1]} r={7} fill="var(--color-surface-container-lowest)" stroke={SERIES.actual} strokeWidth={3} />}
    </svg>
  );
}
