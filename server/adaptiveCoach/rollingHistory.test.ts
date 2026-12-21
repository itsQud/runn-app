import test from 'node:test';
import assert from 'node:assert/strict';
import { coveredHistoryDays, isTestRunName, summarizeRollingHistory, type RollingRun } from './rollingHistory.ts';
import { run as execute } from '../db.ts';
import { addConsentedImportedRuns, normalizeCachedRuns } from './recordedRuns.ts';

const now='2026-12-21T16:00:00.000Z';
const asOf=now,date='2026-12-21';
function run(id:string,day:string,fields:Partial<RollingRun>={}):RollingRun {
  return {id,date:day,seconds:3600,distanceM:10_000,happenedAt:day+'T09:00:00.000Z',knownAt:day+'T12:00:00.000Z',...fields};
}
const cache=(id:number,startLocal='2026-12-20T08:00:00')=>({source:'garmin',id:'garmin-'+id,date:startLocal.slice(0,10),startLocal,name:'Easy run',
  type:'Running',seconds:3600,distanceM:10000,avgHr:145,maxHr:171});
const from='2026-12-14',through='2026-12-20';

test('common completed-day windows are exact; a sparse cache never proves a full week',()=>{
  const results=summarizeRollingHistory({asOf,date,runs:[run('a','2026-12-14'),run('b','2026-11-26'),run('today',date)]});
  assert.deepEqual(results.windows.map(w=>[w.days,w.from,w.through,w.observedRuns]),[
    [7,'2026-12-14',through,1],[14,'2026-12-07',through,1],[28,'2026-11-23',through,2],[42,'2026-11-09',through,2],
  ]);
  assert.equal(results.windows[0].observedDistanceM,10000);
  assert.equal(results.windows[0].distanceM,null);
  assert.equal(results.windows[0].complete,false);
  assert.deepEqual(results.latestActivity,{date,activityMaxHr:null});
});

test('coverage unions inclusive ranges and distinguishes explicitly covered zero from missing data',()=>{
  assert.equal(coveredHistoryDays(from,through,[{from:'2026-12-01',through:'2026-12-15'},{from:'2026-12-15',through:'2026-12-17'},{from:'2026-12-19',through:'2027-01-01'}]),6);
  assert.equal(coveredHistoryDays(from,through,[{from:'2026-02-31',through:'2026-12-20'}]),0);
  const a=summarizeRollingHistory({asOf,date,runs:[],coverage:[{from,through}]}).windows[0];
  assert.equal(a.complete,true);assert.equal(a.seconds,0);assert.equal(a.distanceM,0);
  const b=summarizeRollingHistory({asOf,date,runs:[run('a',from,{distanceM:undefined})],coverage:[{from,through}]}).windows[0];
  assert.equal(b.complete,true);assert.equal(b.seconds,3600);assert.equal(b.distanceM,null);
});

test('strict chronology, same-id revision, and placeholder names cannot leak',()=>{
  const rows=[run('same',from,{seconds:3200}),run('same',from,{seconds:4800,knownAt:'2026-12-15T12:00:00.000Z'}),
    run('same',from,{seconds:99999,knownAt:'2026-12-22T12:00:00.000Z'}),run('bad',from,{knownAt:from+'T00:00:00.000Z'}),
    run('test1',from,{name:'Bandomasis – RUNN'}),run('test2',from,{name:'testinė treniruotė'}),
    run('future','2026-12-22')];
  const a=summarizeRollingHistory({asOf,date,runs:rows}).windows[0];
  assert.equal(a.observedRuns,1);assert.equal(a.observedSeconds,4800);
  assert.equal(isTestRunName('Bėgimas iki protesto'),false);
});

test('latest maximum is recorded activity HR, no fallback to older or an average',()=>{
  const a=run('a','2026-12-19',{activityMaxHr:179,avgHr:145});
  const b=run('b','2026-12-20',{avgHr:150,activityMaxHr:undefined});
  assert.equal(summarizeRollingHistory({asOf,date,runs:[a,b]}).latestActivity?.activityMaxHr,null);
  const hr=run('c','2026-12-20',{activityMaxHr:171,avgHr:150,startedLocal:'2026-12-20T15:52:00'});
  const morning={...b,startedLocal:'2026-12-20T07:00:00'};
  assert.equal(summarizeRollingHistory({asOf,date,runs:[a,morning,hr]}).latestActivity?.activityMaxHr,171);
  assert.equal(summarizeRollingHistory({asOf,date,runs:[a,{...hr,activityMaxHr:120}]}).latestActivity?.activityMaxHr,null);
  assert.equal(summarizeRollingHistory({asOf,date,runs:[a,{...b,timing:'local-date-only'},hr]}).latestActivity?.activityMaxHr,null);
});

