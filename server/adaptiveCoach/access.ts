import type { User } from '../auth.ts';

// Release eligibility is not consent. The client sees only its own feature boolean.
type Runner = Pick<User, 'id' | 'role' | 'is_demo' | 'created_at'>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
function time(value: string) {
  if (!iso.test(value)) return NaN;
  const n = Date.parse(value);
  return Number.isFinite(n) && new Date(n).toISOString().replace('.000Z','Z') === value.replace('.000Z','Z') ? n : NaN;
}
export function adaptiveCoachAllowed(user: Runner, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.RUNN_ADAPTIVE_COACH_PILOT !== '1' || user.role !== 'runner' || user.is_demo !== 0) return false;
  const raw = env.RUNN_ADAPTIVE_COACH_OWNER_IDS?.trim();
  const ids = raw ? raw.split(',').map(x => x.trim()) : [];
  if (ids.length > 20 || ids.some(x => !uuid.test(x))) return false;
  if (ids.includes(user.id)) return true;
  const cutoff = time(env.RUNN_ADAPTIVE_COACH_DEFAULT_FROM ?? '');
  const enrolled = time(user.created_at);
  return Number.isFinite(cutoff) && Number.isFinite(enrolled) && enrolled >= cutoff;
}

/** The one RUNN plan engine is available to real runners who manage their own plan. */
export function runnCoachAvailable(user: Pick<User, 'role' | 'is_demo' | 'coach_id'>): boolean {
  return user.role === 'runner' && user.is_demo === 0 && !user.coach_id;
}
