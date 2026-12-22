import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccount } from './accounts.ts';
import { get, run } from './db.ts';
import { activitySourceLimit, fromGarmin, fromStrava, importHistory, isRunType, listActivities, mergeRows, parseActivityImport, saveActivities, type GarminRaw, type StravaRaw } from './activities.ts';
import { addDays } from './analytics/dates.ts';

const rawGarmin:GarminRaw = {activityId:8000001,activityName:'Synthetic local run',
  activityType:{typeKey:'trail_running'},startTimeLocal:'2026-03-29 03:15:00',
  distance:10000,movingDuration:0,duration:3900,averageHR:150};
const rawStrava:StravaRaw = {id:8000011,name:'Synthetic second copy',sport_type:'TrailRun',
  start_date_local:'2026-03-29T03:16:00Z',distance:10030,moving_time:3850,max_heartrate:172,total_elevation_gain:300};
const runner=(name:string)=>createAccount({name,email:name+'@example.invalid',role:'runner'});
const last=(id:string)=>get<{last_sync_at:string|null}>('SELECT last_sync_at FROM users WHERE id=?',id)?.last_sync_at;

test('strict import isolates malformed rows without aborting good activity and uses observed duration fallback',()=>{
  const parsed=parseActivityImport('garmin',[
    null,{...rawGarmin,activityId:undefined},{...rawGarmin,activityId:0},{...rawGarmin,startTimeLocal:'2026-02-31 16:00:00'},
    {...rawGarmin,startTimeLocal:undefined},rawGarmin,rawGarmin,
  ]);
  assert.equal(parsed.received,7);
  assert.equal(parsed.discarded,6);
  assert.equal(parsed.rows[0].start_local,'2026-03-29T03:15:00');
  assert.equal(parsed.rows[0].duration_s,3900);
  assert.equal(isRunType(parsed.rows[0].type),true);
  assert.equal(isRunType('Track Cycling'),false);
  assert.deepEqual(parseActivityImport('strava',[]),{rows:[],received:0,discarded:0});
  assert.throws(()=>parseActivityImport('garmin',{message:'unexpected payload'}),/Invalid Garmin/);
  assert.throws(()=>parseActivityImport('strava',null),/Invalid Strava/);
});

test('same runner updates its corrected start, while global-ID conflict never touches another owner',()=>{
  const a=runner('synthetic-activity-owner-a'),b=runner('synthetic-activity-owner-b');
  const orig=fromGarmin(rawGarmin);
  const stored=saveActivities(a.id,[orig]);
  assert.equal(stored.stored,1);
  const correction=fromGarmin({...rawGarmin,activityName:'Corrected synthetic run',startTimeLocal:'2026-03-30 04:15:00'});
  assert.equal(saveActivities(a.id,[correction]).stored,1);
  assert.deepEqual(saveActivities(b.id,[{...correction,name:'Must not change A',distance_m:32000}]),{stored:0,discarded:0,conflicts:1});
  assert.deepEqual(listActivities(b.id),[]);
  assert.equal(last(b.id),null);
  const activity=listActivities(a.id)[0];
  assert.equal(activity.name,'Corrected synthetic run');
  assert.equal(activity.date,'2026-03-30');
  assert.equal(activity.distanceM,10000);
});

test('empty import does not falsely mark sync and Strava does not suppress Garmin first import',()=>{
  const a=runner('synthetic-activity-owner-c');
  assert.deepEqual(saveActivities(a.id,[]),{stored:0,discarded:0,conflicts:0});
  assert.equal(last(a.id),null);
  const malformed=fromGarmin({...rawGarmin,activityId:8000007,startTimeLocal:'bad'});
  assert.equal(saveActivities(a.id,[malformed]).discarded,1);
  assert.equal(last(a.id),null);
  saveActivities(a.id,[fromStrava({...rawStrava,id:8000008})]);
  assert(last(a.id));
  assert.equal(activitySourceLimit(a.id,'garmin'),100);
  assert.equal(activitySourceLimit(a.id,'strava'),40);
  assert.equal(activitySourceLimit(a.id,'strava',7),7);
  assert.equal(activitySourceLimit(a.id,'garmin',250),100);
  // A prior calendar/sync timestamp isn't evidence of a Garmin activity.
  run('UPDATE users SET last_sync_at=? WHERE id=?','2026-12-01T04:30:00Z',a.id);
  assert.equal(activitySourceLimit(a.id,'garmin'),100);
});

test('provider duplicate merges one run with Garmin metrics, but not different sport or ambiguous candidates',()=>{
  const g=fromGarmin(rawGarmin),s=fromStrava(rawStrava);
  const merged=mergeRows([s,g]);
  assert.equal(merged.length,1);
  assert.deepEqual(merged[0].sources,['garmin','strava']);
  assert.equal(merged[0].distanceM,g.distance_m);
  assert.equal(merged[0].maxHr,172);
  assert.equal(mergeRows([g,fromStrava({...rawStrava,sport_type:'Ride'})]).length,2);
  assert.equal(mergeRows([g,{...s,duration_s:1500}]).length,2);
  assert.equal(mergeRows([g,{...s,start_local:'bad'}]).length,2);
  assert.equal(mergeRows([g,s,{...s,id:'strava-8000012',start_local:'2026-03-29T03:16:25'}]).length,3);
  assert.equal(mergeRows([g,{...g,id:'garmin-8000002',start_local:'2026-03-29T03:15:40'},s]).length,3);
});

test('missing distance does not create an unsupported duplicate',()=>{
  const g=fromGarmin(rawGarmin),s=fromStrava(rawStrava);
  assert.equal(mergeRows([g,{...s,distance_m:null,duration_s:null}]).length,2);
  assert.equal(mergeRows([g,{...s,distance_m:null,duration_s:3898}]).length,1);
  assert.equal(mergeRows([g,{...s,distance_m:null,duration_s:3898,start_local:'2026-03-29T03:17:30'}]).length,2);
});

test('a year of history is imported page by page, resumes after a failure and then stops',async()=>{
  const a=runner('synthetic-activity-owner-history');
  const today='2026-12-22';
  // One activity every second day, newest first.
  const list=Array.from({length:400},(_,i)=>({...rawGarmin,activityId:9_100_000+i,startTimeLocal:`${addDays(today,-2*i)} 07:00:00`}));
  const asked:number[]=[];
  let fail=true;
  const page=async(n:number)=>{asked.push(n);if(n===1&&fail)throw new Error('429');return list.slice(n*100,(n+1)*100);};
  await assert.rejects(importHistory(a.id,'garmin','c1',page,{today,pauseMs:0}));
  fail=false;
  await importHistory(a.id,'garmin','c1',page,{today,pauseMs:0});
  assert.deepEqual(asked,[0,1,0,1]);
  const dates=listActivities(a.id).map(x=>x.date).sort();
  assert.equal(dates[0],addDays(today,-364));
  assert.equal(dates.length,183);
  assert.equal(await importHistory(a.id,'garmin','c1',page,{today,pauseMs:0}),0);
  assert.equal(asked.length,4,'done: no more requests');
  await importHistory(a.id,'garmin','c2',page,{today,pauseMs:0});
  assert.equal(asked.length,6,'a new connection starts over');
});
