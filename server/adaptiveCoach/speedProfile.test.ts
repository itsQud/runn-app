import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../analytics/dates.ts';
import { ownerSpeedProfile } from './speedProfile.ts';
import type { OwnerCriticalSpeedEffort } from './criticalSpeed.ts';

const today='2026-12-20',asOf=today+'T12:00:00Z';
const day=(n:number)=>addDays(today,-n);
const stamp=(n:number)=>day(n)+'T09:00:00Z';
const fixture={date:today,asOf,runs:[],results:[],trials:[]};
const finish=(n:number,seconds=3000,distanceM=10000)=>({date:day(n),seconds,distanceM,knownAt:stamp(n)});
const trial=(n:number,elapsedS=240,distanceM=1400):OwnerCriticalSpeedEffort=>({
  id:'trial-'+n,source:'owner-attested',ownerAttested:true,continuous:true,maximal:true,
  elapsedS,distanceM,endedAt:stamp(n),knownAt:stamp(n),measurement:'marked-track',conditionsKey:'TRACK',
});

test('plots factual finish and trial paces with separate provenance, without synthesizing durations',()=>{
  const result=ownerSpeedProfile({...fixture,results:[finish(70,11520,42195),finish(20),finish(20)],trials:[trial(2)]});
  assert.deepEqual(result.points.map(p=>[p.source,p.durationS,p.paceSPerKm]),[['trial',240,171],['finish',3000,300],['finish',11520,273]]);
  assert.ok(result.points.every(p=>!('id' in p)));
  assert.equal(result.easy,null);
  assert.equal(result.configured,null);
});
test('does not use future arrivals, impossible dates, implausible measurements or stale records',()=>{
  const result=ownerSpeedProfile({...fixture,results:[finish(0),finish(181),finish(6,100,42000),{...finish(5),knownAt:stamp(-1)}],
    trials:[trial(43),{...trial(5),knownAt:stamp(-1)},{...trial(2),endedAt:'2026-11-31T09:00:00Z'},trial(4,240,10000),
      {...trial(6),knownAt:'2026-12-20T14:00:00Z'},trial(4,480,2500)]});
  assert.deepEqual(result.points.map(p=>[p.date,p.durationS]),[[day(4),480]]);
});
test('observed easy range is independently supported by at least six actual days in three weeks',()=>{
  const pace=[330,350,360,380,400,410];
  const sample=[2,4,9,10,16,18].map((n,i)=>({id:String(n),date:day(n),knownAt:stamp(n),
    kind:'easy' as const,distanceM:10000,seconds:10*pace[i]}));
  const result=ownerSpeedProfile({...fixture,runs:[...sample,{...sample[0],id:'hard',seconds:2500,hard:true},
    {...sample[0],id:'untyped',kind:undefined,seconds:3000}],configuredEasyPace:[355,430]});
  assert.deepEqual(result.easy,{fastSPerKm:353,slowSPerKm:395,medianSPerKm:370,days:6,weeks:3,lastDate:day(2)});
  assert.deepEqual(result.configured,{fastSPerKm:355,slowSPerKm:430});
  assert.equal(ownerSpeedProfile({...fixture,runs:sample.slice(0,5)}).easy,null);
  assert.equal(ownerSpeedProfile({...fixture,configuredEasyPace:[430,350]}).configured,null);
  assert.equal(ownerSpeedProfile({...fixture,runs:Array.from({length:6},(_,i)=>({...sample[0],id:String(i)}))}).easy,null);
});
