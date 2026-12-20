import test from 'node:test';
import assert from 'node:assert/strict';
import { createMacrocycle } from './macrocycle.ts';
import { racePreparationEvidence } from './racePreparation.ts';
import type { Run, Timed } from './engine.ts';

const date='2026-12-20', asOf=date+'T10:00:00Z';
const stamp=(d:string)=>d+'T10:00:00Z';
const r=(id:string,d:string,kind?:Run['kind'],patch:Partial<Timed<Run>>={}):Timed<Run>=>
  ({id,date:d,happenedAt:stamp(d),knownAt:stamp(d),seconds:3600,distanceM:12000,kind,...patch});
const outline=(distanceM:number,goalDate='2027-01-14')=>createMacrocycle({
  date,focus:'balanced',status:'normal',limitedByHistory:false,reasons:[],phase:'build',
},{date:goalDate,distanceM})!;
const evaluate=(d:number,runs:Timed<Run>[],finishList:Parameters<typeof racePreparationEvidence>[0]['finishes']=[],goalDate?:string)=>
  racePreparationEvidence({outline:outline(d,goalDate),date,asOf,runs,finishes:finishList});

test('same evidence yields distance-specific focus and no manufactured score',()=>{
  const runs=[r('long','2026-12-17','long',{distanceM:27000}),r('tempo','2026-12-14','tempo'),r('int','2026-12-11','intervals'),r('rec','2026-12-09','recovery')];
  for(const [distance, focus] of [[5000,'intervals'],[10000,'intervals'],[21097.5,'tempo'],[42195,'long']] as const){
    const val=evaluate(distance,runs);
    assert.equal(val.status,'observed'); assert.equal(val.focus,focus);
    assert.equal(val.focusSessions,1); assert.equal(val.daysToRace,25);
    assert.equal(val.longestMarkedLongM,27000); assert.equal('score' in val,false);
  }
  assert.equal(evaluate(7000,runs).status,'unsupported');
});
test('closed, pre-cutoff owner observations only; never guess from duration',()=>{
  const runs=[
    r('within','2026-12-19','long'),r('copy','2026-12-19','long'),
    r('first-day','2026-11-08',undefined),r('too-old','2026-11-07','long'),
    r('late-log','2026-12-18','long',{knownAt:stamp('2026-12-21')}),
    r('today',date,'long'),r('impossible','2026-11-31','long'),
    r('provider','2026-12-16','long',{sources:['garmin']}),
    r('mixed','2026-12-15','long',{sources:['owner-manual','strava']}),
    r('missing','2026-12-14','long',{seconds:undefined}),
  ];
  const val=evaluate(42195,runs);
  assert.deepEqual(val.window,{days:42,from:'2026-11-08',to:'2026-12-19'});
  assert.equal(val.runs,2); assert.equal(val.classified,1); assert.equal(val.focusSessions,1);
  assert.equal(val.latestFocusDate,'2026-12-19');
  assert.equal(evaluate(42195,[]).status,'no-runs');
  assert.equal(evaluate(42195,[r('untyped','2026-12-17')]).status,'unclassified');
  assert.equal(evaluate(42195,[r('easy','2026-12-17','easy')]).status,'not-observed');
});
test('confirmed comparable finish is historical context; later or other distances are excluded',()=>{
  const val=evaluate(42195,[],[
    {date:'2026-08-03',distanceM:42195,seconds:14000,knownAt:stamp('2026-08-03')},
    {date:'2026-12-01',distanceM:42195,seconds:13600,knownAt:stamp('2026-12-21')},
    {date:'2026-12-12',distanceM:21097.5,seconds:6500,knownAt:stamp('2026-12-12')},
    {date:'2026-06-10',distanceM:42195,seconds:13500,knownAt:stamp('2026-06-10')},
  ]);
  assert.deepEqual(val.previousFinish,{date:'2026-08-03',seconds:14000});
});
test('distant target retains base and does not attribute prior training to specific phase',()=>{
  const val=evaluate(42195,[r('long','2026-12-17','long')],[],'2027-09-12');
  assert.equal(val.currentPhase,'base'); assert.equal(val.focusSessions,1); assert.equal(val.focusSessionsInSpecificWindow,0);
  assert.equal(evaluate(42195,[r('long','2026-12-17','long')]).focusSessionsInSpecificWindow,1);
});
