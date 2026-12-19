import type { User } from '../auth.ts';

// This is a private release gate, not a feature preference or subscription.
// Nothing about the configured list is sent to clients other than their own boolean.
export function adaptiveCoachAllowed(user: Pick<User,'id'|'role'|'is_demo'>, env:NodeJS.ProcessEnv=process.env):boolean {
  if(env.RUNN_ADAPTIVE_COACH_PILOT!=='1'||user.role!=='runner'||user.is_demo!==0)return false;
  const ids=(env.RUNN_ADAPTIVE_COACH_OWNER_IDS??'').split(',').map(x=>x.trim());
  // Account IDs are UUIDs; malformed configuration disables the feature.
  if(ids.length>20||ids.some(x=>!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x)))return false;
  return ids.includes(user.id);
}
