import test from 'node:test';
import assert from 'node:assert/strict';
import { prescribeSession } from './sessionPrescription.ts';
import type { Profile,Run,Session,Timed } from './engine.ts';

const p:Profile={age:35,method:'pyramidal',pastInjury:false,minutesByDay:[60,60,60,60,60,60,60]};
const date='2026-10-12',asOf=date+'T09:00:00Z';
const s:Session={date,kind:'easy',minutes:60,qualityMinutes:0,steps:[
 {kind:'warmup',minutes:10},{kind:'work',minutes:42},{kind:'cooldown',minutes:8},
]};
function run(id:string,date:string,seconds:number,distanceM:number,other:Partial<Run>={}):Timed<Run>{
  return {id,date,seconds,distanceM,happenedAt:date+'T12:00:00Z',knownAt:date+'T18:00:00Z',...other};
}
const measured=[run('a','2026-10-07',3600,10000),run('b','2026-10-10',3600,9800)];
const base={date,asOf,status:'conservative' as const,runs:measured,profile:p};
test('measured sessions give conservative km with additive steps and an independently defined HR ceiling',()=>{
  const plan=prescribeSession(s,{...base,profile:{...p,easyHr:[120,147]}});
  assert.equal(plan.targetDistanceM,9800);
  assert.equal(plan.hrCeiling,147);
  assert.equal(plan.steps?.reduce((sum,v)=>sum+(v.distanceM??0),0),9800);
  assert.equal(prescribeSession(s,{...base,profile:{...p,maxHr:190,maxHrSource:'test'}}).hrCeiling,152);
  assert.equal(prescribeSession(s,{...base,profile:{...p,maxHr:190,maxHrSource:'device_estimate'}}).hrCeiling,undefined);
});
test('one activity, ambiguous pace, future data, quality and no consent do not invent targets',()=>{
  assert.equal(prescribeSession(s,{...base,runs:[measured[0]]}).targetDistanceM,undefined);
  assert.equal(prescribeSession(s,{...base,runs:[measured[0],{...measured[1],distanceM:6800}]}).targetDistanceM,undefined);
  assert.equal(prescribeSession(s,{...base,runs:[measured[0],{...measured[1],knownAt:'2026-10-13T10:00:00Z'}]}).targetDistanceM,undefined);
  assert.equal(prescribeSession({...s,kind:'long',qualityMinutes:20},base).targetDistanceM,undefined);
  const runs=measured.map((r,i)=>({...r,id:'runn-import:garmin-'+(i+1),sources:['garmin'],activityMaxHr:207}));
  assert.equal(prescribeSession(s,{...base,runs}).targetDistanceM,undefined);
  const allowed=prescribeSession(s,{...base,runs,profile:{...p,importedHistoryConsent:true}});
  assert.equal(allowed.targetDistanceM,9800);
  assert.equal(allowed.hrCeiling,undefined);
});
