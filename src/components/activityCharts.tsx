// Charts for one activity recording: a stack of single-metric charts that share the x axis
// (distance or time) and one hover cursor. Each chart shows a smoothed line (what to read) over the
// raw samples (faint), coloured bands for good / fair / weak values (or heart-rate zones), and a
// short verdict. Plus the route on a real map (OpenStreetMap).
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { num, t } from '../i18n/i18n';
import { formatDuration } from '../lib/format';
import { SERIES } from './styles';
import { bandColor, inBand, smoothSeries, timeInBands, TONE_COLOR, verdictOf, VERDICT_LABEL, type Band } from './chartBands';

export interface MetricMeta {
  key: string;
  label: string;
  unit: string;
  /** Turns a raw sample into the displayed value (e.g. speed → pace). */
  transform?: (v: number) => number | null;
  format: (v: number) => string;
  /** Lower is better / faster (pace): flip the y axis so better is up. */
  invert?: boolean;
  bands?: Band[];
  /** Smoothing window in seconds (default 20). */
  smooth?: number;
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

const H = 180;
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
  time: number[];
  values: (number | null)[];
  xMax: number;
  width: number;
  hover: number | null;
  onHover: (i: number | null) => void;
  xLabel: (x: number) => string;
}

/** One metric. Lines and bands are memoised so moving the cursor only redraws the cursor. */
const MetricChart = memo(function MetricChart({ meta, xs, time, values, xMax, width, hover, onHover, xLabel }: ChartProps) {
  const ys = useMemo(() => values.map((v) => (v == null ? null : meta.transform ? meta.transform(v) : v)), [values, meta]);
  const smooth = useMemo(() => smoothSeries(ys, time, meta.smooth ?? 20), [ys, time, meta.smooth]);
  const bandSecs = useMemo(() => (meta.bands ? timeInBands(smooth, time, meta.bands) : []), [smooth, time, meta.bands]);
  const verdict = verdictOf(meta.bands, bandSecs);
  const geo = useMemo(() => {
    const finite = smooth.filter((v): v is number => v != null && Number.isFinite(v));
    if (!finite.length || width <= 0) return null;
    // Range from the smoothed line (1–99 percentile): spikes in the raw data don't flatten the chart.
    const sorted = [...finite].sort((a, b) => a - b);
    let min = sorted[Math.floor(sorted.length * 0.01)];
    let max = sorted[Math.ceil(sorted.length * 0.99) - 1];
    if (max === min) {
      min -= 1;
      max += 1;
    }
    const pad = (max - min) * 0.15;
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
    const path = (arr: (number | null)[]) => {
      let d = '';
      let pen = false;
      for (let i = 0; i < arr.length; i++) {
        const x = xs[i];
        const y = arr[i];
        if (x == null || y == null || !Number.isFinite(y)) {
          pen = false;
          continue;
        }
        d += `${pen ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`;
        pen = true;
      }
      return d;
    };
    const avg = finite.reduce((s, v) => s + v, 0) / finite.length;
    // Bands clipped to the visible range.
    const bands = (meta.bands ?? [])
      .map((b) => {
        const lo = Math.max(min, b.from ?? min);
        const hi = Math.min(max, b.to ?? max);
        if (hi <= lo) return null;
        const y1 = sy(meta.invert ? lo : hi);
        const y2 = sy(meta.invert ? hi : lo);
        return { b, y: Math.min(y1, y2), h: Math.abs(y2 - y1) };
      })
      .filter((x): x is { b: Band; y: number; h: number } => x != null);
    return { raw: path(ys), line: path(smooth), sx, sy, min, max, avg, ticks: niceTicks(min, max), innerW, innerH, bands };
  }, [ys, smooth, xs, xMax, width, meta.invert, meta.bands]);

  if (!geo) return null;
  const hv = hover != null ? smooth[hover] : null;
  const hx = hover != null ? xs[hover] : null;
  const hoverBand = hv != null && meta.bands ? meta.bands.find((b) => inBand(hv, b)) : undefined;

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left - PAD.left) / geo.innerW) * xMax;
    onHover(nearestIndex(xs, Math.max(0, Math.min(xMax, x))));
  };

  return (
    <figure className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest px-3 pt-3 pb-2">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1">
        <span className="flex items-center gap-2">
          <span className="font-label text-sm font-semibold text-on-surface">{meta.label}</span>
          {verdict && (
            <span className="rounded-full px-2 py-0.5 text-xs font-label font-semibold" style={{ color: TONE_COLOR[verdict], background: `color-mix(in srgb, ${TONE_COLOR[verdict]} 12%, transparent)` }}>
              {VERDICT_LABEL(verdict)}
            </span>
          )}
        </span>
        <span className="font-label text-xs text-on-surface-variant tabular-nums">
          {hv != null && Number.isFinite(hv) ? (
            <>
              <span className="text-base font-semibold text-on-surface">{meta.format(hv)}</span> {meta.unit}
              {hoverBand && <span style={{ color: bandColor(hoverBand) }}> · {hoverBand.label}</span>}
            </>
          ) : (
            <>
              {t('avg')} <span className="font-semibold text-on-surface">{meta.format(geo.avg)}</span> {meta.unit}
            </>
          )}
        </span>
      </figcaption>
      <svg width={width} height={H} className="block touch-none" onPointerMove={move} onPointerDown={move} onPointerLeave={() => onHover(null)} role="img" aria-label={`${meta.label}, ${t('avg')} ${meta.format(geo.avg)} ${meta.unit}`}>
        {geo.bands.map(({ b, y, h }) => (
          <g key={`${b.from}-${b.to}`}>
            <rect x={PAD.left} y={y} width={geo.innerW} height={h} fill={bandColor(b)} fillOpacity={0.1} />
            {h >= 14 && (
              <text x={width - PAD.right - 6} y={y + 12} textAnchor="end" className="text-[10px] font-label font-semibold" fill={bandColor(b)}>
                {b.label}
              </text>
            )}
          </g>
        ))}
        {geo.ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={width - PAD.right} y1={geo.sy(v)} y2={geo.sy(v)} stroke="var(--color-surface-variant)" strokeWidth={1} strokeOpacity={0.6} />
            <text x={PAD.left - 8} y={geo.sy(v) + 4} textAnchor="end" className="fill-on-surface-variant text-[11px] font-label tabular-nums">
              {meta.format(v)}
            </text>
          </g>
        ))}
        <path d={geo.raw} fill="none" stroke={SERIES.actual} strokeOpacity={0.18} strokeWidth={1} strokeLinejoin="round" />
        <path d={geo.line} fill="none" stroke={SERIES.actual} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
        <line x1={PAD.left} x2={width - PAD.right} y1={geo.sy(geo.avg)} y2={geo.sy(geo.avg)} stroke="var(--color-on-surface)" strokeOpacity={0.45} strokeDasharray="4 4" strokeWidth={1} />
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
      {meta.bands && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-[11px] font-label text-on-surface-variant">
          {[...new Set(meta.bands.map((b) => b.label))].map((label) => {
            const first = meta.bands!.find((b) => b.label === label)!;
            const secs = meta.bands!.reduce((sum, b, i) => sum + (b.label === label ? (bandSecs[i] ?? 0) : 0), 0);
            return (
              <span key={label} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: bandColor(first), opacity: 0.7 }} />
                {label} · {formatDuration(secs)}
              </span>
            );
          })}
        </p>
      )}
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
        metrics.map((m) => <MetricChart key={m.key} meta={m} xs={xs} time={time} values={series[m.key]} xMax={xMax} width={chartWidth} hover={hover} onHover={onHover} xLabel={xLabel} />)}
    </div>
  );
}

