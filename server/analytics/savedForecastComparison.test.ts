import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSavedForecasts, type SavedForecastDay } from './savedForecastComparison.ts';

const f={date:'2026-11-07',id:'official-finish',distanceM:42195,seconds:11505,knownAt:'2026-11-08T10:00:00Z'};
const o=(date:string,seconds:number,props:Partial<SavedForecastDay>={}):SavedForecastDay=>({
  date,createdAt:date+'T12:00:00Z',distanceM:42195,version:'race-forecast-1.1.0',seconds,...props
});
test('uses first eligible recorded same-distance time nearest predeclared cutoff and never best-fitting error',()=>{
  const prior=[o('2026-10-24',11505),o('2026-10-30',11800),o('2026-10-31',12000),
    o('2026-11-01',11505),o('2026-11-07',11505),o('2026-11-08',11505),
    o('2026-10-31',11505,{distanceM:21097.5}),o('2026-10-31',11505,{createdAt:'2026-11-08T12:00:00Z'})];
  const r=compareSavedForecasts('2026-11-09',[f],prior)[0];
  assert.deepEqual(r.snapshot,{date:'2026-10-31',daysBefore:7,version:'race-forecast-1.1.0',
    seconds:12000,errorSeconds:495,absErrorPct:4.3});
});
test('does not re-create unknown pre-race snapshots, include expired dates, or peek at late finish',()=>{
  assert.equal(compareSavedForecasts('2026-11-09',[f],[])[0].snapshot,null);
  assert.equal(compareSavedForecasts('2026-11-07',[f],[o('2026-10-31',12000)]).length,0);
  assert.equal(compareSavedForecasts('2027-03-04',[f],[o('2026-10-31',12000)]).length,0);
});
