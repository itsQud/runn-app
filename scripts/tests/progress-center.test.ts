import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centerWeek, coachDistance, coachHeartRate } from '../../src/lib/progressCenter.ts';
import { parseHash } from '../../src/router.ts';
import type { CoachData } from '../../src/components/runner/AdaptiveCoach.tsx';
const plan:NonNullable<CoachData['plan']>={date:'2026-12-21',version:'test',status:'normal',phase:'foundation',reasons:[],sessions:[
  {date:'2026-12-21',kind:'easy',minutes:60,qualityMinutes:0,targetDistanceM:10000,hrCeiling:145},
  {date:'2026-12-22',kind:'rest',minutes:0,qualityMinutes:0},
]};
test('seven dates preserve missing days as unknown, not invented rest',()=>{
 const days=centerWeek(plan.date,plan);
 assert.equal(days.length,7);assert.equal(days[6].date,'2026-12-27');
 assert.equal(days[0].distanceM,10000);assert.equal(days[1].kind,'rest');
 assert.equal(days[2].kind,'');assert.equal(days[2].distanceM,undefined);
});
test('hold does not leak stale sessions into actionable cards',()=>{
 const days=centerWeek(plan.date,{...plan,status:'hold'});
 assert.ok(days.every(d=>!d.running&&d.session===undefined&&d.distanceM===undefined));
});
test('display uses prescribed distance before habitual or declared amounts',()=>{
 assert.equal(coachDistance({...plan.sessions[0],habitual:{kind:'easy',minutes:50,samples:4,weeks:3,approxDistanceM:8000},declaredDistanceM:6000}),10000);
 assert.equal(coachDistance({...plan.sessions[0],targetDistanceM:undefined}),undefined);
 assert.equal(coachHeartRate(plan.sessions[0],true),'iki 145 bpm');
 assert.equal(coachHeartRate({...plan.sessions[0],hrCeiling:undefined},true),undefined);
});
test('saved plan and proposal remain distinct',()=>{
 const days=centerWeek(plan.date,undefined,[{date:plan.date,workout:{id:'saved',date:plan.date,kind:'easy',title:'Easy run',distanceM:7000},availability:null,activities:[],status:null,detail:null}]);
 assert.equal(days[0].distanceM,7000);assert.equal(days[0].session,undefined);
 assert.equal(days[0].hr,undefined);
});
test('new routes resolve without affecting trainer or record routes',()=>{
 for(const name of ['goal','recovery','forecast','races'])assert.deepEqual(parseHash('#/'+name),{name});
 assert.deepEqual(parseHash('#/record'),{name:'record'});
 assert.deepEqual(parseHash('#/runners/example/progress'),{name:'runner',id:'example',tab:'progress'});
});
