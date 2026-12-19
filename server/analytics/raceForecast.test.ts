import test from 'node:test';
import assert from 'node:assert/strict';
import { forecastRaceResults, RACE_DISTANCES } from './raceForecast.ts';
const asOf='2026-12-19T12:00:00Z';
const verified={date:'2026-12-01',distanceM:10000,seconds:2520};
test('empty, invalid, future or later-known history is never a result',()=>{
  const result=forecastRaceResults({asOf,races:[{...verified,date:'2027-01-01'},{...verified,knownAt:'2026-12-19T14:00:00Z'},
    {...verified,seconds:5},{...verified,date:'2026-11-31'},{...verified,date:'2025-01-01'}]});
  assert.deepEqual(result.distances.map(x=>x.distanceM),[...RACE_DISTANCES]);
  assert(result.distances.every(x=>x.today===null&&x.future===null));
});
test('recent direct benchmark and correlated transfer methods are distinct',()=>{
  const result=forecastRaceResults({asOf,races:[verified],goalDate:'2027-04-04'});
  assert.equal(result.distances[1].today?.seconds,2520);
  assert.deepEqual(result.distances[1].methods.map(m=>m.method),['direct']);
  assert.deepEqual(result.distances[0].methods.map(m=>m.method),['riegel','vdot']);
  assert(result.distances[3].factors.includes('marathon-specific-load-unconfirmed'));
  assert(result.distances.every(x=>x.today?.seconds===x.future?.seconds&&x.today?.rangeType==='heuristic'));
  assert.deepEqual(forecastRaceResults({asOf,races:[verified,verified],goalDate:'2027-04-04'}),result);
});
test('ordinary runs cannot masquerade as equivalent races or establish a marathon result',()=>{
  const runs=Array.from({length:6},(_,i)=>({date:'2026-12-0'+(i+1),distanceM:10000,seconds:3700}));
  const r=forecastRaceResults({asOf,runs});
  assert.deepEqual(r.distances[1].methods.map(m=>m.method),['training-proxy']);
  assert.equal(r.distances[1].today?.confidence,'low');
  assert.equal(r.distances[3].today,null);
  assert.equal(forecastRaceResults({asOf,runs:Array(6).fill(runs[0])}).distances[1].today,null);
});
test('recovery is a temporary dimension not achieved future improvement',()=>{
  const near=forecastRaceResults({asOf,races:[verified],recovery:'strained',goalDate:'2026-12-21'}).distances[1];
  const later=forecastRaceResults({asOf,races:[verified],recovery:'strained',goalDate:'2027-03-19'}).distances[1];
  assert(near.today!.seconds>2520);
  assert.equal(near.future?.seconds,near.today?.seconds);
  assert.equal(later.future?.seconds,2520);
  assert(later.factors.includes('future-assumes-recovery'));
});
test('outlier is excluded by consistent independent anchors, stale is transparent',()=>{
  const anchors=[verified,{...verified,date:'2026-11-25',distanceM:5000,seconds:1210},
    {...verified,date:'2026-11-26',distanceM:21097.5,seconds:5400}];
  const outlier={...verified,date:'2026-12-16',seconds:1700};
  assert.deepEqual(forecastRaceResults({asOf,races:[outlier,...anchors]}),forecastRaceResults({asOf,races:anchors}));
  assert(forecastRaceResults({asOf,races:[{...verified,date:'2026-07-01'}]}).distances[1].factors.includes('stale-race'));
});
test('distance anchors receive normalized votes without counting a transfer twice',()=>{
  const r=forecastRaceResults({asOf,races:[verified,{...verified,date:'2026-12-10',distanceM:5000,seconds:1210},
    {...verified,date:'2026-11-25',distanceM:21097.5,seconds:5400}]}).distances[1];
  assert(r.factors.includes('multiple-race-anchors'));
  assert((r.methods.find(x=>x.method==='direct')?.weight??0)>=.8);
  assert(Math.abs(r.methods.reduce((n,m)=>n+m.weight,0)-1)<1e-12);
});
test('non-comparable paces count in history but are not proxy inputs',()=>{
  const runs=Array.from({length:6},(_,i)=>({date:'2026-12-0'+(i+1),distanceM:10000,seconds:3700,paceComparable:false}));
  const r=forecastRaceResults({asOf,runs});
  assert.equal(r.distances[1].today,null);
  assert.deepEqual(r.trainingWindows.map(x=>[x.weeks,x.observedRunDays,x.distanceM]),[[4,6,60000],[8,6,60000],[12,6,60000],[24,6,60000]]);
  assert.equal(forecastRaceResults({asOf}).trainingWindows[0].distanceM,null);
});
