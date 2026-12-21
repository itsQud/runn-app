import type { User } from '../auth.ts';
import { get } from '../db.ts';

/** "Igno planas": the catalog plan whose weeks the RUNN coach writes (server/adaptivePlan.ts). */
export const ADAPTIVE_PLAN_ID = 'igno-planas';

/** Accounts that may train on the RUNN coach: real runners who manage their own plan. */
export function runnCoachEligible(user: Pick<User, 'role' | 'is_demo' | 'coach_id'>): boolean {
  return user.role === 'runner' && user.is_demo === 0 && !user.coach_id;
}

/** The RUNN coach plans this runner's weeks only while they are on Igno planas. */
export function runnCoachAvailable(user: Pick<User, 'id' | 'role' | 'is_demo' | 'coach_id'>): boolean {
  if (!runnCoachEligible(user)) return false;
  return get<{ plan_id: string | null }>('SELECT plan_id FROM users WHERE id = ?', user.id)?.plan_id === ADAPTIVE_PLAN_ID;
}
