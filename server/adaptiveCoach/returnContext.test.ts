import test from 'node:test';
import assert from 'node:assert/strict';
import {returnContext} from './returnContext.ts';
import {addDays} from '../analytics/dates.ts';
import type {CheckIn,Run,Timed} from './engine.ts';

const date='2026-12-20',stamp=(d:string,h='10')=>d+'T'+h+':00:00Z',asOf=stamp(date,'12');
const d=(n:number)=>addDays(date,-n);
const check=(n:number,fatigue:number,breakDays?:number,h?:string):Timed<CheckIn>=>
  ({happenedAt:stamp(d(n),h),knownAt:stamp(d(n),h),fatigue,pain:'none',breakDays});
const run=(n:number,kind:Run['kind']='easy',patch:Partial<Timed<Run>>={}):Timed<Run>=>
  ({id:String(n),date:d(n),happenedAt:stamp(d(n)),knownAt:stamp(d(n)),seconds:3600,kind,...patch});
const calc=(runs:Timed<Run>[]=[],checkIns:Timed<CheckIn>[]=[])=>returnContext({date,asOf,runs,checkIns});

test('fatigue median is based on distinct known days, with current check-in replacing earlier same day',()=>{
  const checks=[check(0,5),check(0,2,undefined,'11'),check(2,4),check(5,3),check(7,5),check(-1,5),check(0,5,undefined,'13')];
  assert.deepEqual(calc([],checks).fatigue,{median:3,samples:3,high:1});
  assert.equal(calc([],checks.slice(0,3)).fatigue.median,null);
});
test('no logs are not zero load; earlier references still require comparable weeks',()=>{
  assert.deepEqual(calc().load,{recent:null,typical:null,referenceWeeks:0});
  const samples=Array.from({length:5},(_,i)=>[run(i*7+1),run(i*7+3)]).flat();
  assert.deepEqual(calc(samples).load,{recent:120,typical:120,referenceWeeks:4});
  assert.equal(calc([run(10)]).confirmed,null);
});
test('only explicit break and closed qualifying days inform the bounded guard',()=>{
  assert.equal(calc([], [check(0,1,6)]).confirmed,null);
  assert.equal(calc([], [check(14,1,10)]).confirmed,null);
  assert.equal(calc([], [check(13,1,10)]).confirmed?.active,true);
  assert.equal(calc([run(3),run(2)],[check(6,1,10)]).confirmed?.active,true,'first week cannot be accelerated');
  assert.equal(calc([run(3),run(2)],[check(7,1,10)]).confirmed?.active,false,'two eligible closed days after the first week');
  const unclear=[run(0),run(1,'long'),run(2,'easy',{hard:true}),run(3,'easy',{sources:['garmin']}),run(4,'easy',{knownAt:stamp(d(-1))})];
  assert.deepEqual(calc(unclear,[check(8,1,12)]).confirmed,{date:d(8),days:12,active:true,observedEasyDays:0});
});
