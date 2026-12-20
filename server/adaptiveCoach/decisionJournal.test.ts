import test from 'node:test';
import assert from 'node:assert/strict';
import { significantDecision,snapshotDecision,type DecisionSnapshot } from './decisionJournal.ts';
import { generateAdaptive } from './engine.ts';

const earlier:DecisionSnapshot={date:'2027-01-11',asOf:'2027-01-11T09:00:00Z',status:'normal',phase:'foundation',version:'test',reasons:[],
  sessions:[{date:'2027-01-11',kind:'easy',minutes:60,qualityMinutes:0},{date:'2027-01-13',kind:'long',minutes:75,qualityMinutes:0}]};
const next:DecisionSnapshot={...earlier,asOf:'2027-01-11T10:00:00Z'};
test('records meaningful decisions but not same-day completion, refresh noise, and small minute changes',()=>{
  assert.equal(significantDecision(undefined,earlier),'first');
  assert.equal(significantDecision(earlier,next),null);
  assert.equal(significantDecision(earlier,{...next,sessions:next.sessions.slice(1)}),null);
  assert.equal(significantDecision(earlier,{...next,sessions:[...next.sessions.slice(0,1),{...next.sessions[1],minutes:71}]}),null);
  assert.equal(significantDecision(earlier,{...next,sessions:[...next.sessions.slice(0,1),{...next.sessions[1],minutes:59}]}),'schedule');
  assert.equal(significantDecision(earlier,{...next,status:'hold',sessions:[]}),'status');
  assert.equal(significantDecision(earlier,{...next,phase:'taper'}),'phase');
  assert.equal(significantDecision({...earlier,status:'hold'},{...next,status:'hold',reasons:['pain-hold']}),'guard');
  assert.equal(significantDecision(earlier,{...next,asOf:'2027-01-11T07:00:00Z',status:'hold'}),null);
});
test('does not score shifted edge dates or retrospectively fabricate old entries',()=>{
  const shifted={...next,date:'2027-01-12',asOf:'2027-01-12T09:00:00Z',
    sessions:[...next.sessions.slice(1),{date:'2027-01-18',kind:'easy' as const,minutes:60,qualityMinutes:0}]};
  assert.equal(significantDecision(earlier,shifted),null);
  assert.equal(significantDecision(shifted,{...earlier,asOf:'2027-01-14T09:00:00Z'}),null);
  assert.equal(significantDecision(earlier,{...shifted,date:'2027-01-18',asOf:'2027-01-18T10:00:00Z'}),'new-window');
});
test('journals only minimal proposal fields, never physiological inputs',()=>{
  const p=generateAdaptive({asOf:earlier.asOf,date:earlier.date,
    profile:{happenedAt:earlier.asOf,knownAt:earlier.asOf,age:40,experienceMonths:3,pastInjury:false,method:'pyramidal',
      minutesByDay:[30,30,30,30,30,30,30],easyPace:[330,370],easyHr:[125,145]},
    runs:[],checkIns:[],wellness:[]});
  const data=snapshotDecision(p);
  assert.deepEqual(Object.keys(data).sort(),['asOf','date','phase','reasons','sessions','status','version']);
  assert.ok(data.sessions.every(s=>Object.keys(s).length===4&&s.kind!=='rest'));
});
