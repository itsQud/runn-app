import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../analytics/dates.ts';
import { applyHabitualEasy, habitualEasy, habitualLong, applyHabitualLong } from './habitualEasy.ts';
import { generateAdaptive, type Input, type Run, type Session, type Timed } from './engine.ts';

const today='2027-01-11';
const asOf=today+'T12:00:00Z';
const day=(n:number)=>addDays(today,n);
const run=(n:number,overrides:Partial<Run>={}):Timed<Run>=>{
  const date=day(-n),at=date+'T08:00:00Z';
  return {id:String(n),date,happenedAt:at,knownAt:at,kind:'recovery',seconds:4200,distanceM:10000,rpe:3,...overrides};
};
const history=[2,9,16,23].map(n=>run(n));
const anchor=habitualEasy(today,history)!;
const planned=(d:number,minutes:number,kind:Session['kind']='easy'):Session=>({
  date:day(d),minutes,kind,qualityMinutes:kind==='tempo'?10:0
});
test('four comparable recovery runs support their typical duration and optional distance',()=>{
  assert.equal(anchor.typicalMinutes,70);
  assert.equal(anchor.typicalDistanceM,10000);
  assert.equal(anchor.kind,'recovery');
  assert.equal(anchor.samples,4);
  assert.equal(habitualEasy(today,[...history.slice(0,3),run(23,{hard:true})]),null);
  assert.equal(habitualEasy(today,[...history.slice(0,3),run(23,{sources:['garmin']})]),null);
  assert.equal(habitualEasy(today,[...history,run(2,{id:'ambiguous'})]),null);
  assert.equal(habitualEasy(today,[...history.slice(0,3),run(23,{kind:'long'})]),null);
  assert.equal(habitualEasy(today,[...history.slice(0,3),run(23,{distanceM:undefined})])?.typicalDistanceM,undefined);
});

test('same minutes across the week; never borrow from long or quality work or increase an earlier window',()=>{
  const base=[planned(0,65),planned(2,65),planned(4,45,'tempo'),planned(6,80,'long')];
  const options={caps:new Map(base.map(s=>[s.date,100])),reducedDays:[],limit:255,actual:[]};
  const proposed=applyHabitualEasy(base,anchor,options)!;
  assert.equal(proposed[0].minutes,60);
  assert.equal(proposed[1].minutes,70);
  assert.equal(proposed[1].habitual?.approxDistanceM,10000);
  assert.deepEqual(proposed.slice(2),base.slice(2));
  assert.equal(proposed.reduce((n,s)=>n+s.minutes,0),base.reduce((n,s)=>n+s.minutes,0));
  assert.equal(applyHabitualEasy(base,anchor,{...options,reducedDays:[base[1].date]}),null);
  assert.equal(applyHabitualEasy(base,anchor,{...options,caps:new Map()}),null);
  assert.equal(applyHabitualEasy(base,anchor,{...options,limit:250}),null);
});

test('engine retains safety and ordinary-run evidence only within a feasible real-history week',()=>{
  const runs=Array.from({length:28},(_,i)=>i+1).filter(d=>[1,3,5,6].includes(d%7))
    .map(d=>run(d,d%7===1?{kind:'recovery'}:{kind:'long',seconds:4200,distanceM:14000}));
  const q:Input={date:today,asOf,profile:{age:35,experienceMonths:24,method:'pyramidal',minutesByDay:[0,80,0,85,0,80,100],runWeekdays:[1,3,5,6],
    sessionsPerWeekOptions:[4],longRunDays:[6],pastInjury:false,knownAt:day(-60)+'T08:00:00Z',happenedAt:day(-60)+'T08:00:00Z'},
    runs,wellness:[],checkIns:[{pain:'none',fatigue:1,happenedAt:asOf,knownAt:asOf}]};
  const normal=generateAdaptive(q);
  const a=normal.sessions.find(s=>s.habitual);
  assert.ok(a,JSON.stringify(normal.sessions));
  assert.equal(a.habitual?.approxDistanceM,10000);
  assert.equal(a.kind,'easy');
  const noTemplate=generateAdaptive({...q,runs:runs.map(r=>({...r,kind:undefined}))});
  assert.equal(normal.sessions.reduce((n,s)=>n+s.minutes,0),noTemplate.sessions.reduce((n,s)=>n+s.minutes,0));
  const held=generateAdaptive({...q,checkIns:[{pain:'gait',fatigue:1,happenedAt:asOf,knownAt:asOf}]});
  assert.equal(held.status,'hold');
  assert.ok(held.sessions.every(s=>!s.habitual&&s.minutes===0));
  const taper=generateAdaptive({...q,goal:{date:day(4),distanceM:42195,happenedAt:asOf,knownAt:asOf}});
  assert.equal(taper.phase,'taper');
  assert.ok(taper.sessions.every(s=>!s.habitual));
  const first=generateAdaptive({...q,calibrationStartedOn:today});
  assert.ok(first.sessions.every(s=>!s.habitual));
  const stale=generateAdaptive({...q,runs:runs.map(r=>r.kind==='recovery'?{...r,knownAt:day(1)+'T00:00:00Z'}:r)});
  assert.ok(stale.sessions.every(s=>s.habitual?.kind!=='recovery'));
  const lateAll=generateAdaptive({...q,runs:runs.map(r=>({...r,knownAt:day(1)+'T00:00:00Z'}))});
  assert.ok(lateAll.sessions.every(s=>!s.habitual));
});

