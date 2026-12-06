// Admin → Runn trainer settings: how hard the Runn trainer plans for each runner level.
// Stored in app_settings and handed to the plan prompt next to the runner's level.
import { getSetting, setSetting } from './db.ts';
import { LEVELS, type RunnerLevel } from './runnerLevel.ts';

export interface LevelIntensity {
  maxDaysPerWeek: number; // training days
  qualitySessions: number; // tempo / intervals per week
  longRunMaxKm: number;
  weeklyIncreasePct: number; // max volume growth week to week
  easySharePct: number; // share of weekly distance at easy effort
  note: string; // extra instruction for the Runn trainer
}

export const DEFAULT_INTENSITY: Record<RunnerLevel, LevelIntensity> = {
  beginner: { maxDaysPerWeek: 3, qualitySessions: 0, longRunMaxKm: 10, weeklyIncreasePct: 5, easySharePct: 95, note: '' },
  recreational: { maxDaysPerWeek: 4, qualitySessions: 1, longRunMaxKm: 18, weeklyIncreasePct: 8, easySharePct: 85, note: '' },
  intermediate: { maxDaysPerWeek: 5, qualitySessions: 2, longRunMaxKm: 28, weeklyIncreasePct: 10, easySharePct: 80, note: '' },
  advanced: { maxDaysPerWeek: 6, qualitySessions: 2, longRunMaxKm: 35, weeklyIncreasePct: 10, easySharePct: 80, note: '' },
};

const LIMITS: Record<keyof Omit<LevelIntensity, 'note'>, [number, number]> = {
  maxDaysPerWeek: [2, 7],
  qualitySessions: [0, 3],
  longRunMaxKm: [5, 42],
  weeklyIncreasePct: [0, 25],
  easySharePct: [50, 100],
};

const KEY = 'trainerIntensity';

export function getIntensity(): Record<RunnerLevel, LevelIntensity> {
  const saved = getSetting<Partial<Record<RunnerLevel, Partial<LevelIntensity>>>>(KEY) ?? {};
  return Object.fromEntries(LEVELS.map((l) => [l, { ...DEFAULT_INTENSITY[l], ...saved[l] }])) as Record<RunnerLevel, LevelIntensity>;
}

export function saveIntensity(input: unknown) {
  const out = getIntensity();
  const body = (input ?? {}) as Record<string, Record<string, unknown>>;
  for (const l of LEVELS) {
    const v = body[l];
    if (!v) continue;
    for (const [k, [lo, hi]] of Object.entries(LIMITS) as [keyof typeof LIMITS, [number, number]][]) {
      const n = Number(v[k]);
      if (Number.isFinite(n)) out[l][k] = Math.min(hi, Math.max(lo, Math.round(n)));
    }
    if (typeof v.note === 'string') out[l].note = v.note.trim().slice(0, 300);
  }
  setSetting(KEY, out);
  return out;
}

export function resetIntensity() {
  setSetting(KEY, {});
  return getIntensity();
}

/** The rules for this level, worded for the plan prompt. */
export function intensityForPrompt(level: RunnerLevel) {
  const s = getIntensity()[level];
  return {
    ...s,
    instruction:
      `Set by the coaching team; follow these limits strictly: at most ${s.maxDaysPerWeek} training days a week, at most ${s.qualitySessions} quality sessions (tempo/intervals) a week, ` +
      `long run at most ${s.longRunMaxKm} km, weekly volume up by at most ${s.weeklyIncreasePct}% from the previous week, about ${s.easySharePct}% of weekly distance at easy effort.` +
      (s.note ? ` Extra: ${s.note}` : ''),
  };
}
