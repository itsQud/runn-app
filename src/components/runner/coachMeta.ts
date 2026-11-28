import type { CoachEngine } from '../../lib/api';

export const ENGINE_META: Record<CoachEngine, { name: string; icon: string; short: string }> = {
  simple: { name: 'Simple Runn program', icon: 'sprint', short: 'Free · built into Runn' },
  ai: { name: 'AI coach', icon: 'neurology', short: 'Claude by Anthropic' },
};

export const usd = (n: number) => (n < 0.995 ? `${Math.max(1, Math.round(n * 100))}¢` : `$${n.toFixed(2)}`);
export const priceRange = (p: { low: number; high: number }) => `${usd(p.low)}–${usd(p.high)}`;