/** The route on an OpenStreetMap map: drag and zoom, start and finish marked, the hovered point follows the charts. */
export function RouteMap({ route, hoverPoint }: { route: [number, number][]; hoverPoint?: [number, number] | null }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.CircleMarker | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { scrollWheelZoom: false, attributionControl: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(m);
    const line = L.polyline(route, { color: SERIES.actual, weight: 4, opacity: 0.9 }).addTo(m);
    const finish = route[route.length - 1];
    L.circleMarker(finish, { radius: 8, color: '#1c1b20', weight: 3, fillColor: '#ffffff', fillOpacity: 1 }).addTo(m).bindTooltip(t('Finish'));
    L.circleMarker(route[0], { radius: 6, color: '#ffffff', weight: 2, fillColor: '#1b6d24', fillOpacity: 1 }).addTo(m).bindTooltip(t('Start'));
    m.fitBounds(line.getBounds(), { padding: [20, 20] });
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      marker.current = null;
    };
  }, [route]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!hoverPoint) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) marker.current = L.circleMarker(hoverPoint, { radius: 7, color: SERIES.actual, weight: 3, fillColor: '#ffffff', fillOpacity: 1 }).addTo(m);
    else marker.current.setLatLng(hoverPoint);
  }, [hoverPoint]);

  return <div ref={el} className="h-[320px] w-full overflow-hidden rounded-2xl border border-outline-variant/30 isolate" role="img" aria-label={t('Route')} />;
}
