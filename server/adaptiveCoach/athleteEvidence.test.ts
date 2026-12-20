import test from 'node:test';
import assert from 'node:assert/strict';
import { athleteEvidence } from './athleteEvidence.ts';
import { addDays } from '../analytics/dates.ts';
import type { Run, Timed } from './engine.ts';

const date='2026-12-20', asOf=date+'T20:00:00.000Z';
const ago=(days:number)=>addDays(date,-days);
const base={date,asOf,runs:[],wellness:[],checkIns:[],races:[]};
const completed=(days:number,value:Partial<Run>={}):Timed<Run>=>{
  const stamp=ago(days)+'T10:00:00.000Z';
  return {id:String(days),date:ago(days),happenedAt:stamp,knownAt:stamp,seconds:3600,distanceM:10000,...value};
};

test('sparse data gives no score, zero volumes or inferred rest, and old evidence survives annual cutoff',()=>{
  const empty=athleteEvidence(base);
  assert.deepEqual(empty.assessments.map(a=>a.key),['aerobic','recovery','speed','endurance','loadTolerance']);
  assert(empty.assessments.every(a=>a.score===null&&a.metrics.length===0));
  assert(empty.history.windows.every(w=>w.runs===0&&w.distanceM===null&&w.durationMin===null));
  const result=athleteEvidence({...base,runs:[completed(2),completed(385)]});
  assert.equal(result.history.windows.find(w=>w.days===365)?.runs,1);
  assert.equal(result.history.windows.find(w=>w.days===null)?.runs,2);
  assert.equal(result.history.weekly.length,2,'missed weeks are not manufactured');
});
test('deduplicates own entries and rejects future knowledge, unapproved source and invalid observations',()=>{
  const current=completed(2,{rpe:4,kind:'recovery'});
  const model=athleteEvidence({...base,runs:[current,{...current,id:'duplicate'},completed(0),completed(1,{seconds:Number.NaN}),
    {...completed(3),knownAt:'2026-12-21T10:00:00.000Z'},completed(4,{sources:['garmin']}),
    completed(5,{id:'two',distanceM:undefined}),
  ]});
  assert.equal(model.history.windows[0].runs,2);
  assert.equal(model.history.windows[0].distanceM,10000);
  assert.equal(model.history.windows[0].distanceSamples,1);
  assert.equal(model.history.windows[0].durationMin,120);
  assert.equal(model.load.trend[0].loggedRuns,2);
  assert.equal(model.load.trend[0].effortSamples,1);
  assert.equal(model.load.trend[0].effortPoints,240);
  assert.equal(model.load.reference.minutes,null);
  assert.equal(model.assessments[4].metrics.find(m=>m.key==='srpe')?.value,240);
  assert(model.assessments.every(a=>a.score===null));
});
test('retains the habitual 10 km easy/recovery evidence without inventing physiological fitness',()=>{
  const runs=[completed(4,{kind:'recovery'}),completed(8,{kind:'recovery'}),completed(11,{kind:'recovery'})];
  const model=athleteEvidence({...base,runs});
  assert.equal(model.assessments[0].metrics.length,0,'no HR, no pace/HR pair');
  const typical=model.assessments[4].metrics.find(m=>m.key==='typicalRecovery');
  assert.equal(typical?.value,10000);
  assert.equal(typical?.provenance.source,'owner-run');
  assert.equal(typical?.provenance.lastDate,ago(4));
});
test('device/protocol changes cannot establish readiness; known earlier same-source measurements support a separate observation',()=>{
  const observations=Array.from({length:15},(_,i)=>{
    const day=ago(2+i), at=day+'T07:00:00Z';
    return {date:day,happenedAt:at,knownAt:at,source:'reference',hrvMs:49};
  });
  const result=athleteEvidence({...base,wellness:observations});
  assert.equal(result.assessments[1].metrics[0]?.key,'hrv');
  assert.equal(result.assessments[1].score,null);
  assert.equal(athleteEvidence({...base,wellness:[...observations,{...observations[0],source:'changed',date:ago(1)}]}).assessments[1].metrics.length,0);
});
test('does not use a race reported after replay cutoff, or a target in place of speed evidence',()=>{
  const finish={id:'synthetic',date:ago(12),distanceM:5000,seconds:1260,knownAt:'2026-12-21T11:00:00Z'};
  const goal={date:addDays(date,50),distanceM:42195,happenedAt:asOf,knownAt:asOf};
  assert.equal(athleteEvidence({...base,races:[finish],goal}).assessments[2].metrics.length,0);
  const r=athleteEvidence({...base,races:[{...finish,knownAt:asOf}],goal});
  assert.equal(r.assessments[2].metrics.find(m=>m.key==='raceTime')?.value,1260);
  assert.equal(r.assessments[3].metrics.find(m=>m.key==='target')?.value,42195);
  assert.equal(r.assessments[3].status,'insufficient');
});

test('quality accounts for owner-only analytics exclusions without counting rejected sources or unknown fields',()=>{
  const first=completed(2,{avgHr:139});
  const match={...first,id:'match'};
  const repeated={...first,knownAt:ago(1)+'T10:00:00.000Z'};
  const quality=athleteEvidence({...base,runs:[first,match,repeated,completed(1,{seconds:0}),completed(3,{distanceM:undefined}),
    completed(4,{sources:['garmin']}),completed(0),completed(100),{...completed(8),knownAt:'2026-12-21T11:00:00.000Z'},
  ]}).runQuality;
  assert.equal(quality.retained,3);
  assert.deepEqual([quality.repeatedId,quality.matchingSummary,quality.invalidDuration],[1,1,1]);
  assert.deepEqual([quality.recentRuns,quality.withDistance,quality.withUsableAverageHr],[2,1,1]);
  assert.equal(quality.gps,'not-assessed');
  assert.equal(quality.usableSplits,0);
});
test('split coverage separates a usable run, noisy pulse, wrong intent and unknown cadence',()=>{
  const splits=Array.from({length:8},(_,i)=>({km:i+1,elapsedS:360,avgHr:140}));
  const steady={originalMeasurement:true,steady:true,flat:true,continuous:true,comparableConditions:true,splits};
  const documented=(d:number,hard:boolean,sp=splits)=>({...completed(d,{hard}),steadyMeasurement:{...steady,splits:sp}});
  const pulseJump=splits.map((s,i)=>i===4?{...s,avgHr:180}:s);
  const paired=splits.map(s=>({...s,simultaneousCadenceSpm:140,cadencePairedCoverage:1,cadenceOverlap:1}));
  const q=athleteEvidence({...base,runs:[
    documented(1,false),documented(2,false,pulseJump),documented(3,true),documented(4,false,paired),
  ]}).runQuality;
  assert.deepEqual([q.withSplits,q.usableSplits,q.ineligibleIntent],[4,1,1]);
  assert.deepEqual(q.cadenceLock,{possible:1,checkedNoMatch:0,unknown:2});
  assert.deepEqual(q.flags,[{key:'abrupt-hr-change',count:1},{key:'possible-cadence-lock',count:1}]);
});
