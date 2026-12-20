import test from 'node:test';
import assert from 'node:assert/strict';
import { decisionObservations } from './decisionObservations.ts';
import type { DecisionEntry } from './decisionJournal.ts';
import type { Run, Timed } from './engine.ts';

const today='2026-12-20', now=today+'T12:00:00Z', date='2026-12-18';
const mark=(d:string)=>d+'T10:00:00Z';
const s=(date:string,minutes=45,kind:'easy'|'long'|'race_review'='easy')=>({date,kind,minutes,qualityMinutes:0});
function entry(d:string, sessions=[s(date)],at=mark(d)):DecisionEntry {
  return {at,trigger:'run',change:'schedule',plan:{asOf:at,date:d,version:'test',status:'normal',phase:'foundation',reasons:[],sessions}};
}
function run(id='a',patch:Partial<Timed<Run>>={}):Timed<Run>{
  return {id,date,happenedAt:mark(date),knownAt:mark('2026-12-19'),kind:'long',seconds:2500,avgHr:140,...patch};
}
const evaluate=(entries:DecisionEntry[],runs:Timed<Run>[]=[],enabledAt:string|null=mark('2026-12-01'))=>
  decisionObservations({enabledAt,entries},runs,today,now);

test('compares later owner logs with the latest known preceding proposal only',()=>{
  const older=entry('2026-12-15',[s(date,60)]);
  const later=entry('2026-12-17',[s(date,45)]);
  assert.deepEqual(evaluate([older,later],[run()]),[{
    decisionAt:later.at,date,status:'observed',suggested:{kind:'easy',seconds:2700},actual:{kind:'long',seconds:2500},
  }]);
});
test('withdrawal and revision safety: no pre-consent entries, no missing workout after removal',()=>{
  const earlier=entry('2026-12-16');
  assert.deepEqual(evaluate([earlier],[run()],null),[]);
  assert.deepEqual(evaluate([earlier],[run()],mark('2026-12-17')),[]);
  assert.deepEqual(evaluate([earlier,entry('2026-12-17',[])],[run()]),[]);
  const revised=entry(date,[s(date,30)]);
  assert.equal(evaluate([earlier,revised],[run()])[0].status,'same-day-revision');
  const logged=run('logged',{knownAt:mark(date)});
  const afterLog=entry(date,[s(date,30)],date+'T12:00:00Z');
  assert.equal(evaluate([earlier,afterLog],[logged])[0].status,'observed','a later revision cannot apply to a run that was already logged');
  assert.equal(evaluate([earlier,entry(date)],[run()])[0].status,'observed','unchanged same-day snapshot is not a revision');
  assert.deepEqual(evaluate([entry(date)],[run()]),[],'never treats same-day plan as prior evidence');
});
test('absence is not a missed run, and own multiple unresolvable logs are not chosen',()=>{
  const e=entry('2026-12-16');
  assert.equal(evaluate([e])[0].status,'no-record');
  assert.equal(evaluate([e],[run(),run('other',{seconds:1600})])[0].status,'ambiguous');
  assert.equal(evaluate([e],[run('provider',{sources:['garmin']})])[0].status,'no-record');
  assert.equal(evaluate([e],[run('future',{knownAt:mark('2026-12-21')})])[0].status,'no-record');
  assert.equal(evaluate([e],[run('before',{happenedAt:mark('2026-12-14')})])[0].status,'no-record');
  assert.equal(evaluate([e],[run('unknown',{seconds:undefined})])[0].status,'no-record');
  assert.equal(evaluate([e],[run('next-day',{date:'2026-12-19',happenedAt:mark('2026-12-19')})])[0].status,'no-record');
});
test('seven-day boundary and current/future dates; no retrospective data invention',()=>{
  const e=entry('2026-12-17',[s('2026-12-20'),s('2026-12-22'),s('2026-12-24'),s('2026-12-19',0,'race_review')]);
  const rows=evaluate([e,entry('2026-12-21')],[run()]);
  assert.deepEqual(rows.map(x=>[x.date,x.status]),[['2026-12-22','pending'],['2026-12-20','pending']]);
});
