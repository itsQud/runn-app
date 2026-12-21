/** Maps the private RUNN coach proposal to empty calendar cells; applying workouts is a separate explicit action. */
const sessionLabels = {
  run_walk: ['Lengvas bėgimas su ėjimu', 'Easy run–walk'],
  easy: ['Lengvas bėgimas', 'Easy run'],
  long: ['Ilgasis lengvas bėgimas', 'Easy long run'],
  tempo: ['Kontroliuojamas tempas', 'Controlled tempo'],
  intervals: ['Trumpi intervalai', 'Short intervals'],
} as const;

export type AdaptiveCalendarSession = {
  date: string;
  kind: keyof typeof sessionLabels;
  minutes: number;
};

export type AdaptiveCalendarPreview = {
  profile: object | null;
  plan?: {
    date: string;
    status: string;
    sessions: Array<{ date: string; kind: string; minutes: number }>;
  };
};

export const adaptiveCalendarLabel = (kind: AdaptiveCalendarSession['kind'], lithuanian: boolean) => sessionLabels[kind][lithuanian ? 0 : 1];

export function visibleAdaptiveCalendarSessions(
  response: AdaptiveCalendarPreview | undefined,
  today: string,
  days: ReadonlyArray<{date: string; workout?: unknown | null; availability?: {status: string} | null; activities: ReadonlyArray<{isRun: boolean}>}>,
): Map<string, AdaptiveCalendarSession> {
  const result = new Map<string, AdaptiveCalendarSession>();
  const { plan, profile } = response ?? {};
  if (!profile || !plan || plan.date !== today || !['normal', 'reduced', 'conservative'].includes(plan.status) || !Array.isArray(plan.sessions)) return result;

  const eligible = new Set(days
    .filter((d) => d.date >= today && !d.workout && d.availability?.status !== 'unavailable' && !d.activities.some((activity) => activity.isRun))
    .map((d) => d.date));
  for (const session of plan.sessions) {
    if (!session || !eligible.has(session.date) || !Object.hasOwn(sessionLabels, session.kind) ||
      !Number.isInteger(session.minutes) || session.minutes <= 0 || result.has(session.date)) continue;
    result.set(session.date, {...session, kind: session.kind as AdaptiveCalendarSession['kind']});
  }
  return result;
}
