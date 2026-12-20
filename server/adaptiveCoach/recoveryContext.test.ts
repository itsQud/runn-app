import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../analytics/dates.ts';
import { recoveryContext } from './recoveryContext.ts';
import { generateAdaptive, type Input, type Profile, type Timed, type Wellness } from './engine.ts';

const today='2026-12-20';
const reading=(days:number, overrides:Partial<Wellness>={})=>{
  const date=addDays(today,-days),at=date+'T07:00:00Z';
  return {date,knownAt:at,happenedAt:at,source:'same-protocol',hrvMs:64,restingHr:50,sleepS:27000,...overrides};
};
const baseline=Array.from({length:15},(_,i)=>reading(i+3));
test('readings distinguish a personal deviation from absent evidence and never count missing days',()=>{
  const x=recoveryContext([...baseline,reading(2,{hrvMs:35}),reading(1,{hrvMs:38})],today);
  assert.equal(x.available,3);
  assert.equal(x.bad,1);
  assert.equal(x.latestDate,addDays(today,-1));
  assert.deepEqual(x.readings.find(r=>r.signal==='hrv'),{signal:'hrv',status:'deviation',baselineSamples:16,current:38,baseline:64,recentEvaluatedDays:3,recentDeviationDays:2});
  assert.equal(x.readings.find(r=>r.signal==='sleep')?.baseline,450);
  assert.equal(recoveryContext(baseline,today).available,0);
  assert.equal(recoveryContext([...baseline,reading(1,{source:'different'})],today).bad,0);
  assert.equal(recoveryContext([...baseline,reading(1,{source:'different'})],today).readings[0].status,'insufficient');
  assert.ok(!JSON.stringify(x).includes('same-protocol'), 'no personal protocol label in view payload');
});

const now=today+'T12:00:00Z';
const profile:Timed<Profile>={age:35,experienceMonths:24,method:'pyramidal',pastInjury:false,minutesByDay:[60,60,60,60,60,60,60],
  happenedAt:addDays(today,-100)+'T12:00:00Z',knownAt:addDays(today,-100)+'T12:00:00Z'};
const runs=[1,4,8,11,15,18,22,25].map(d=>{
  const date=addDays(today,-d);
  return {id:String(d),date,seconds:3600,distanceM:10000,happenedAt:date+'T08:00:00Z',knownAt:date+'T08:00:00Z'};
});
const fixture:Input={date:today,asOf:now,profile,runs,checkIns:[{fatigue:1,pain:'none',happenedAt:now,knownAt:now}],wellness:baseline};
test('coach explains guarded single-signal decision separately from the multi-signal reduction',()=>{
  const single=generateAdaptive({...fixture,wellness:[...baseline,reading(1,{hrvMs:40})]});
  assert.equal(single.status,'conservative');
  assert.ok(single.reasons.includes('single-recovery-signal'));
  assert.ok(single.sessions.every(s=>s.qualityMinutes===0));
  const two=generateAdaptive({...fixture,wellness:[...baseline,reading(1,{hrvMs:40,sleepS:18000})]});
  assert.equal(two.status,'reduced');
  assert.ok(two.reasons.includes('recovery-signals'));
  assert.equal(two.recoveryEvidence.bad,2);
});
test('late knowledge cannot enter review; explicit risk holds dominate ordinary readings',()=>{
  const late={...reading(1,{hrvMs:40,restingHr:90}),knownAt:addDays(today,1)+'T09:00:00Z'};
  const x=generateAdaptive({...fixture,wellness:[...baseline,late,reading(0)]});
  assert.equal(x.recoveryEvidence.bad,0);
  const hold=generateAdaptive({...fixture,wellness:[...baseline,reading(0)],
    checkIns:[{fatigue:1,pain:'gait',happenedAt:now,knownAt:now}]});
  assert.equal(hold.status,'hold');
  assert.ok(hold.reasons.includes('pain-hold'));
  assert.ok(hold.sessions.every(s=>s.minutes===0));
});
