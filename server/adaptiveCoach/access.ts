import type { User } from '../auth.ts';

/** The one RUNN plan engine is available to real runners who manage their own plan. */
export function runnCoachAvailable(user: Pick<User, 'role' | 'is_demo' | 'coach_id'>): boolean {
  return user.role === 'runner' && user.is_demo === 0 && !user.coach_id;
}
