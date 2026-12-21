import type { User } from '../auth.ts';

/** Accounts that could train on the RUNN coach: real runners who manage their own plan. */
export function runnCoachEligible(user: Pick<User, 'role' | 'is_demo' | 'coach_id'>): boolean {
  return user.role === 'runner' && user.is_demo === 0 && !user.coach_id;
}

/**
 * The RUNN coach (weeks computed from the runner's private profile) is off unless RUNN_ADAPTIVE_COACH=1.
 * Plans come from the catalog; no catalog plan turns it on.
 */
export function runnCoachAvailable(user: Pick<User, 'id' | 'role' | 'is_demo' | 'coach_id'>): boolean {
  return process.env.RUNN_ADAPTIVE_COACH === '1' && runnCoachEligible(user);
}
