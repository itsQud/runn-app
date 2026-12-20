import test from 'node:test';
import assert from 'node:assert/strict';
import { weeklyTrainingMix, type VerifiedZoneInput } from './weeklyTrainingMix.ts';
import { exactShares } from '../../src/lib/weeklyMixShares.ts';
import type { Plan, Planned, Run, Timed } from './engine.ts';

const now='2026-12-17T14:00:00Z';
const preview:Plan={version:'test',date:'2026-12-17',asOf:now,status:'normal',phase:'build',focus:'balanced',
  recoveryEvidence:[] as unknown as Plan['recoveryEvidence'],reasons:[],limitedByHistory:false,
  stats:{runs:2,weeksWithRuns:1,priorWeeklyMinutes:60,longestPriorMinutes:45,wellnessDays:0,longestPriorMeters:8000},
  sessions:[{date:'2026-12-17',kind:'easy',minutes:37,qualityMinutes:0},{date:'2026-12-19',kind:'long',minutes:59,qualityMinutes:0}]
};
const run=(id:string,date:string,seconds:number,kind?:Run['kind']):Timed<Run>=>({id,date,seconds,kind,
  happenedAt:date+'T12:15:00Z',knownAt:date+'T12:30:00Z'});
const saved=(id:string,date:string,seconds:number,kind:Planned['kind'],day:string):Timed<Planned>=>({id,date,seconds,kind,
  happenedAt:day+'T11:00:00Z',knownAt:day+'T11:00:00Z'});
const stream=(runId:string,seconds:number,bpm=120):VerifiedZoneInput['recordings'][number]=>({runId,
  samples:Array.from({length:seconds/5+1},(_,i)=>({elapsedSeconds:i*5,bpm,moving:true,reliable:true}))});
const sensors=(recordings:VerifiedZoneInput['recordings']):VerifiedZoneInput=>({recordings,personalThresholdsBpm:[100,125,150,180]});

test('completed, saved plan and remaining preview never share a denominator',()=>{
  const a=run('r1','2026-12-16',2520,'easy'),b=run('r2','2026-12-17',1800,'long');
  const w=weeklyTrainingMix(preview,[a,a,b],[saved('s1',a.date,2700,'long','2026-12-15')]).current;
  assert.equal(w.actual.totalSeconds,4320);
  assert.deepEqual(w.actual.byPurpose,{easy:0,quality:0,long:4320,other:0});
  assert.equal(w.planned.totalSeconds,2700);
  assert.equal(w.remaining.totalSeconds,3540);
  assert.equal(w.zones,null);
});
test('retrospective and ambiguous plans cannot relabel a completed session',()=>{
  const a=run('a','2026-12-15',1800,'easy'),b=run('b','2026-12-16',1500);
  const c=run('c','2026-12-16',1200,'tempo');
  const w=weeklyTrainingMix(preview,[a,b,c],[saved('p1',a.date,1700,'long',a.date),saved('p2',b.date,1700,'long','2026-12-15')]).current;
  assert.deepEqual(w.actual.byPurpose,{easy:1800,quality:1200,long:0,other:1500});
});
test('last week totals use only that local Monday to Sunday window',()=>{
  const a=run('a','2026-12-07',1800,'recovery'),b=run('b','2026-12-13',2100,'long');
  const c=run('c','2026-12-14',1200,'tempo');
  const w=weeklyTrainingMix(preview,[a,b,c]).previous;
  assert.equal(w.start,'2026-12-07');
  assert.equal(w.end,'2026-12-13');
  assert.equal(w.actual.totalSeconds,3900);
  assert.equal(w.remaining.totalSeconds,0);
});
test('zones use reliable moving sample intervals with adequate coverage, not average HR or planned pace',()=>{
  const a={...run('a','2026-12-15',1800,'easy'),avgHr:200},b=run('b','2026-12-16',600,'long');
  assert.equal(weeklyTrainingMix(preview,[a,b],[],sensors([stream('a',1800)])).current.zones,null);
  const covered=weeklyTrainingMix(preview,[a,b],[],sensors([stream('a',1800),stream('b',550,155),stream('unknown',1200,200)])).current.zones;
  assert.deepEqual(covered?.secondsByZone,[0,1800,0,550,0]);
  assert.equal(covered?.coverage,2350/2400);
  assert.equal(weeklyTrainingMix(preview,[a],[],{recordings:[stream('a',1800)],personalThresholdsBpm:[100,125,125,180]}).current.zones,null);
});
test('gaps, unreliable samples, pauses, duplicate streams and duration mismatch do not invent zone minutes',()=>{
  const a=run('a','2026-12-16',100);
  const r=stream('a',100);
  const partial={...r,samples:r.samples.map((s,i)=>i>4?{...s,reliable:i>14,moving:i<18}:s)};
  const gap={...r,samples:r.samples.filter((_,i)=>i<2||i>11)};
  for(const rec of [[r,r],[stream('a',200)],[partial],[gap]])assert.equal(weeklyTrainingMix(preview,[a],[],sensors(rec)).current.zones,null);
});
test('percentage labels use common denominator and add up to exactly 100.0',()=>{
  assert.deepEqual(exactShares([1,1,1]),[33.4,33.3,33.3]);
  assert.deepEqual(exactShares([0,5,0,3]),[0,62.5,0,37.5]);
  assert.deepEqual(exactShares([0,0]),[0,0]);
  assert.deepEqual(exactShares([Number.NaN,10]),[0,0]);
  for(let i=1;i<200;i++){
    const share=exactShares([i,Math.PI*i/2,1.9,3*i+1,9.12]);
    assert.equal(Math.round(share.reduce((a,b)=>a+b,0)*10),1000);
  }
});

