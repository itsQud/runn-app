import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../analytics/dates.ts';
import { assessSteadyRun } from './steadyRun.ts';
import { comparableAerobicTrend } from './aerobicTrend.ts';
import { athleteEvidence } from './athleteEvidence.ts';

const today='2026-12-20';
function sample(ago:number,hr:number,late:number,{group=1,pace=305,km=7,kind='easy'}: {group?:number;pace?:number;km?:number;kind?:'easy'|'long'}={}) {
  const date=addDays(today,-ago), knownAt=date+'T15:00:00Z';
  const steadyMeasurement={comparisonGroup:group,originalMeasurement:true,steady:true,flat:true,continuous:true,comparableConditions:true,
    splits:Array.from({length:km},(_,i)=>({km:i+1,elapsedS:pace,avgHr:i>=Math.ceil(km/2)?late:hr}))};
  const run={id:String(ago),date,knownAt,happenedAt:knownAt,seconds:km*pace,distanceM:km*1000,kind,steadyMeasurement};
  return {run,result:assessSteadyRun(steadyMeasurement)};
}
const recent=[sample(4,140,146),sample(10,140,146),sample(18,140,146)];
const old=[sample(31,145,152),sample(44,145,152),sample(56,145,152)];

test('compares distinct days and reports signed equal-context HR and drift differences',()=>{
  const x=comparableAerobicTrend(today,[...recent,...old]);
  assert.equal(x.matched,3);
  assert.equal(x.comparison?.heartRateDeltaBpm,-5.5);
  assert.equal(x.comparison?.driftDeltaPercentagePoints,-.5);
  assert.equal(x.comparison?.samplePaceSPerKm,305);
  assert.equal(x.comparison?.matchedDistanceM,6000);
});

test('refuses different conditions, pace, type or analyzed distance and cannot reuse a baseline',()=>{
  for(const options of [{group:2},{pace:320},{kind:'long' as const},{km:9},{group:0}]){
    const x=comparableAerobicTrend(today,[...recent,...old.slice(0,2),sample(56,145,152,options)]);
    assert.equal(x.matched,2);
    assert.equal(x.comparison,null);
  }
  assert.equal(comparableAerobicTrend(today,[...recent,old[0]]).matched,1);
});

test('unsupported split quality, ambiguous same-day evidence, or unseen logs never become comparisons',()=>{
  const failed=sample(56,60,220);
  assert.equal(failed.result.status,'unavailable');
  assert.equal(comparableAerobicTrend(today,[...recent,...old.slice(0,2),failed]).comparison,null);
  assert.equal(comparableAerobicTrend(today,[...recent,...old,sample(4,135,140,{group:2})]).comparison,null);
  const oldWithoutGroup={...old[2].run,steadyMeasurement:{...old[2].run.steadyMeasurement,comparisonGroup:undefined}};
  const base={asOf:today+'T20:00:00Z',date:today,wellness:[],checkIns:[],races:[]};
  const valid=athleteEvidence({...base,runs:[...recent,...old].map(x=>x.run)});
  assert.equal(valid.aerobicTrend.comparison?.heartRateDeltaBpm,-5.5);
  const withheld=athleteEvidence({...base,runs:[...recent,...old.slice(0,2)].map(x=>x.run)
    .concat({...old[2].run,knownAt:'2026-12-21T00:00:00Z'})});
  assert.equal(withheld.aerobicTrend.comparison,null);
  assert.equal(athleteEvidence({...base,runs:[...recent,...old.slice(0,2)].map(x=>x.run).concat(oldWithoutGroup)}).aerobicTrend.comparison,null);
});
