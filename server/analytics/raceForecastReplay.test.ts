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
