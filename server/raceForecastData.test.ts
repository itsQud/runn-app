import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from './db.ts';
import { listVerifiedRaceFinishes, ownerRaceForecast, recordOwnerRaceForecast, removeVerifiedRaceFinish, saveVerifiedRaceFinish, validRaceFinish } from './raceForecastData.ts';

test('confirmed finishes are private, separate from goal times, and owner deletion is scoped', () => {
  for (const id of ['race_owner','race_other']) run(`INSERT INTO users (id,email,name,role,password_hash,created_at)
    VALUES (?,?,?,'runner','synthetic','2026-01-01')`,id,id+'@example.invalid',id);
  assert.equal(validRaceFinish('2026-11-07',42195,12000,'2026-11-30'),true);
  assert.equal(validRaceFinish('2027-01-07',42195,12000,'2026-11-30'),false);
  assert.equal(validRaceFinish('2026-11-07',42200,12000,'2026-11-30'),false);
  assert.equal(validRaceFinish('2026-11-07',42195,3000,'2026-11-30'),false);
  saveVerifiedRaceFinish('race_owner','finish1','2026-11-07',42195,12000,'2026-11-08T10:00:00Z');
  removeVerifiedRaceFinish('race_other','finish1');
  assert.equal(listVerifiedRaceFinishes('race_other').length,0);
  assert.equal(listVerifiedRaceFinishes('race_owner').length,1);
  assert.equal(ownerRaceForecast('race_other','2026-11-30','2027-05-01').distances.at(-1)?.today,null);
  assert.equal(ownerRaceForecast('race_owner','2026-11-30','2027-05-01').distances.at(-1)?.today?.seconds,12000);
  assert.equal(ownerRaceForecast('race_owner','2026-11-07','2027-05-01').distances.at(-1)?.today,null);
  assert.equal(ownerRaceForecast('race_owner','2026-11-30').distances.at(-1)?.change7dS,null);
  recordOwnerRaceForecast('race_owner','2026-11-23','2026-11-23T12:00:00Z');
  assert.equal(ownerRaceForecast('race_owner','2026-11-30').distances.at(-1)?.change7dS,0);
  assert.equal(ownerRaceForecast('race_other','2026-11-30').distances.at(-1)?.change7dS,null);
  run('INSERT INTO race_forecast_observations (user_id,date,distance_m,version,time_s,created_at) VALUES (?,?,?,?,?,?)',
    'race_owner','2026-10-31',42195,'race-forecast-1.1.0',12400,'2026-10-31T12:00:00Z');
  assert.equal(ownerRaceForecast('race_owner','2026-11-30').savedComparisons[0]?.snapshot?.errorSeconds,400);
  assert.deepEqual(ownerRaceForecast('race_other','2026-11-30').savedComparisons,[]);

  removeVerifiedRaceFinish('race_owner','finish1');
  assert.equal(listVerifiedRaceFinishes('race_owner').length,0);
  assert.deepEqual(ownerRaceForecast('race_owner','2026-11-30').savedComparisons,[]);
});

test('excluded sources and explicit test rows do not feed a forecast, even as merge candidates', () => {
  const id='race_cache';
  run(`INSERT INTO users (id,email,name,role,password_hash,created_at)
    VALUES (?,?,?,'runner','synthetic','2026-01-01')`,id,id+'@example.invalid',id);
  for (const [source,name,distance,duration] of [
    ['strava','Normal running',9000,2900], ['garmin','RUNN test',10000,3000],
    ['garmin','Ordinary running',null,2900],
  ] as const) {
    run(`INSERT INTO activities (id,user_id,source,name,type,start_local,date,distance_m,duration_s)
      VALUES (?,?,?,?,'Running','2026-11-27T08:00:00','2026-11-27',?,?)`,source+name,id,source,name,distance,duration);
  }
  assert.equal(ownerRaceForecast(id,'2026-11-30',undefined,true).cacheRuns,0);
  run(`INSERT INTO activities (id,user_id,source,name,type,start_local,date,distance_m,duration_s)
      VALUES ('real-fixture',?,'garmin','Ordinary unflagged run','Running','2026-11-27T09:00:00','2026-11-27',9000,2900)`,id);
  assert.equal(ownerRaceForecast(id,'2026-11-30',undefined,false).cacheRuns,0);
  assert.equal(ownerRaceForecast(id,'2026-11-30',undefined,true).cacheRuns,1);
});