test('distance requires repeated positive effort evidence, not pace or missing values',()=>{
  const unsupported=history.map(r=>({...r,rpe:undefined,avgHr:130}));
  assert.equal(habitualEasy(today,unsupported,{easyHr:[120,145]})?.typicalMinutes,70);
  assert.equal(habitualEasy(today,unsupported,{easyHr:[120,145]})?.typicalDistanceM,undefined);
  assert.equal(habitualEasy(today,unsupported.map(r=>({...r,perceivedActual:'easy'})),{easyHr:[120,145]})?.typicalDistanceM,10000);
  assert.equal(habitualEasy(today,history.map(r=>({...r,rpe:4,avgHr:137})),{easyHr:[120,145]})?.typicalDistanceM,10000);
  assert.equal(habitualEasy(today,history.map(r=>({...r,rpe:4})))?.typicalDistanceM,10000);
  assert.equal(habitualEasy(today,history.map(r=>({...r,rpe:8,seconds:3600}))),null);
});

test('recent conflicting recovery evidence cannot be hidden behind older easy finishes',()=>{
  assert.equal(habitualEasy(today,[...history,run(4,{rpe:7})])?.typicalDistanceM,undefined);
  assert.equal(habitualEasy(today,[...history,run(4,{rpe:3,avgHr:155})],{easyHr:[120,145]})?.typicalDistanceM,undefined);
  const after=day(-3)+'T14:00:00Z';
  assert.equal(habitualEasy(today,[...history,run(4)],{checkIns:[{fatigue:4,pain:'none',happenedAt:after,knownAt:after}]})?.typicalDistanceM,undefined);
  assert.equal(habitualEasy(today,history,{easyHr:[120,132]})?.typicalDistanceM,10000,'no recorded HR does not imply exceeding the band');
  assert.equal(habitualEasy(today,[...history,run(2,{id:'also-ran',kind:'tempo'})]),null,'ambiguous days must not be used');
});

test('ordinary long runs need their own evidence and cannot add work, minutes or a distance to quality sessions',()=>{
  const tired=history.map(r=>({...r,kind:'long' as const,distanceM:12000,rpe:7}));
  const long=tired.map(r=>({...r,rpe:5}));
  assert.equal(habitualLong(today,history),null,'10 km recovery runs are not long-run evidence');
  assert.equal(habitualLong(today,tired),null);
  const a=habitualLong(today,long)!;
  const ordinary=planned(2,70,'long'), quality={...planned(3,70,'long'),qualityMinutes:6}, short=planned(4,45,'long');
  const tagged=applyHabitualLong([ordinary,quality,short],a,[]);
  assert.equal(tagged[0].habitual?.approxDistanceM,12000);
  assert.equal(tagged[0].minutes,70);
  assert.deepEqual(tagged.slice(1),[quality,short]);
  assert.deepEqual(applyHabitualLong([ordinary],a,[ordinary.date]),[ordinary]);
});


test('repeatable easy effort supports a rounded pace range without overriding stated pace',()=>{
  const varied=[2,9,16,23].map((n,i)=>run(n,{seconds:4140+i*35}));
  const variedAnchor=habitualEasy(today,varied)!;
  assert.deepEqual(variedAnchor.observedPaceRange,[405,435]);
  const base=[planned(0,69),planned(2,69)];
  const settings={caps:new Map(base.map(s=>[s.date,90])),reducedDays:[],limit:180,actual:[]};
  const proposed=applyHabitualEasy(base,variedAnchor,settings)!;
  assert.deepEqual(proposed[0].pace,[405,435]);
  assert.equal(proposed[0].habitual?.approxDistanceM,10000);
  const withExplicit=[{...base[0],pace:[440,470] as [number,number]},base[1]];
  assert.deepEqual(applyHabitualEasy(withExplicit,variedAnchor,settings)?.[0].pace,[440,470]);
  assert.equal(habitualEasy(today,varied.map(x=>({...x,rpe:undefined})))?.observedPaceRange,undefined);
});