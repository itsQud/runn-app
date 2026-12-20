import { isOwnerRunSource } from './recordedRunSummary.ts';
import { addDays, daysBetween, isDate } from '../analytics/dates.ts';
import { known, type Run, type Timed } from './engine.ts';
import { goalWindows, type Macrocycle } from './macrocycle.ts';
import { raceSpecificity } from './specificity.ts';

const WINDOW_DAYS = 42;
const FINISH_DAYS = 180;
const validDate = (d: string) => isDate(d) && addDays(d, 0) === d;
const measured = (n: unknown, min: number, max: number): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
type Focus = 'intervals' | 'tempo' | 'long';
const focusByBand = { '5k': 'intervals', '10k': 'intervals', half: 'tempo', marathon: 'long' } as const;
type Finish = { date: string; distanceM: number; seconds: number; knownAt: string };
type Input = { outline: Macrocycle; date: string; asOf: string; runs: ReadonlyArray<Timed<Run>>; finishes: ReadonlyArray<Finish> };

/** Observations about a dated goal, not a readiness score, forecast or prescription. */
export function racePreparationEvidence({ outline, date, asOf, runs, finishes }: Input) {
  const { goal, raceBand } = outline;
  const { specificDays } = goalWindows(goal.distanceM);
  const from = addDays(date, -WINDOW_DAYS);
  const to = addDays(date, -1);
  const specificFrom = addDays(goal.date, -specificDays);
  const currentPhase = outline.phases.find(p => p.from <= date && date <= p.to)?.phase ?? null;
  const focus: Focus | null = raceBand === 'custom' ? null : focusByBand[raceBand];
  const seen = new Set<string>();
  const eligible = runs.filter(r => known(r, asOf) && validDate(r.date) && r.date >= from && r.date <= to &&
      isOwnerRunSource(r.sources) &&
      measured(r.seconds, 1, 64800))
    .sort((a,b) => a.knownAt.localeCompare(b.knownAt) || a.id.localeCompare(b.id))
    .filter(r => {
      const key = [r.date, r.seconds, r.distanceM ?? ''].join(':');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const marked = eligible.filter(r => r.kind != null);
  const focused = focus ? marked.filter(r => r.kind === focus) : [];
  const longDistances = marked.filter(r => r.kind === 'long').map(r => r.distanceM)
    .filter((d): d is number => measured(d, 1, 200000));
  const previous = raceBand === 'custom' ? undefined : finishes.filter(r => validDate(r.date) &&
      r.date >= addDays(date, -FINISH_DAYS) && r.date <= to && r.date <= r.knownAt.slice(0, 10) &&
      Number.isFinite(Date.parse(r.knownAt)) && Date.parse(r.knownAt) <= Date.parse(asOf) &&
      measured(r.distanceM, 1, 200000) && measured(r.seconds / r.distanceM, .145, .95) &&
      raceSpecificity(r.distanceM)?.band === raceBand)
    .sort((a,b) => b.date.localeCompare(a.date) || b.knownAt.localeCompare(a.knownAt))[0];

  return {
    version: 'race-preparation-0.1.0' as const, currentPhase, daysToRace: daysBetween(date, goal.date),
    window: { from, to, days: WINDOW_DAYS }, specificFrom, focus,
    status: !focus ? 'unsupported' as const : !eligible.length ? 'no-runs' as const :
      !marked.length ? 'unclassified' as const : !focused.length ? 'not-observed' as const : 'observed' as const,
    runs: eligible.length, classified: marked.length, focusSessions: focused.length,
    focusSessionsInSpecificWindow: focused.filter(r => r.date >= specificFrom).length,
    latestFocusDate: focused.map(r => r.date).sort().at(-1) ?? null,
    longestMarkedLongM: longDistances.length ? Math.max(...longDistances) : null,
    previousFinish: previous ? { date: previous.date, seconds: previous.seconds } : null,
    finishWindowDays: FINISH_DAYS,
  };
}
