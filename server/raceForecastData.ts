import { compareSavedForecasts, type SavedForecastDay } from './analytics/savedForecastComparison.ts';
import { mergeRows } from './activities.ts';
import { RACE_DISTANCES, forecastRaceResults } from './analytics/raceForecast.ts';
import { addDays, isDate } from './analytics/dates.ts';
import { all, run } from './db.ts';

type StoredRace = { id: string; date: string; distance_m: number; seconds: number; recorded_at: string };
export const raceDistanceIsSupported = (distance: number) => RACE_DISTANCES.some((d) => d === distance);

export function listVerifiedRaceFinishes(ownerId: string) {
  return all<StoredRace>(`SELECT id, date, distance_m, seconds, recorded_at FROM race_forecast_finishes
    WHERE user_id = ? ORDER BY date DESC, distance_m`, ownerId).map((row) => ({
    id: row.id, date: row.date, distanceM: row.distance_m, seconds: row.seconds, knownAt: row.recorded_at,
  }));
}

export function validRaceFinish(date: string, distanceM: number, seconds: number, today: string) {
  return isDate(date) && date <= today && raceDistanceIsSupported(distanceM) && Number.isInteger(seconds)
    && seconds / distanceM >= .145 && seconds / distanceM <= .95;
}

export function saveVerifiedRaceFinish(ownerId: string, id: string, date: string, distanceM: number, seconds: number, recordedAt: string) {
  run(`INSERT INTO race_forecast_finishes (id,user_id,date,distance_m,seconds,recorded_at) VALUES (?,?,?,?,?,?)
       ON CONFLICT(user_id,date,distance_m) DO UPDATE SET seconds=excluded.seconds, recorded_at=excluded.recorded_at`,
    id, ownerId, date, distanceM, seconds, recordedAt);
}

export function removeVerifiedRaceFinish(ownerId: string, id: string) {
  run('DELETE FROM race_forecast_finishes WHERE user_id = ? AND id = ?', ownerId, id);
}

const TEST_TITLE = /\b(?:runn|test|tests|testas|testinis)\b/i;

function trainingObservations(ownerId: string, asOf: string) {
  // Start with eligible independent device rows, BEFORE merging. A combined
  // legacy UI row may fill Garmin blanks from Strava; that must not leak here.
  const rows = all<Parameters<typeof mergeRows>[0][number]>(`SELECT id,source,name,type,start_local,date,
    distance_m,duration_s,avg_hr,max_hr,elevation_m,calories
    FROM activities WHERE user_id=? AND source='garmin' AND date BETWEEN ? AND ?`,
  ownerId, addDays(asOf, -168), asOf);
  const runs = mergeRows(rows).flatMap((a) => {
    if (!a.isRun || TEST_TITLE.test(a.name) || !a.distanceM || !a.durationS) return [];
    return [{ date:a.date, distanceM:a.distanceM, seconds:a.durationS,
      paceComparable: !/trail|treadmill/i.test(a.type) &&
        (a.elevationM == null || a.elevationM / a.distanceM < .025) }];
  });
  return runs;
}

export function ownerRaceForecast(ownerId: string, asOf: string, goalDate?: string, deviceHistoryEnabled = process.env.RUNN_RACE_FORECAST_CACHED_GARMIN === '1') {
  const finishes = listVerifiedRaceFinishes(ownerId);
  // A run's calendar date is not its historical ingestion timestamp. Historic
  // comparisons only read real saved observations, not reconstructed old points.
  const runs = deviceHistoryEnabled ? trainingObservations(ownerId, asOf) : [];
  const current = forecastRaceResults({asOf,goalDate,races:finishes,runs});
  const previous = deviceHistoryEnabled ? [] : all<{ distance_m:number; time_s:number }>(`
    SELECT distance_m,time_s FROM race_forecast_observations
    WHERE user_id=? AND date=? AND version=?`, ownerId, addDays(asOf,-7), current.version);
  const saved=finishes.some(f=>f.date<=asOf&&f.date>=addDays(asOf,-90))?all<SavedForecastDay>(`
    SELECT date,distance_m AS distanceM,version,time_s AS seconds,created_at AS createdAt
    FROM race_forecast_observations WHERE user_id=? AND date BETWEEN ? AND ?`,
  ownerId,addDays(asOf,-90),asOf):[];
  return {
    ...current, finishes, savedComparisons:compareSavedForecasts(asOf,finishes,saved), cacheRuns:runs.length, deviceHistoryEnabled,
    distances:current.distances.map((d) => {
      const earlier = previous.find((old) => old.distance_m === d.distanceM);
      return {...d, change7dS:earlier && d.today ? d.today.seconds-earlier.time_s : null};
    }),
  };
}

export function recordOwnerRaceForecast(ownerId: string, asOf: string, recordedAt: string) {
  // Retain genuine owner-result-only observations. Do not retain device-derived
  // forecasts while approval for historical device analytics has not been established.
  if (process.env.RUNN_RACE_FORECAST_CACHED_GARMIN === '1') return;
  const forecast = ownerRaceForecast(ownerId, asOf, undefined, false);
  for (const d of forecast.distances) {
    if (!d.today) continue;
    run(`INSERT OR IGNORE INTO race_forecast_observations (user_id,date,distance_m,version,time_s,created_at)
      VALUES (?,?,?,?,?,?)`, ownerId, asOf, d.distanceM, forecast.version, d.today.seconds, recordedAt);
  }
  run('DELETE FROM race_forecast_observations WHERE user_id=? AND date<?', ownerId, addDays(asOf,-90));
}
