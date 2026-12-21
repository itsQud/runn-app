import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centerWeek } from '../../src/lib/progressCenter.ts';
import { parseHash } from '../../src/router.ts';

const today='2026-12-21';
const day=(date:string,kind:'easy'|'rest',distanceM?:number)=>({date,workout:{id:date,date,kind,title:kind==='rest'?'Rest':'Easy run',distanceM},availability:null,activities:[],status:null,detail:null});
test('seven dates preserve missing days as unknown, not invented rest',()=>{
 const days=centerWeek(today,[day(today,'easy',7000),day('2026-12-22','rest')]);
 assert.equal(days.length,7);assert.equal(days[6].date,'2026-12-27');
 assert.equal(days[0].distanceM,7000);assert.equal(days[0].running,true);
 assert.equal(days[1].kind,'rest');assert.equal(days[1].running,false);
 assert.equal(days[2].kind,'');assert.equal(days[2].distanceM,undefined);
});
test('new routes resolve without affecting trainer or record routes',()=>{
 for(const name of ['goal','recovery','forecast','races'])assert.deepEqual(parseHash('#/'+name),{name});
 assert.deepEqual(parseHash('#/record'),{name:'record'});
 assert.deepEqual(parseHash('#/runners/example/progress'),{name:'runner',id:'example',tab:'progress'});
});
test('old links to the removed RUNN coach page open the calendar',()=>{
 assert.deepEqual(parseHash('#/adaptive-coach'),{name:'calendar'});
});
