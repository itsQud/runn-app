import type { Availability, Workout, WorkoutKind } from './compliance.ts';
import { addDays, daysBetween, weekdayMon0 } from './dates.ts';
import { paceAtFraction, timeForVdot, vdotFromRace } from './fitness.ts';
import { t } from '../i18n.ts';

// Builds a training block toward a race: base → build → peak → taper.
// The trainer can then edit any day. Days the runner marked "can't train"
// are left empty and "low" days become short easy runs.

export interface GenerateInput {
  startDate: string; // first day to fill
  raceDate: string;
  distanceM: number;
  targetTimeS: number;
  currentWeeklyKm: number;
  availability: Availability[];
}

type Draft = Omit<Workout, 'id'>;

const fmtPace = (sPerKm: number) => {
  const m = Math.floor(sPerKm / 60);
  const s = Math.round(sPerKm % 60);
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, '0')}`;
};

function profile(distanceM: number) {
  if (distanceM >= 30000) return { peakKm: 70, minPeakKm: 50, maxPeakKm: 95, longCapKm: 32, taperWeeks: 3 };
  if (distanceM >= 15000) return { peakKm: 45, minPeakKm: 35, maxPeakKm: 65, longCapKm: 20, taperWeeks: 2 };
  if (distanceM >= 8000) return { peakKm: 35, minPeakKm: 28, maxPeakKm: 55, longCapKm: 16, taperWeeks: 1 };
  return { peakKm: 30, minPeakKm: 22, maxPeakKm: 45, longCapKm: 12, taperWeeks: 1 };
}

// Share of the week's distance per weekday (Mon … Sun). Mon and Fri are rest.
const WEEK_SHARES: { kind: WorkoutKind; share: number }[] = [
  { kind: 'rest', share: 0 },
  { kind: 'easy', share: 0.2 },
  { kind: 'tempo', share: 0.18 }, // alternates with intervals in build/peak
  { kind: 'easy', share: 0.15 },
  { kind: 'rest', share: 0 },
  { kind: 'recovery', share: 0.12 },
  { kind: 'long', share: 0.35 },
];

export function generatePlan(input: GenerateInput): Draft[] {
  const totalDays = daysBetween(input.startDate, input.raceDate);
  if (totalDays < 14) throw new Error('The race needs to be at least two weeks away to build a plan.');

  const p = profile(input.distanceM);
  const targetVdot = vdotFromRace(input.distanceM, input.targetTimeS);
  const pace = {
    recovery: paceAtFraction(targetVdot, 0.62),
    easy: paceAtFraction(targetVdot, 0.68),
    long: paceAtFraction(targetVdot, 0.72),
    tempo: paceAtFraction(targetVdot, 0.88),
    intervals: paceAtFraction(targetVdot, 0.975),
    race: input.targetTimeS / (input.distanceM / 1000),
    marathon: timeForVdot(42195, targetVdot) / 42.195,
  };

  const weeks = Math.ceil((totalDays + 1) / 7);
  const peakKm = Math.min(p.maxPeakKm, Math.max(p.minPeakKm, input.currentWeeklyKm * 1.5, p.peakKm * 0.85));
  const startKm = Math.min(peakKm * 0.9, Math.max(input.currentWeeklyKm, peakKm * 0.55, 15));
  const buildWeeks = Math.max(1, weeks - p.taperWeeks);
  const taperFactors = [0.75, 0.6, 0.4].slice(3 - Math.min(p.taperWeeks, weeks - 1));

  const availability = new Map(input.availability.map((a) => [a.date, a]));
  const drafts: Draft[] = [];

  for (let d = 0; d <= totalDays; d++) {
    const date = addDays(input.startDate, d);
    const week = Math.floor(d / 7);
    const weekday = weekdayMon0(date);
    const phase = week < buildWeeks * 0.4 ? 'base' : week < buildWeeks ? 'build' : 'taper';

    // Weekly volume: linear ramp to peak, every 4th week a 20% cutback, then taper.
    let weekKm: number;
    const ramp = week < buildWeeks ? (buildWeeks > 1 ? week / (buildWeeks - 1) : 1) : 0;
    const cutback = week < buildWeeks - 1 && (week + 1) % 4 === 0;
    if (week < buildWeeks) {
      weekKm = startKm + (peakKm - startKm) * ramp;
      if (cutback) weekKm *= 0.8;
    } else {
      weekKm = peakKm * (taperFactors[week - buildWeeks] ?? 0.4);
    }

    if (date === input.raceDate) {
      drafts.push({
        date,
        kind: 'race',
        title: t('Race day'),
        distanceM: input.distanceM,
        paceSPerKm: pace.race,
        notes: t('Goal pace {pace}/km. Start controlled for the first few km.', { pace: fmtPace(pace.race) }),
      });
      continue;
    }

    let { kind, share } = WEEK_SHARES[weekday];
    const daysToRace = daysBetween(date, input.raceDate);
    if (daysToRace <= 6) {
      // Race week: short and sharp, rest the day before.
      if (daysToRace === 1) kind = 'rest';
      else if (kind === 'long' || kind === 'tempo') kind = 'easy';
      share = kind === 'rest' ? 0 : 0.1;
    }
    if (kind === 'tempo' && phase !== 'base' && week % 2 === 1) kind = 'intervals';

    const avail = availability.get(date);
    if (avail?.status === 'unavailable') continue;
    if (kind === 'rest') {
      drafts.push({ date, kind: 'rest', title: t('Rest'), notes: t('Full rest or light mobility.') });
      continue;
    }

    let km = weekKm * share;
    if (kind === 'long') {
      // Long runs build toward the cap (≈ 30+ km for a marathon) even when weekly volume is modest.
      const progressive = week < buildWeeks ? p.longCapKm * (0.55 + 0.45 * ramp) * (cutback ? 0.8 : 1) : 0;
      km = Math.min(p.longCapKm, Math.max(km, progressive));
    }
    if (avail?.status === 'low') {
      kind = 'easy';
      km = Math.min(km, 6);
    }
    km = Math.max(3, Math.round(km));

    const draft: Draft = { date, kind, title: '', distanceM: km * 1000 };
    switch (kind) {
      case 'easy':
        Object.assign(draft, {
          title: avail?.status === 'low' ? t('Easy run (low day)') : t('Easy run'),
          paceSPerKm: pace.easy,
          notes: avail?.status === 'low' ? t('You asked for a low day: keep it relaxed, walk breaks are fine.') : t('Conversational pace.'),
        });
        break;
      case 'recovery':
        Object.assign(draft, { title: t('Recovery run'), paceSPerKm: pace.recovery, notes: t('Very easy. Shorten it if your legs feel heavy.') });
        break;
      case 'long':
        Object.assign(draft, {
          title: t('Long run'),
          paceSPerKm: pace.long,
          notes:
            phase === 'build' && input.distanceM >= 30000 && km >= 20
              ? t('Steady at {pace}/km; last 5 km at marathon pace {mp}/km.', { pace: fmtPace(pace.long), mp: fmtPace(pace.marathon) })
              : t('Steady at {pace}/km.', { pace: fmtPace(pace.long) }),
        });
        break;
      case 'tempo': {
        const tempoKm = Math.max(3, Math.round(km * 0.5));
        Object.assign(draft, {
          title: t('Tempo run'),
          paceSPerKm: pace.tempo,
          notes: t('Warm up 2 km · {km} km at {pace}/km · cool down.', { km: tempoKm, pace: fmtPace(pace.tempo) }),
        });
        break;
      }
      case 'intervals': {
        const reps = Math.min(8, Math.max(4, Math.round(km * 0.45)));
        Object.assign(draft, {
          title: t('Intervals'),
          paceSPerKm: pace.intervals,
          notes: t('Warm up 2 km · {reps} × 1 km at {pace}/km with 2 min jog · cool down.', { reps, pace: fmtPace(pace.intervals) }),
        });
        break;
      }
    }
    drafts.push(draft);
  }
  return drafts;
}
