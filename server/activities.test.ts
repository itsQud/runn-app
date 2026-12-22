import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccount } from './accounts.ts';
import { get, getIntegration, run, saveIntegration } from './db.ts';
import { getActivityDetails } from './activityDetails.ts';
import { activitySourceLimit, fromGarmin, importHistory, isRunType, listActivities, mergeRows, parseActivityImport, saveActivities, syncActivities, type GarminRaw } from './activities.ts';
import { addDays } from './analytics/dates.ts';

const rawGarmin:GarminRaw = {activityId:8000001,activityName:'Synthetic local run',
  activityType:{typeKey:'trail_running'},startTimeLocal:'2026-03-29 03:15:00',
  distance:10000,movingDuration:0,duration:3900,averageHR:150};
// A copy imported from Strava before it was removed: such rows stay and still merge.
const stravaRow:ReturnType<typeof fromGarmin> = {id:'strava-8000011',source:'strava',name:'Synthetic second copy',type:'Trail Run',
  start_local:'2026-03-29T03:16:00',date:'2026-03-29',distance_m:10030,duration_s:3850,avg_hr:null,max_hr:172,elevation_m:300,calories:null};
const runner=(name:string)=>createAccount({name,email:name+'@example.invalid',role:'runner'});
const last=(id:string)=>get<{last_sync_at:string|null}>('SELECT last_sync_at FROM users WHERE id=?',id)?.last_sync_at;

test('strict import isolates malformed rows without aborting good activity and uses observed duration fallback',()=>{
  const parsed=parseActivityImport([
    null,{...rawGarmin,activityId:undefined},{...rawGarmin,activityId:0},{...rawGarmin,startTimeLocal:'2026-02-31 16:00:00'},
    {...rawGarmin,startTimeLocal:undefined},rawGarmin,rawGarmin,
  ]);
  assert.equal(parsed.received,7);
  assert.equal(parsed.discarded,6);
  assert.equal(parsed.rows[0].start_local,'2026-03-29T03:15:00');
  assert.equal(parsed.rows[0].duration_s,3900);
  assert.equal(isRunType(parsed.rows[0].type),true);
  assert.equal(isRunType('Track Cycling'),false);
  assert.deepEqual(parseActivityImport([]),{rows:[],received:0,discarded:0});
  assert.throws(()=>parseActivityImport({message:'unexpected payload'}),/Invalid Garmin/);
  assert.throws(()=>parseActivityImport(null),/Invalid Garmin/);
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

test('empty import does not falsely mark sync and an old Strava activity does not suppress Garmin first import',()=>{
  const a=runner('synthetic-activity-owner-c');
  assert.deepEqual(saveActivities(a.id,[]),{stored:0,discarded:0,conflicts:0});
  assert.equal(last(a.id),null);
  const malformed=fromGarmin({...rawGarmin,activityId:8000007,startTimeLocal:'bad'});
  assert.equal(saveActivities(a.id,[malformed]).discarded,1);
  assert.equal(last(a.id),null);
  saveActivities(a.id,[{...stravaRow,id:'strava-8000008'}]);
  assert(last(a.id));
  assert.equal(activitySourceLimit(a.id,'garmin'),100);
  assert.equal(activitySourceLimit(a.id,'garmin',7),7);
  assert.equal(activitySourceLimit(a.id,'garmin',250),100);
  // A prior calendar/sync timestamp isn't evidence of a Garmin activity.
  run('UPDATE users SET last_sync_at=? WHERE id=?','2026-12-01T04:30:00Z',a.id);
  assert.equal(activitySourceLimit(a.id,'garmin'),100);
});

test('provider duplicate merges one run with Garmin metrics, but not different sport or ambiguous candidates',()=>{
  const g=fromGarmin(rawGarmin),s=stravaRow;
  const merged=mergeRows([s,g]);
  assert.equal(merged.length,1);
  assert.deepEqual(merged[0].sources,['garmin','strava']);
  assert.equal(merged[0].distanceM,g.distance_m);
  assert.equal(merged[0].maxHr,172);
  assert.equal(mergeRows([g,{...stravaRow,type:'Ride'}]).length,2);
  assert.equal(mergeRows([g,{...s,duration_s:1500}]).length,2);
  assert.equal(mergeRows([g,{...s,start_local:'bad'}]).length,2);
  assert.equal(mergeRows([g,s,{...s,id:'strava-8000012',start_local:'2026-03-29T03:16:25'}]).length,3);
  assert.equal(mergeRows([g,{...g,id:'garmin-8000002',start_local:'2026-03-29T03:15:40'},s]).length,3);
});

test('missing distance does not create an unsupported duplicate',()=>{
  const g=fromGarmin(rawGarmin),s=stravaRow;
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

test('a Strava connection saved before Strava was removed is never used, and its old activities stay',async()=>{
  const a=runner('synthetic-old-strava');
  saveIntegration(a.id,'strava',{accessToken:'t',refreshToken:'r',expiresAt:0,athlete:{id:1,name:'Synthetic'}});
  saveActivities(a.id,[{...stravaRow,id:'strava-8000031'}]);
  const realFetch=globalThis.fetch;
  const calls:string[]=[];
  globalThis.fetch=(async(url:unknown)=>{calls.push(String(url));throw new Error('no network');}) as typeof fetch;
  try{
    assert.deepEqual(await syncActivities(a.id),{imported:0,errors:[],activityImports:[]});
    assert.equal(await getActivityDetails(a.id,'strava-8000031',false),null);
  }finally{globalThis.fetch=realFetch;}
  assert.deepEqual(calls,[]);
  assert.deepEqual(listActivities(a.id).map((x)=>x.id),['strava-8000031']);
  assert.ok(getIntegration(a.id,'strava'),'the saved connection is left in place');
});
