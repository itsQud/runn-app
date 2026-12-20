// Shared UI/server selection rules. Choices are alternatives, never additive.
export const ONBOARDING_COUNTS = [2, 3, 4, 5] as const;
export const ONBOARDING_SESSION_TIERS = ['15', '30', '45', '60', '75', '90'] as const;
export type OnboardingSessionTier = typeof ONBOARDING_SESSION_TIERS[number];
export const PLAN_COUNTS = [2, 3, 4, 5, 6, 7] as const;
export const WEEKDAYS_MON0 = [0, 1, 2, 3, 4, 5, 6] as const;
export type OnboardingCount = typeof ONBOARDING_COUNTS[number];
export type Weekday = typeof WEEKDAYS_MON0[number];
export function scheduleNumbers<T extends number>(values: unknown, allowed: readonly T[]): T[] | undefined {
  if (!Array.isArray(values)) return undefined;
  return allowed.filter(n => values.includes(n));
}
export function legacyLongRunDays(day?: 'sat' | 'sun' | 'weekday'): Weekday[] {
  return day === 'sat' ? [5] : day === 'sun' ? [6] : day === 'weekday' ? [0, 1, 2, 3, 4] : [];
}
export function toggleChoice<T extends number>(values: readonly T[], choice: T): T[] {
  return values.includes(choice) ? values.filter(n => n !== choice) : [...values, choice].sort((a,b) => a-b);
}
export function chooseScheduleCount(choices: readonly number[], preferred: number, max: number): number {
  const within = choices.filter(n => n <= max);
  if (!within.length) return choices.length ? max : Math.min(preferred, max);
  return [...within].sort((a,b) => Math.abs(a-preferred)-Math.abs(b-preferred) || a-b)[0];
}
