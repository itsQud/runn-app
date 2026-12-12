// Bands, smoothing and verdicts for the activity charts (kept apart from the components for fast refresh).
import { t } from '../i18n/i18n';

export type Tone = 'good' | 'ok' | 'bad' | 'zone';
export interface Band {
  /** In displayed units (after transform). null = open end. */
  from: number | null;
  to: number | null;
  tone: Tone;
  label: string;
  /** Own colour (heart-rate zones); otherwise the tone's colour. */
  color?: string;
}

export const TONE_COLOR: Record<Exclude<Tone, 'zone'>, string> = { good: '#1e9e55', ok: '#e0a100', bad: '#d93025' };
export const bandColor = (b: Band) => b.color ?? (b.tone === 'zone' ? '#9e9e9e' : TONE_COLOR[b.tone]);

/** Rolling mean over a time window (seconds), centred. Gaps stay gaps. */
export function smoothSeries(values: (number | null)[], time: number[], windowS: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let lo = 0;
  let hi = 0;
  let sum = 0;
  let n = 0;
  const half = windowS / 2;
  for (let i = 0; i < values.length; i++) {
    while (hi < values.length && time[hi] <= time[i] + half) {
      const v = values[hi];
      if (v != null && Number.isFinite(v)) {
        sum += v;
        n++;
      }
      hi++;
    }
    while (time[lo] < time[i] - half) {
      const v = values[lo];
      if (v != null && Number.isFinite(v)) {
        sum -= v;
        n--;
      }
      lo++;
    }
    out[i] = values[i] == null || !n ? null : sum / n;
  }
  return out;
}

export const inBand = (v: number, b: Band) => (b.from == null || v >= b.from) && (b.to == null || v < b.to);

/** Seconds spent in each band. */
export function timeInBands(values: (number | null)[], time: number[], bands: Band[]): number[] {
  const secs = bands.map(() => 0);
  for (let i = 1; i < values.length; i++) {
    const v = values[i];
    if (v == null || !Number.isFinite(v)) continue;
    const k = bands.findIndex((b) => inBand(v, b));
    if (k >= 0) secs[k] += Math.min(30, time[i] - time[i - 1]);
  }
  return secs;
}

/** good / ok / bad from the share of time in good and weak bands; null when the bands aren't graded. */
export function verdictOf(bands: Band[] | undefined, secs: number[]): Exclude<Tone, 'zone'> | null {
  if (!bands?.length || bands.every((b) => b.tone === 'zone')) return null;
  const total = secs.reduce((s, v) => s + v, 0);
  if (!total) return null;
  const share = (tone: Tone) => bands.reduce((s, b, i) => s + (b.tone === tone ? secs[i] : 0), 0) / total;
  if (share('good') >= 0.6) return 'good';
  if (share('bad') >= 0.4) return 'bad';
  return 'ok';
}

export const VERDICT_LABEL = (v: Exclude<Tone, 'zone'>) => ({ good: t('Good'), ok: t('Fair'), bad: t('Weak') })[v];

