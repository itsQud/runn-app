import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeTrend } from './assessmentTrends.ts';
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

test('context uses only eligible owners and known-at observations; no missing-gear distance is attributed',()=>{
  const context={surface:'road' as const,shoe:'  Evo   A ',temperatureC:0,humidityPct:70,windKph:0,climbM:0,device:'Device A',cadenceSpm:170};
  const r=athleteEvidence({...base,runs:[
    {...completed(2),context},{...completed(3),context:{surface:'trail' as const,shoe:'evo a',temperatureC:12,climbM:110}},
    {...completed(400),context:{shoe:'Old pair'}},completed(4),
    {...completed(5),context:{surface:'treadmill' as const,temperatureC:36,cadenceSpm:180}},
    {...completed(8,{sources:['garmin']}),context:{shoe:'Do not expose',temperatureC:100}},
    {...completed(9),knownAt:'2026-12-21T11:00:00.000Z',context:{shoe:'Future knowledge'}},
  ]}).runContext;
  assert.equal(r.runs,4);
  assert.deepEqual(r.weather.map(w=>[w.median,w.samples]),[[6,2],[70,1],[0,1]]);
  assert.deepEqual(r.climb,{metres:110,samples:2});
  assert.equal(r.shoes.withDistance,5);
  assert.equal(r.shoes.tagged,3);
  assert.deepEqual(r.shoes.items.map(x=>[x.name.toLowerCase(),x.metres]),[['evo a',20000],['old pair',10000]]);
  assert.equal(r.dynamics.samples,1);
  assert.equal(r.dynamics.latest[0].cadenceSpm,170);
});
test('absent context stays unknown, and measured zero stays distinct from a missing observation',()=>{
  const empty=athleteEvidence({...base,runs:[completed(1)]}).runContext;
  assert.equal(empty.climb.metres,null);
  assert(empty.weather.every(w=>w.samples===0&&w.median===null));
  assert.deepEqual(empty.surfaces,[]);
  assert.deepEqual(empty.shoes.items,[]);
  assert.equal(empty.dynamics.samples,0);
});

test('five trend series preserve original units, calendar gaps and historical knowledge cutoffs',()=>{
  const past={id:'known',date:ago(220),distanceM:5000,seconds:1260,knownAt:ago(220)+'T11:00:00Z'};
  const series=athleteEvidence({...base,runs:[completed(3),completed(12),completed(26),completed(27,{distanceM:undefined}),
    completed(53,{distanceM:18000}),completed(54,{distanceM:6000})],
    races:[past,{...past,id:'recent',date:ago(8),knownAt:ago(7)+'T11:00:00Z',seconds:1200},
      {...past,id:'other',distanceM:42195,date:ago(20),knownAt:ago(20)+'T11:00:00Z',seconds:11505},
      {...past,id:'future-known',date:ago(1),knownAt:'2026-12-21T11:00:00Z',seconds:1150}],
    checkIns:[
      {happenedAt:ago(3)+'T09:00:00Z',knownAt:ago(3)+'T09:00:00Z',fatigue:1,pain:'none'},
      {happenedAt:ago(3)+'T11:00:00Z',knownAt:ago(3)+'T11:00:00Z',fatigue:3,pain:'none'},
      {happenedAt:ago(2)+'T11:00:00Z',knownAt:'2026-12-21T11:00:00Z',fatigue:5,pain:'none'},
    ],
  }).assessmentTrends.series;
  assert.deepEqual(series.map(x=>[x.key,x.unit]),[['aerobic','bpm'],['recovery','fatigue'],['speed','seconds'],['endurance','metres'],['loadTolerance','metres']]);
  assert.deepEqual(series[1].points.map(x=>x.value),[3]);
  assert.deepEqual(series[2].points.map(x=>x.value),[1260,1200]);
  assert.equal(series[2].distanceM,5000);
  assert.deepEqual(series[3].points.map(x=>x.value),[18000,10000,10000]);
  assert.deepEqual(series[4].points.map(x=>x.value),[24000,10000]);
});
test('aerobic points are same-intent, same-group, similar-pace and exclude unverified/ambiguous days',()=>{
  const steady=(d:number,hr:number,slot:number,seconds=360,id=String(d))=>({
    ...completed(d,{id,kind:'easy',distanceM:8000,seconds:8*seconds}),
    steadyMeasurement:{originalMeasurement:true,steady:true,flat:true,continuous:true,comparableConditions:true,comparisonGroup:slot,
      splits:Array.from({length:8},(_,i)=>({km:i+1,elapsedS:seconds,avgHr:hr}))},
  });
  const a=athleteEvidence({...base,runs:[steady(12,145,1),steady(8,141,1),steady(3,139,1),
    steady(5,147,2),steady(11,138,1,400),steady(7,150,1),steady(7,155,1,363,'other')]});
  const trend=a.assessmentTrends.series[0];
  assert.deepEqual(trend.points.map(p=>p.value),[145,141,139]);
  assert.equal(a.assessments[0].score,null);
});

