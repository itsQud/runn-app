import test from 'node:test';
import assert from 'node:assert/strict';
import { observedLoadBaseline } from './loadBaseline.ts';
import { addDays } from '../analytics/dates.ts';

const date='2026-12-20';
const run=(ago:number,minutes:number,rpe?:number, distanceM?:number)=>{
  const day=addDays(date,-ago);
  return {date:day,knownAt:day+'T10:00:00Z',seconds:minutes*60,rpe,distanceM};
};
const history = [30,40,50,60].flatMap((minutes,i)=>[
  run(i*7+8,minutes,4,5000),
  run(i*7+9,minutes,4,5000),
]);

test('load compares distinct previous weeks with equivalent recorded frequency',()=>{
  const actual=observedLoadBaseline(date,[...history,run(1,60,5,7000),run(2,60,5,7000)]);
  assert.equal(actual.trend[0].minutes,120);
  assert.equal(actual.trend[0].effortPoints,600);
  assert.equal(actual.trend[0].metres,14000);
  assert.equal(actual.trend[0].from,'2026-12-13');
  assert.equal(actual.trend[0].through,'2026-12-19');
  assert.deepEqual(actual.reference.minutes,{weeks:4,samples:['2026-12-12','2026-12-05','2026-11-28','2026-11-21'],typical:90,betweenQuartiles:[75,105],difference:30});
  assert.equal(actual.reference.metres?.difference,4000);
  assert.equal(actual.reference.effortPoints?.difference,240);
});

test('missing effort or distance is not zero and cannot drive a complete comparison',()=>{
  const x=observedLoadBaseline(date,[...history,run(1,60,5,7000),run(2,60,undefined,undefined)]);
  assert.equal(x.trend[0].effortPoints,300);
  assert.equal(x.trend[0].effortSamples,1);
  assert.equal(x.trend[0].distanceSamples,1);
  assert.equal(x.reference.effortPoints,null);
  assert.equal(x.reference.metres,null);
  assert.equal(x.reference.minutes?.difference,30);
  assert.equal(x.trend.at(-1)?.minutes,null);
});

test('no estimates from sparse, overlapping, unmatched, future or out-of-range data',()=>{
  const no=observedLoadBaseline(date,[run(0,100,10),run(-1,30,3),run(92,30,3)]);
  assert.equal(no.trend.length,13);
  assert.ok(no.trend.every(w=>w.minutes===null&&w.effortPoints===null&&w.loggedRuns===0));
  const sparse=observedLoadBaseline(date,[...history,run(1,60,5,7000)]);
  assert.equal(sparse.reference.minutes,null);
  const twoOnOne=observedLoadBaseline(date,[...history,run(1,60,5,7000),run(1,60,5,7000)]);
  assert.equal(twoOnOne.trend[0].loggedDays,1);
  assert.equal(twoOnOne.reference.minutes,null);
  const thin=observedLoadBaseline(date,[...history.slice(2),run(1,60,5,7000),run(2,60,5,7000)]);
  assert.equal(thin.reference.minutes,null);
});
