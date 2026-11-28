import type { CoachEngine } from '../../lib/api';
import { t } from '../../i18n/i18n';

export const ENGINE_META: Record<CoachEngine, { name: string; icon: string }> = {
  simple: { get name() { return t('Simple Runn program'); }, icon: 'sprint' },
  ai: { get name() { return t('AI coach'); }, icon: 'neurology' },
};

export const usd = (n: number) => (n < 0.995 ? `${Math.max(1, Math.round(n * 100))}¢` : `$${n.toFixed(2)}`);
export const priceRange = (p: { low: number; high: number }) => `${usd(p.low)}–${usd(p.high)}`;
