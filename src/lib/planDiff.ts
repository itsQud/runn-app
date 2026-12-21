// The few numbers that tell a runner how a new plan differs from what is in their calendar now.
type Session = { date: string; kind: string; distanceM?: number; durationS?: number; paceSPerKm?: number };

export interface PlanFacts {
  runsPerWeek: number;
  /** Average planned running time a week, minutes; null when too few sessions have a length. */
  minutesPerWeek: number | null;
  /** The longest planned run, minutes. */
  longestMinutes: number | null;
  /** Tempo and interval sessions a week. */
  qualityPerWeek: number;
}

const DAY_MS = 86_400_000;
const round1 = (n: number) => Math.round(n * 10) / 10;

function minutes(s: Session): number | null {
  if (s.durationS && s.durationS > 0) return s.durationS / 60;
  if (s.distanceM && s.paceSPerKm) return (s.distanceM / 1000) * s.paceSPerKm / 60;
  return null;
}

/** Facts for the sessions between from and to (inclusive), averaged over the weeks in that window. */
export function planFacts(sessions: Session[], from: string, to: string): PlanFacts {
  const runs = sessions.filter((s) => s.kind !== 'rest' && s.date >= from && s.date <= to);
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
  const weeks = Math.max(1, days / 7);
  const lengths = runs.map(minutes).filter((m): m is number => m != null);
  const enough = runs.length > 0 && lengths.length * 2 >= runs.length;
  return {
    runsPerWeek: round1(runs.length / weeks),
    minutesPerWeek: enough ? Math.round(lengths.reduce((a, b) => a + b, 0) / weeks) : null,
    longestMinutes: lengths.length ? Math.round(Math.max(...lengths)) : null,
    qualityPerWeek: round1(runs.filter((s) => s.kind === 'tempo' || s.kind === 'intervals').length / weeks),
  };
}
