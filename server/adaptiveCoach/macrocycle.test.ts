import test from 'node:test';
import { raceCourse } from '../../src/lib/raceCourse.ts';
import assert from 'node:assert/strict';
import { addDays } from '../analytics/dates.ts';
import { createMacrocycle, goalWindows } from './macrocycle.ts';
import type { Plan } from './engine.ts';

const today='2026-12-20';
const fixture: Pick<Plan,'date'|'focus'|'status'|'phase'|'limitedByHistory'|'reasons'> = {
  date:today,focus:'balanced',status:'normal',phase:'foundation',limitedByHistory:false,reasons:[],
};
const phases = ['base','build','specific','taper','race','recovery'];

test('a nine-month marathon starts with base, not specific work or a present peak',()=>{
  const date=addDays(today,270);
  const x=createMacrocycle(fixture,{date,distanceM:42195})!;
  assert.equal(x.raceBand,'marathon');
  assert.equal(x.reviewOn,addDays(today,7));
  assert.deepEqual(x.phases.map(p=>p.phase),phases);
  assert.equal(x.phases[0].from,today);
  assert.equal(x.phases[0].emphasis,'aerobic-base');
  assert.equal(x.phases[2].from,addDays(date,-56));
  assert.equal(x.phases[2].emphasis,'long-run-durability');
  assert.equal(x.phases[3].from,addDays(date,-21));
  assert.equal(x.phases.at(-1)?.from,addDays(date,1));
  assert.equal(x.phases.at(-1)?.conditional,true,'future finish is not a fact');
  assert.ok(x.phases.every(p=>!('sessions' in p)&&!('minutes' in p)));
});

test('each supported distance has separate specificity; custom distances stay neutral',()=>{
  const table=[[5000,35,7,'short-repetitions'],[10000,42,7,'longer-repetitions'],
    [21097.5,49,14,'sustained-control'],[42195,56,21,'long-run-durability'],
    [8500,56,7,'general-preparation']] as const;
  const date=addDays(today,140);
  for(const [distanceM,specific,taper,emphasis] of table) {
    const x=createMacrocycle(fixture,{date,distanceM})!;
    assert.equal(goalWindows(distanceM).specificDays,specific);
    assert.equal(x.phases[2].emphasis,emphasis);
    assert.equal(x.phases[3].from,addDays(date,-taper));
  }
});

test('short, far and race-day horizons omit elapsed phases without gaps or overlaps',()=>{
  for (const days of [0,1,6,7,8,21,22,35,36,56,57,98,99,270,730]) {
    const date=addDays(today,days);
    const x=createMacrocycle(fixture,{date,distanceM:42195})!;
    assert.equal(x.phases[0].from,today);
    for(let i=1;i<x.phases.length;i++) assert.equal(x.phases[i].from,addDays(x.phases[i-1].to,1));
    assert.ok(x.phases.every(p=>p.from<=p.to));
    assert.equal(x.phases.find(p=>p.phase==='race')?.from,date);
    assert.ok(x.reviewOn<=date);
  }
  assert.deepEqual(createMacrocycle(fixture,{date:today,distanceM:5000})?.phases.map(p=>p.phase),['race','recovery']);
});

test('missing history and recent recovery cannot masquerade as readiness',()=>{
  const date=addDays(today,270);
  const x=createMacrocycle({...fixture,limitedByHistory:true,status:'hold',phase:'post-race'},{date,distanceM:42195})!;
  assert.equal(x.weeklyStatus,'hold');
  assert.equal(x.baseEvidence,'insufficient');
  assert.equal(x.reviewOn,addDays(today,1));
  assert.equal(x.phases[0].phase,'recovery');
  assert.equal(x.phases[1].emphasis,'routine');
  assert.equal(x.phases[1].conditional,true);
  assert.equal(x.phases[1].from,x.reviewOn);
});

test('no fabricated outline without a valid in-scope goal',()=>{
  for(const date of ['2026-12-19','2026-02-31','unknown']) assert.equal(createMacrocycle(fixture,{date,distanceM:42195}),null);
  assert.equal(createMacrocycle(fixture),null);
  assert.equal(createMacrocycle(fixture,{date:today,distanceM:NaN}),null);
  assert.equal(createMacrocycle({...fixture,reasons:['adult-scope']},{date:today,distanceM:42195}),null);
});

test('schematic course maps each ordered stage to a distinct touch target at phone widths',()=>{
  assert.deepEqual(raceCourse(0),[]);
  assert.equal(raceCourse(1)[0].x,50);
  for(let n=2;n<=7;n++){
    const points=raceCourse(n);
    assert.equal(points.length,n);
    points.forEach(({x,y},i)=>{
      assert(x>=11&&x<=89&&y>20&&y<80);
      // A 245 x 122 map is the compact 320px layout after nested card padding.
      if(i)assert(x>points[i-1].x);
      for(const q of points.slice(0,i)){
        const dx=(x-q.x)*2.45,dy=(y-q.y)*1.22;
        assert(Math.abs(dx)>=44||Math.abs(dy)>=44||Math.hypot(dx,dy)>=44);
      }
    });
  }
});
