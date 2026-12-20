import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error Offline helper is a JavaScript CLI and not part of the production API.
import { replayRaces } from '../../scripts/race-forecast-replay.mjs';

test('strict replay abstains without known inputs and never sees the result of its target race', () => {
  const prior={key:'prior',distanceM:10000,startAt:'2026-09-01T10:00:00Z',knownAt:'2026-09-02T00:00:00Z',finishS:2500,provenance:'synthetic-fixture'};
  const target={...prior,key:'target',startAt:'2026-10-01T10:00:00Z',knownAt:'2026-10-02T00:00:00Z',finishS:2300};
  const runs=[{key:'late',date:'2026-09-04',distanceM:45000,seconds:9000,endAt:'2026-09-04T10:00:00Z',knownAt:'2026-10-05T00:00:00Z',provenance:'synthetic-fixture'}];
  const result=replayRaces({races:[prior,target],runs},[7]);
  const model=result.cases.filter((x:{model:string})=>x.model==='ensemble');
  assert.equal(model[0].seconds,null);
  assert.equal(model[1].seconds,2500);
  assert.equal(model[1].observedRuns,0);
  assert.equal(model[1].errorS,200);
  assert.equal(result.metrics.find((m:{model:string})=>m.model==='archive').maeS,null);
});

test('walk-forward uses the finish version actually known, scoring only against latest verified truth', () => {
  const prior={key:'prior',distanceM:10000,startAt:'2026-09-01T10:00:00Z',knownAt:'2026-09-02T00:00:00Z',finishS:2500,provenance:'synthetic-fixture'};
  const target={...prior,key:'target',startAt:'2026-10-01T10:00:00Z',knownAt:'2026-10-02T00:00:00Z',targetKnownAt:'2026-08-01T00:00:00Z',finishS:2300};
  const finishRevisions=[
    {key:'prior',knownAt:'2026-09-20T00:00:00Z',finishS:2430},
    {key:'prior',knownAt:'2026-09-27T00:00:00Z',finishS:2200},
    {key:'target',knownAt:'2026-10-04T00:00:00Z',finishS:2340},
  ];
  const result=replayRaces({races:[prior,target],finishRevisions},[7,14]);
  const cutoff=(horizon:number)=>result.cases.find((c:{key:string;model:string;horizon:number})=>c.key==='target'&&c.model==='ensemble'&&c.horizon===horizon);
  assert.equal(cutoff(14).seconds,2500);
  assert.equal(cutoff(7).seconds,2430);
  assert.equal(cutoff(7).actualS,2340);
  assert.equal(cutoff(7).availableRaces,1);
  assert.equal(result.byDistance.find((m:{distanceM:number;horizon:number;model:string})=>m.distanceM===10000&&m.horizon===7&&m.model==='ensemble').medianAbsoluteErrorS,90);
  assert.equal(result.paired.find((m:{baseline:string;horizon:number})=>m.baseline==='riegel'&&m.horizon===7).ensemble.scored,1);
});

test('rejects ambiguous revisions and does not pair scenarios with unknown goal dates',()=>{
  const prior={key:'prior',distanceM:10000,startAt:'2026-09-01T10:00:00Z',knownAt:'2026-09-02T00:00:00Z',finishS:2500,provenance:'synthetic-fixture'};
  const target={...prior,key:'target',startAt:'2026-10-01T10:00:00Z',knownAt:'2026-10-02T00:00:00Z'};
  const revision={key:'prior',knownAt:'2026-09-03T00:00:00Z',finishS:2400};
  assert.throws(()=>replayRaces({races:[prior,target],finishRevisions:[revision,revision]}),/Ambiguous/);
  assert.throws(()=>replayRaces({races:[prior,target],finishRevisions:[{...revision,key:'unknown'}]}),/requires a verified/);
  assert.throws(()=>replayRaces({races:[prior,target],finishRevisions:[{...revision,distanceM:5000}]}),/Unexpected/);
  assert.deepEqual(replayRaces({races:[prior,target]}).paired,[]);
});
