import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SERIES } from './styles';
import { num } from '../i18n/i18n';

// Lightweight SVG charts following the dataviz rules: thin marks with rounded
// data ends, recessive grid, a hover tooltip on every mark, legends for 2+
// series, text in text colours (never series colours). Validated pair:
// actual #0055d8, planned #00a0b8 (light surface).


interface Tip {
  x: number;
  y: number;
  content: ReactNode;
}

function Tooltip({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-inverse-surface text-inverse-on-surface px-3 py-2 text-xs font-label shadow-lg whitespace-nowrap"
      style={{ left: tip.x, top: tip.y - 8 }}
    >
      {tip.content}
    </div>
  );
}


/** Draw at the real container width so text stays a readable size. */
function useWidth(fallback = 0) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

/** Rounded-top bar path anchored to the baseline. */
function barPath(x: number, y: number, w: number, h: number, r = 4) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

export function Legend({ items }: { items: { label: string; color: string; hollow?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap gap-4 text-xs font-label text-on-surface-variant">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-sm"
            style={i.hollow ? { border: `2px solid ${i.color}` } : { background: i.color }}
          />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export interface GroupedBarDatum {
  label: string;
  values: { key: string; value: number; color: string; name: string }[];
  tooltip: ReactNode;
}

/** Vertical grouped bars (e.g. planned vs actual per week). */
export function GroupedBarChart({ data, unit, height = 200, ariaLabel }: { data: GroupedBarDatum[]; unit: string; height?: number; ariaLabel: string }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const { ref, width } = useWidth();
  const pad = { top: 16, right: 8, bottom: 26, left: 36 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(1, ...data.flatMap((d) => d.values.map((v) => v.value))));
  const groupW = innerW / Math.max(1, data.length);
  const series = data[0]?.values.length ?? 1;
  const barW = Math.max(4, Math.min(18, (groupW * 0.6) / series));
  const ticks = [0, max / 2, max];

  return (
    <div ref={ref} className="relative w-full min-w-0" style={{ minHeight: height }} onMouseLeave={() => setTip(null)}>
      {width > 0 && <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block" role="img" aria-label={ariaLabel}>
        {ticks.map((t) => {
          const y = pad.top + innerH - (t / max) * innerH;
          return (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="var(--color-surface-variant)" strokeWidth={1} />
              <text x={pad.left - 6} y={y + 4} textAnchor="end" className="fill-on-surface-variant" fontSize={11}>
                {Math.round(t)}
              </text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const gx = pad.left + i * groupW + (groupW - barW * series - 2 * (series - 1)) / 2;
          return (
            <g key={d.label}>
              {d.values.map((v, j) => {
                const h = (v.value / max) * innerH;
                const x = gx + j * (barW + 2);
                return <path key={v.key} d={barPath(x, pad.top + innerH - h, barW, h)} fill={v.color} />;
              })}
              {(groupW >= 52 || i % 2 === (data.length - 1) % 2) && (
                <text x={pad.left + i * groupW + groupW / 2} y={height - 8} textAnchor="middle" className="fill-on-surface-variant" fontSize={11}>
                  {d.label}
                </text>
              )}
              {/* Hit target bigger than the marks */}
              <rect
                x={pad.left + i * groupW}
                y={pad.top}
                width={groupW}
                height={innerH}
                fill="transparent"
                onMouseEnter={(e) => {
                  void e;
                  const scale = 1;
                  const top = Math.min(...d.values.map((v) => pad.top + innerH - (v.value / max) * innerH));
                  setTip({ x: (pad.left + i * groupW + groupW / 2) * scale, y: top * scale, content: d.tooltip });
                }}
              />
            </g>
          );
        })}
        <text x={pad.left} y={pad.top - 2} className="fill-on-surface-variant" fontSize={10}>
          {unit}
        </text>
      </svg>}
      <Tooltip tip={tip} />
    </div>
  );
}

/** Single-series line with markers; null values leave gaps. */
export function LineChart({
  points,
  height = 180,
  ariaLabel,
  color = SERIES.actual,
  format = (v: number) => num(v, 1),
  reference,
}: {
  points: { label: string; value: number | null; tooltip: ReactNode }[];
  height?: number;
  ariaLabel: string;
  color?: string;
  format?: (v: number) => string;
  reference?: { value: number; label: string };
}) {
  const [tip, setTip] = useState<Tip | null>(null);
  const { ref, width } = useWidth();
  const pad = { top: 16, right: 12, bottom: 26, left: 40 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const vals = points.map((p) => p.value).filter((v): v is number => v != null);
  if (reference) vals.push(reference.value);
  const lo = vals.length ? Math.floor(Math.min(...vals) - 1) : 0;
  const hi = vals.length ? Math.ceil(Math.max(...vals) + 1) : 1;
  const x = (i: number) => pad.left + (points.length <= 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => pad.top + innerH - ((v - lo) / (hi - lo || 1)) * innerH;

  const segments: string[] = [];
  let current = '';
  points.forEach((p, i) => {
    if (p.value == null) {
      if (current) segments.push(current);
      current = '';
    } else current += `${current ? 'L' : 'M'}${x(i)},${y(p.value)} `;
  });
  if (current) segments.push(current);

  return (
    <div ref={ref} className="relative w-full min-w-0" style={{ minHeight: height }} onMouseLeave={() => setTip(null)}>
      {width > 0 && <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block" role="img" aria-label={ariaLabel}>
        {[lo, (lo + hi) / 2, hi].map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="var(--color-surface-variant)" />
            <text x={pad.left - 6} y={y(t) + 4} textAnchor="end" className="fill-on-surface-variant" fontSize={11}>
              {format(t)}
            </text>
          </g>
        ))}
        {reference && (
          <g>
            <line x1={pad.left} x2={width - pad.right} y1={y(reference.value)} y2={y(reference.value)} stroke="var(--color-outline)" strokeDasharray="4 4" />
            <text x={width - pad.right} y={y(reference.value) - 5} textAnchor="end" className="fill-on-surface-variant" fontSize={11}>
              {reference.label}
            </text>
          </g>
        )}
        {segments.map((d) => (
          <path key={d} d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {points.map((p, i) =>
          p.value == null ? null : <circle key={p.label} cx={x(i)} cy={y(p.value)} r={4} fill={color} stroke="var(--color-surface-container-lowest)" strokeWidth={2} />,
        )}
        {points.map((p, i) => (
          <text
            key={`l-${p.label}`}
            x={x(i)}
            y={height - 8}
            textAnchor={i === points.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}
            className="fill-on-surface-variant"
            fontSize={11}
          >
            {i % (innerW / points.length < 44 ? 3 : 2) === (points.length - 1) % (innerW / points.length < 44 ? 3 : 2) ? p.label : ''}
          </text>
        ))}
        {points.map((p, i) => (
          <rect
            key={`h-${p.label}`}
            x={x(i) - innerW / Math.max(1, points.length - 1) / 2}
            y={pad.top}
            width={innerW / Math.max(1, points.length - 1)}
            height={innerH}
            fill="transparent"
            onMouseEnter={(e) => {
              void e;
              if (p.value == null) return setTip(null);
              const scale = 1;
              setTip({ x: x(i) * scale, y: y(p.value) * scale, content: p.tooltip });
            }}
          />
        ))}
      </svg>}
      <Tooltip tip={tip} />
    </div>
  );
}

/** Ring showing a 0–1 share (e.g. plan adherence). */
/** `quiet`: grey instead of green/amber/red, for screens whose one accent is elsewhere. */
export function Ring({ value, size = 88, label, quiet }: { value: number | null; size?: number; label: string; quiet?: boolean }) {
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  const v = value ?? 0;
  const color = value == null || v === 0 ? 'transparent' : quiet ? 'var(--color-on-surface-variant)' : v >= 0.8 ? '#1b6d24' : v >= 0.6 ? 'var(--color-chart)' : '#ba1a1a';
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} role="img" aria-label={label}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-surface-container-high)" strokeWidth={8} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={8}
          strokeLinecap="round"
          strokeDasharray={`${c * v} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="absolute font-headline text-lg text-on-surface">{value == null ? '–' : `${Math.round(v * 100)}%`}</span>
    </div>
  );
}
