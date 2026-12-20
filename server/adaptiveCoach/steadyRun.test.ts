import test from 'node:test';
import assert from 'node:assert/strict';
import {assessSteadyRun,type SteadyRunInput,type SteadySplit} from './steadyRun.ts';
const input:SteadyRunInput={originalMeasurement:true,steady:true,flat:true,continuous:true,comparableConditions:true,
  splits:Array.from({length:7},(_,i)=>({km:i+1,elapsedS:300,avgHr:i<4?140:154}))};
const change=(i:number,x:Partial<SteadySplit>)=>input.splits.map((s,j)=>i===j?{...s,...x}:s);
test('equal distances, exclude warmup, positive decay when HR rises at unchanged pace',()=>{
  const x=assessSteadyRun(input);assert.equal(x.includedKm,6);assert.equal(x.droppedWarmupKm,1);
  assert.equal(x.cadenceLock,'unknown');assert.ok(Math.abs(x.driftPct!-(1-140/154)*100)<1e-8);
  const y=assessSteadyRun({...input,splits:input.splits.map((s,i)=>({...s,avgHr:i<4?154:140}))});
  assert.ok(y.driftPct!<0);
});
test('withholds result for nonsteady pace, insufficient HR quality, missing conditions or broken distance',()=>{
  for(const [x,flag] of [
    [{...input,splits:change(3,{km:8})},'split-sequence-invalid'],
    [{...input,splits:change(3,{elapsedS:490})},'pace-not-steady'],
    [{...input,splits:change(3,{avgHr:200})},'abrupt-hr-change'],
    [{...input,splits:change(3,{hrCoverage:.6})},'hr-coverage-too-low'],
    [{...input,continuous:false},'conditions-unconfirmed'],
    [{...input,splits:input.splits.slice(0,6)},'not-enough-steady-distance'],
  ] as const){
    const y=assessSteadyRun(x);assert.equal(y.driftPct,null);assert.ok(y.flags.includes(flag));
  }
});
test('coinciding bpm and cadence averages do not establish cadence lock without synchronized overlap',()=>{
  const means=input.splits.map(s=>({...s,simultaneousCadenceSpm:s.avgHr}));
  assert.equal(assessSteadyRun({...input,splits:means}).cadenceLock,'unknown');
  const paired=means.map(s=>({...s,cadencePairedCoverage:.95,cadenceOverlap:.92}));
  const y=assessSteadyRun({...input,splits:paired});
  assert.equal(y.cadenceLock,'possible');assert.equal(y.driftPct,null);
});