test('owner cache allows only eligible Garmin summaries, protects test rows and provenance',()=>{
  const rows=normalizeCachedRuns([],[
    cache(1),cache(2,'2026-12-20T08:00:10'),cache(3,'2026-12-20T16:00:00'),
    {...cache(4),source:'strava'},{...cache(5),name:'RUNN test'},
    {...cache(6),type:'Cycling'},{...cache(7),id:'demo-1'},{...cache(8),startLocal:'invalid'},
    {...cache(9),date:'2026-12-19'},{...cache(10,'2026-12-19T13:00:00'),maxHr:128},
  ],date,asOf);
  assert.deepEqual(rows.map(x=>[x.id,x.activityMaxHr]),[['runn-import:garmin-1',171],['runn-import:garmin-3',171],['runn-import:garmin-10',undefined]]);
  assert.ok(rows.every(r=>r.sources?.length===1&&r.sources[0]==='garmin'&&r.knownAt===asOf&&r.timing==='local-date-only'));
  const original=run('owner','2026-12-20',{avgHr:130});
  assert.equal(normalizeCachedRuns([original],[cache(1)],date,asOf).length,0);
  assert.equal(original.avgHr,130);
  assert.deepEqual(normalizeCachedRuns([original],[cache(1),cache(2,'2026-12-20T08:00:10'),cache(3,'2026-12-20T16:00:00')],date,asOf).map(x=>x.id),['runn-import:garmin-3']);
});
test('historical lookups cannot read mutable cache, no consent or invalid chronology cannot either',()=>{
  const manual=[run('owner','2026-12-20')];
  const profile={age:31,experienceMonths:18,method:'pyramidal' as const,pastInjury:false,minutesByDay:[30,0,45,0,0,0,80],
    importedHistoryConsent:true,happenedAt:'2026-12-20T12:00:00.000Z',knownAt:'2026-12-20T12:00:00.000Z'};
  const nowMs=Date.parse(now);
  assert.equal(addConsentedImportedRuns('owner',manual,profile,'2026-12-20T18:00:00.000Z',nowMs),manual);
  assert.equal(addConsentedImportedRuns('owner',manual,{...profile,importedHistoryConsent:false},now,nowMs),manual);
  assert.equal(addConsentedImportedRuns('owner',manual,{...profile,knownAt:'2026-12-22T00:00:00.000Z'},now,nowMs),manual);
});

test('live database query is owner-scoped and never fills Garmin fields from the Strava twin',()=>{
  const owners=['rolling-history-synthetic-a','rolling-history-synthetic-b'];
  for(const id of owners)execute('INSERT INTO users (id,email,name,role,password_hash,created_at) VALUES (?,?,?,?,?,?)',
    id,id+'@example.invalid','Synthetic runner','runner','synthetic',now);
  const add=(id:string,owner:string,provider:string,n:number|null)=>execute(
    'INSERT INTO activities (id,user_id,source,name,type,start_local,date,distance_m,duration_s,avg_hr,max_hr) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    id,owner,provider,'Synthetic easy run','Running','2026-12-20T08:00:00','2026-12-20',10000,3600,145,n);
  add('garmin-801',owners[0],'garmin',null);
  add('strava-802',owners[0],'strava',190);
  add('garmin-803',owners[1],'garmin',180);
  const profile={age:31,experienceMonths:18,method:'pyramidal' as const,pastInjury:false,minutesByDay:[30,0,45,0,0,0,80],
    importedHistoryConsent:true,happenedAt:'2026-12-20T12:00:00.000Z',knownAt:'2026-12-20T12:00:00.000Z'};
  const read=addConsentedImportedRuns(owners[0],[],profile,now,Date.parse(now));
  assert.equal(read.length,1);assert.equal(read[0].id,'runn-import:garmin-801');
  assert.equal(summarizeRollingHistory({asOf,date,runs:read}).latestActivity?.activityMaxHr,null);
});
