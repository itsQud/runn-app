import { get } from '../db.ts';

// No polling, renewal, credential reads or provider calls from the status screen.
// A local saved record is evidence of an earlier import, not of current authorization.
export function garminImportStatus(userId: string) {
  const saved = get<{ count: number; first: string | null; last: string | null }>(
    `SELECT count(*) AS count, min(date) AS first, max(date) AS last FROM activities
     WHERE user_id = ? AND source = 'garmin' AND lower(type) LIKE '%run%'`, userId,
  );
  const request = get<{ at: string; ok: number; status: number | null }>(
    `SELECT at, ok, status FROM request_log
     WHERE user_id = ? AND kind = 'sync' AND service = 'garmin'
       AND operation LIKE 'GET /activitylist-service/activities/search/activities%'
     ORDER BY id DESC LIMIT 1`, userId,
  );
  return {
    officialApi: 'not-configured' as const,
    adaptiveHistory: 'unavailable' as const,
    legacySignInAvailable: false,
    storedRuns: saved?.count ?? 0,
    firstRunDate: saved?.first ?? null,
    lastRunDate: saved?.last ?? null,
    lastAttemptAt: request?.at ?? null,
    lastAttempt: !request ? 'none' : request.ok ? 'responded' :
      request.status === 401 || request.status === 403 ? 'not-authorized' :
      request.status === 429 ? 'rate-limited' : 'failed',
  };
}