test('the first-to-last delta is suppressed with fewer than three real points, not treated as zero',()=>{
  const p=(day:number,value:number)=>({date:ago(day),value,samples:1,knownAt:asOf});
  assert.equal(summarizeTrend([p(4,140),p(1,138)]).delta,null);
  assert.equal(summarizeTrend([p(4,140),p(2,138),p(1,140)]).delta,0);
  assert.equal(summarizeTrend([p(4,140),p(2,139),p(1,138)]).delta,-2);
});

test('five-axis summaries do not infer readiness, risk, or comparative load from absent observations',()=>{
  const signals=athleteEvidence(base).progressSignals;
  assert.equal(signals.readiness.status,'insufficient');
  assert.equal(signals.overload.status,'insufficient');
  assert.equal(signals.balance.currentMinutes,null);
  assert.equal(signals.balance.typicalMinutes,null);
  const sparse=athleteEvidence({...base,runs:[completed(2),completed(3,{sources:['garmin']})]}).progressSignals;
  assert.equal(sparse.balance.currentMinutes,60);
  assert.equal(sparse.balance.typicalMinutes,null);
  assert.equal(sparse.overload.status,'insufficient');
});

test('overload indicator distinguishes observed load from combined evidence; stale check-in is ignored',()=>{
  const days=[2,4,9,11,16,18,23,25,30,32];
  const runs=days.map(daysAgo=>completed(daysAgo,{seconds:daysAgo<=7?4950:3600}));
  const observed=athleteEvidence({...base,runs}).progressSignals;
  assert.equal(observed.balance.currentMinutes,165);
  assert.equal(observed.balance.typicalMinutes,120);
  assert.equal(observed.overload.status,'load-signal');
  const current={happenedAt:date+'T08:00:00Z',knownAt:date+'T08:00:00Z',fatigue:4,pain:'none' as const};
  const combined=athleteEvidence({...base,runs,checkIns:[current]}).progressSignals;
  assert.equal(combined.readiness.status,'review');
  assert.equal(combined.overload.status,'multiple-signals');
  const old=ago(3)+'T08:00:00Z';
  assert.equal(athleteEvidence({...base,runs,checkIns:[{...current,happenedAt:old,knownAt:old}]}).progressSignals.overload.status,'load-signal');
});

test('unresolved serious pain remains a readiness warning until explicitly cleared without counting as overload',()=>{
  const past=ago(5)+'T07:00:00Z';
  const warning={happenedAt:past,knownAt:past,fatigue:1,pain:'worsening' as const};
  const known=athleteEvidence({...base,checkIns:[warning]}).progressSignals;
  assert.equal(known.readiness.status,'pain-reported');
  assert.equal(known.overload.status,'insufficient');
  const at=date+'T07:00:00Z';
  const cleared=athleteEvidence({...base,checkIns:[warning,{...warning,happenedAt:at,knownAt:at,pain:'none'}]}).progressSignals;
  assert.equal(cleared.readiness.status,'usual-reported');
});
