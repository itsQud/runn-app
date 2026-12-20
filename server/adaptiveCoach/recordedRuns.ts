import { all } from '../db.ts';
import { addDays, todayLocal } from '../analytics/dates.ts';
import type { Profile, Run, Timed } from './engine.ts';
import { joinRecordedRuns, type SavedRunSummary } from './recordedRunSummary.ts';

/** Read first-party aggregates, never the owner's route, device or fitness import. */
export function addConsentedRecordedRuns<T extends Run>(
  owner:string, manual:Timed<T>[], profile:Timed<Profile>, asOf:string,
):Timed<T|Run>[] {
  if(profile.useGpsRecordings!==true||profile.knownAt>asOf)return manual;
  const now=Date.parse(asOf);
  const localDay=todayLocal(new Date(now));
  const rows=all<SavedRunSummary>(`
    SELECT id, day, started_at AS startedAt, observed_through AS observedThrough,
           saved_at AS savedAt, seconds, distance_m AS distanceM
    FROM activity_recording_load
    WHERE owner_id=? AND day BETWEEN ? AND ? AND saved_at<=?
    ORDER BY saved_at ASC, id ASC`,owner,addDays(localDay,-365),localDay,now);
  return joinRecordedRuns(manual,rows,asOf);
}
