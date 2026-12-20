import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../analytics/dates.ts';
import { comparePlan, generateAdaptive, type Input, type Run, type Timed } from './engine.ts';

import { replay } from './replay.ts';

const today='2027-01-11';
const asOf=today+'T12:00:00.000Z';
const ts=(date:string)=>date+'T08:00:00.000Z';
const timed=<T>(d:string,value:T):Timed<T>=>({...value,happenedAt:ts(d),knownAt:ts(d)});
function fixture(mod:Partial<Input>={}):Input {
  const runs=Array.from({length:28},(_,i)=>i+1).filter(d=>[1,3,5,6].includes(d%7)).map((d,i)=>{
    const date=addDays(today,-d);
    return timed(date,{id:String(i),date,seconds:3600,distanceM:12000});
  });
  return {date:today,asOf,profile:timed('2026-07-01',{age:35,experienceMonths:32,method:'pyramidal',minutesByDay:[0,70,0,70,0,0,100],pastInjury:false}),
    runs,goal:timed('2026-12-01',{date:'2027-03-01',distanceM:42195}),wellness:[],checkIns:[timed(today,{fatigue:1,pain:'none'})],...mod};
}
test('beginner with thin history receives feasible, separated easy run–walk only',()=>{
  const base=fixture({runs:[],checkIns:[]});base.profile.experienceMonths=1;
  const p=generateAdaptive(base);
  assert.equal(p.status,'conservative');assert.equal(p.stats.priorWeeklyMinutes,null);
  assert(p.sessions.some(s=>s.kind==='run_walk'));
  assert(p.sessions.every(s=>['run_walk','rest'].includes(s.kind)&&s.minutes<=15));
  assert(p.sessions.reduce((a,s)=>a+s.minutes,0)<=45);
});
test('advanced marathon base/build uses completed load and respects unavailable days',()=>{
  const a=fixture({blockedDays:['2027-01-12']});
  const p=generateAdaptive(a);
  assert.equal(p.phase,'build');assert.equal(p.status,'normal');
  assert.equal(p.sessions.find(x=>x.date==='2027-01-12')?.kind,'rest');
  assert(p.sessions.every(s=>s.minutes<=60));
  for(const s of p.sessions){
    const from=addDays(s.date,-6);
    const realized=a.runs.filter(r=>r.date>=from&&r.date<=s.date).reduce((sum,r)=>sum+(r.seconds??0)/60,0);
    const planned=p.sessions.filter(r=>r.date>=from&&r.date<=s.date).reduce((sum,r)=>sum+r.minutes,0);
    if(s.minutes>0) assert(realized+planned<=(p.stats.priorWeeklyMinutes??0)*1.05);
  }
});
test('consented flexible schedule picks an eligible long-run day without exceeding recent frequency',()=>{
  const a=fixture();
  const p=generateAdaptive({...a,profile:{...a.profile,minutesByDay:[60,60,60,60,65,90,90],sessionsPerWeekOptions:[2,3,4,5],longRunDays:[3,5]}});
  const scheduled=p.sessions.filter(s=>s.minutes>0);
  const long=scheduled.filter(s=>s.kind==='long');
  assert(scheduled.length<=3);
  assert(long.length<=1);
  assert(long.every(s=>[3,5].includes((new Date(s.date+'T12:00:00Z').getUTCDay()+6)%7)));
  const blocked=generateAdaptive({...a,profile:{...a.profile,longRunDays:[1]},blockedDays:['2027-01-12']});
  assert.equal(blocked.sessions.some(s=>s.kind==='long'),false);
});
test('first seven days calibrate to recent measured minutes and do not assign intervals or advance load',()=>{
  const a=fixture({calibrationStartedOn:addDays(today,-6)});
  const first=generateAdaptive(a);
  const lower=generateAdaptive({...a,runs:a.runs.map(r=>({...r,seconds:2100,distanceM:6500}))});
  assert.equal(first.status,'conservative');
  assert(first.reasons.includes('first-week-calibration'));
  assert(first.sessions.every(s=>s.qualityMinutes===0));
  assert(first.sessions.reduce((n,s)=>n+s.minutes,0)>lower.sessions.reduce((n,s)=>n+s.minutes,0));
  const next=generateAdaptive({...a,calibrationStartedOn:addDays(today,-7)});
  assert(!next.reasons.includes('first-week-calibration'));
  assert(next.sessions.some(s=>s.qualityMinutes>0));
});

test('today is removed once complete; high HR only matters with other activity evidence',()=>{
  const a=fixture();
  const profile={...a.profile,easyHr:[122,151] as [number,number]};
  const dated=timed(today,{id:'today',date:today,seconds:2700,distanceM:8800,hard:false});
  const withoutHr=generateAdaptive({...a,profile,runs:[...a.runs,dated]});
  const onlyHr=generateAdaptive({...a,profile,runs:[...a.runs,{...dated,avgHr:164}]});
  assert.deepEqual(onlyHr,withoutHr,'one high mean HR alone does not change planning');
  const difficult=generateAdaptive({...a,profile,runs:[...a.runs,{...dated,avgHr:164,rpe:8}]});
  assert.equal(difficult.status,'reduced');
  assert(difficult.reasons.includes('effort-and-recovery'));
  assert(difficult.sessions.every(s=>s.date>today&&s.qualityMinutes===0));
  assert(difficult.sessions.reduce((n,s)=>n+s.minutes,0)<=onlyHr.sessions.reduce((n,s)=>n+s.minutes,0));
  const missing=generateAdaptive({...a,profile,runs:[...a.runs,{...dated,rpe:8}]});
  assert(missing.reasons.includes('session-effort'));
  assert(!missing.reasons.includes('effort-and-recovery'),'missing HR/wellness is not a second warning');
});

test('a later-written plan cannot retrospectively turn an ordinary finished run into an overrun',()=>{
  const a=fixture();
  const run=timed(today,{id:'actual',date:today,seconds:3600,distanceM:12000,rpe:8,hard:true});
  const plan={id:'planned',date:today,kind:'easy',seconds:1800};
  const prior=generateAdaptive({...a,runs:[...a.runs,run],planned:[timed(addDays(today,-1),plan)]});
  const later=generateAdaptive({...a,runs:[...a.runs,run],planned:[timed(today,plan)]});
  assert(prior.reasons.includes('distance-and-effort'));
  assert(!later.reasons.includes('distance-and-effort'));
});

test('only explicitly available weekdays receive adaptive sessions',()=>{
  const a=fixture();
  const p=generateAdaptive({...a,profile:{...a.profile,minutesByDay:[0,80,0,85,0,80,90],runWeekdays:[1,3,6],longRunDays:[3,6]}});
  assert(p.sessions.some(s=>s.minutes>0));
  assert(p.sessions.filter(s=>s.minutes>0).every(s=>[1,3,6].includes((new Date(s.date+'T12:00:00Z').getUTCDay()+6)%7)));
});
test('advanced 5k profiles produce distinct safe short repeat templates',()=>{
  const a=fixture({goal:timed('2026-12-02',{date:'2027-02-10',distanceM:5000})});
  const py=generateAdaptive(a);
  const po=generateAdaptive({...a,profile:{...a.profile,method:'polarized'}});
  assert.equal(py.sessions.filter(x=>x.kind==='intervals').length,1);
  assert.notDeepEqual(py.sessions.find(x=>x.kind==='intervals')?.steps,po.sessions.find(x=>x.kind==='intervals')?.steps);
  assert.equal(po.sessions.filter(x=>x.kind==='intervals').length,1);
  for(const x of [py,po]) for(const s of x.sessions){
    if(s.steps) assert.equal(s.steps.reduce((sum,z)=>sum+z.minutes,0),s.minutes);
    assert(s.qualityMinutes<=12);
  }
});
test('race phase cuts training and keeps race day a review, not a prescription',()=>{
  const a=fixture({goal:timed('2026-12-02',{date:'2027-01-17',distanceM:42195})});
  const p=generateAdaptive(a);
  assert.equal(p.phase,'taper');
  const r=p.sessions.find(x=>x.date==='2027-01-17');
  assert.equal(r?.kind,'race_review');assert.equal(r?.minutes,0);
  assert(p.sessions.reduce((n,r)=>n+r.minutes,0)<=(p.stats.priorWeeklyMinutes??0)*.55);
  assert(p.sessions.filter(s=>s.date>'2027-01-14').every(s=>!s.qualityMinutes));
});
test('pain risk and missing or adverse metrics never raise load',()=>{
  const base=fixture();
  const hold=generateAdaptive({...base,checkIns:[timed(today,{fatigue:1,pain:'gait'})]});
  assert.equal(hold.status,'hold');assert(hold.sessions.every(s=>s.kind==='rest'));
  const urgent=generateAdaptive({...base,checkIns:[timed(today,{fatigue:5,pain:'urgent'})]});
  assert(urgent.reasons.includes('urgent-symptoms'));
  const observations=Array.from({length:17},(_,i)=>{
    const date=addDays(today,-i);
    return timed(date,{date,source:'Watch A/RMSSD',hrvMs:i?60:41,restingHr:i?52:65,sleepS:7*3600});
  });
  const reduced=generateAdaptive({...base,wellness:observations});
  assert.equal(reduced.status,'reduced');assert(reduced.sessions.every(s=>s.qualityMinutes===0));
  const other=[{...observations[0],source:'Watch B/SDNN'},...observations.slice(1)];
  assert.equal(generateAdaptive({...base,wellness:other}).status,'normal');
});
test('urgent or gait-changing pain holds beyond 36 hours until an explicit symptom-free check-in',()=>{
  const base=fixture();
  const flag=timed(addDays(today,-4),{fatigue:3,pain:'urgent'} as const);
  assert.equal(generateAdaptive({...base,checkIns:[flag]}).status,'hold');
  const notClear=timed(today,{fatigue:3,pain:'mild'} as const);
  assert.equal(generateAdaptive({...base,checkIns:[flag,notClear]}).status,'hold');
  assert.equal(generateAdaptive({...base,checkIns:[flag,...base.checkIns]}).status,'normal');
});
test('walk-forward rejects not-yet-known history, changed race target and future physiology',()=>{
  const base=fixture();
  const expected=generateAdaptive(base);
  const day=addDays(today,-2);
  const newRun:Timed<Run>={id:'late',date:day,seconds:7200,happenedAt:ts(day),knownAt:ts(addDays(today,1))};
  const recordedFuture={...timed(addDays(today,1),{id:'future',date:addDays(today,1),seconds:9000}),knownAt:ts(today)};
  const futureCheck=timed(addDays(today,1),{fatigue:5,pain:'urgent'} as const);
  const newer=generateAdaptive({...base,runs:[...base.runs,newRun,recordedFuture],checkIns:[...base.checkIns,futureCheck]});
  assert.deepEqual(newer,expected);
  assert.equal(generateAdaptive({...base,goal:{...base.goal!,knownAt:ts(addDays(today,1))}}).phase,'foundation');
});
test('no historical catch-up after abrupt inactivity',()=>{
  const base=fixture();
  const p=generateAdaptive({...base,runs:base.runs.filter(r=>r.date<addDays(today,-7))});
  assert.equal(p.stats.priorWeeklyMinutes,null);
  assert(p.sessions.every(s=>!s.qualityMinutes&&s.minutes<=15));
});
test('matches same day without inventing fields and marks plausible moves as uncertain',()=>{
  const result=comparePlan([
    {id:'p1',date:'2027-01-01',kind:'easy',distanceM:5000,pace:360},
    {id:'p2',date:'2027-01-03',kind:'long',seconds:3600},
    {id:'p3',date:'2027-01-07',kind:'easy',distanceM:4000},
  ],[
    {id:'a',date:'2027-01-01',distanceM:6800,seconds:2340},
    {id:'b',date:'2027-01-04',seconds:3550},
    {id:'c',date:'2027-01-09',seconds:900},
  ]);
  assert.deepEqual(result.map(r=>r.status),['unplanned','not_found','possible_move','changed']);
  assert.equal(result.at(-1)?.delta?.distanceM,1800);
  assert.equal(result.at(-1)?.delta?.avgHr,undefined);
});
test('private comparison does not call baseline runs unplanned', () => {
  const earlier = {id:'baseline',date:'2027-01-02',seconds:3600};
  assert.deepEqual(comparePlan([], [earlier]), []);
  assert.deepEqual(comparePlan([{id:'first',date:'2027-01-03',kind:'easy',seconds:3600}], [earlier]).map(r=>r.status), ['not_found']);
});
test('multiple same-day runs are not merged blindly',()=>{
  const result=comparePlan([{id:'p',date:'2027-01-03',kind:'intervals'}],[
    {id:'a',date:'2027-01-03',seconds:400},
    {id:'b',date:'2027-01-03',seconds:800},
  ]);
  assert.equal(result[0].status,'ambiguous');
  assert.equal(result[0].actual,undefined);
});


test('multi-decision replay resolves only profile, goal and availability versions known at each cutoff',()=>{
  const a=fixture();
  const tuesday=addDays(today,1);
  const when=ts(tuesday);
  const rev={...a.profile,method:'polarized' as const,knownAt:when,happenedAt:when};
  const ds=[{date:today,asOf},{date:tuesday,asOf:tuesday+'T12:00:00.000Z'}];
  const result=replay({profiles:[a.profile,rev],goals:[a.goal!],checkIns:a.checkIns,runs:a.runs,wellness:[],
    availability:[{date:tuesday,happenedAt:when,knownAt:when,status:'unavailable'}]},ds);
  assert.equal(result[0].plan?.sessions.some(s=>s.kind==='tempo'),true);
  assert.equal(result[1].plan?.sessions.find(s=>s.date===tuesday)?.kind,'rest');
});

test('known completed marathon overrides a new target for the protected window without catch-up',()=>{
  const base=fixture();
  const raced=addDays(today,-3);
  const completed=timed(raced,{date:raced,distanceM:42195});
  const result=generateAdaptive({...base,completedRaces:[completed]});
  assert.equal(result.phase,'post-race');
  assert.equal(result.status,'hold');
  assert(result.sessions.every(r=>r.minutes===0));
  assert(result.reasons.includes('post-race-protection'));
  assert.equal(generateAdaptive({...base,completedRaces:[{...completed,knownAt:ts(addDays(today,1))}]}).phase,'build');
});
test('a passed race goal does not imply completion; explicit recovery check remains required',()=>{
  const base=fixture();
  const missed=addDays(today,-3);
  const current=generateAdaptive({...base,goal:timed('2026-12-01',{date:missed,distanceM:42195})});
  assert.equal(current.phase,'foundation');
  const actual=addDays(today,-9);
  const race=timed(actual,{date:actual,distanceM:42195});
  const unchecked=generateAdaptive({...base,completedRaces:[race],checkIns:[]});
  assert.equal(unchecked.status,'hold');
  assert(unchecked.reasons.includes('post-race-checkin'));
  const checked=generateAdaptive({...base,completedRaces:[race]});
  assert.equal(checked.phase,'post-race');
  assert.equal(checked.status,'reduced');
  assert(checked.sessions.every(s=>s.qualityMinutes===0));
});
test('incomplete history never infers an experienced athlete is a beginner',()=>{
  const plan=generateAdaptive(fixture({runs:[],checkIns:[]}));
  assert.equal(plan.status,'hold');
  assert(plan.sessions.every(x=>x.kind==='rest'&&x.minutes===0));
});

test('experienced athletes with unverified history can preview only short spaced calibration after positive check-in',()=>{
  const base=fixture({runs:[],blockedDays:[today],reducedDays:[addDays(today,1)]});
  base.profile.minutesByDay=[60,60,60,60,60,60,60];
  const p=generateAdaptive(base);
  assert.equal(p.status,'conservative');
  assert.equal(p.stats.priorWeeklyMinutes,null);
  assert.equal(p.stats.runs,0);
  assert(p.reasons.includes('history-calibration'));
  const sessions=p.sessions.filter(s=>s.minutes>0);
  assert.deepEqual(sessions.map(s=>s.date),[addDays(today,2),addDays(today,4)]);
  assert(sessions.every(s=>s.minutes===10&&s.kind==='easy'&&!s.hr&&!s.pace&&s.qualityMinutes===0));
  const yesterday=generateAdaptive({...base,checkIns:[timed(addDays(today,-1),{fatigue:1,pain:'none'})]});
  assert(yesterday.reasons.includes('history-calibration-checkin'));
  assert.equal(yesterday.status,'hold');
  for (const change of [
    {goal:undefined},
    {goal:timed(today,{date:addDays(today,5),distanceM:5000})},
    {checkIns:[timed(addDays(today,-3),{fatigue:1,pain:'none' as const})]},
    {checkIns:[timed(today,{fatigue:3,pain:'none' as const})]},
    {checkIns:[timed(today,{fatigue:1,pain:'mild' as const})]},
    {checkIns:[timed(today,{fatigue:1,pain:'gait' as const})]},
  ]){
    const held=generateAdaptive({...base,...change});
    assert.equal(held.status,'hold');
    assert(held.sessions.every(s=>s.minutes===0));
  }
});

test('5K, 10K, half and marathon give different controlled blocks at the same observed load',()=>{
  const results=[5000,10000,21097.5,42195].map(distanceM=>generateAdaptive(fixture({
    goal:timed('2026-12-01',{date:addDays(today,28),distanceM})})));
  assert.deepEqual(results.map(r=>r.raceBand),['5k','10k','half','marathon']);
  const shape=results.map(r=>r.sessions.find(s=>s.qualityMinutes>0));
  assert.deepEqual(shape.map(s=>s?.kind),['intervals','intervals','tempo','tempo']);
  assert.equal(new Set(shape.map(s=>JSON.stringify([s?.rpe,s?.steps?.filter(x=>x.kind==='work')]))).size,4);
  assert(results.flatMap(r=>r.sessions).every(s=>s.minutes<=60));
});
test('a goal nine months away does not trigger quality or dictate present training load',()=>{
  const a=fixture({goal:timed('2026-12-01',{date:addDays(today,270),distanceM:42195})});
  const p=generateAdaptive(a), none=generateAdaptive({...a,goal:undefined});
  assert.equal(p.phase,'foundation');
  assert.deepEqual(p.sessions,none.sessions);
  assert(p.sessions.every(s=>s.qualityMinutes===0));
});
test('speed and endurance can change emphasis without overruling pain, data or availability',()=>{
  const a=fixture({goal:timed('2026-12-01',{date:addDays(today,28),distanceM:5000}),blockedDays:[addDays(today,2)]});
  const speed=generateAdaptive({...a,profile:{...a.profile,focus:'speed'}});
  const endurance=generateAdaptive({...a,profile:{...a.profile,focus:'endurance'}});
  assert.equal(speed.focus,'speed');
  assert.equal(endurance.focus,'endurance');
  assert.notDeepEqual(speed.sessions,endurance.sessions);
  for(const focus of ['speed','endurance'] as const){
    const profile={...a.profile,focus};
    const held=generateAdaptive({...a,profile,checkIns:[timed(today,{fatigue:1,pain:'worsening'})]});
    assert.equal(held.status,'hold');
    assert(held.sessions.every(s=>s.minutes===0));
    const unknown=generateAdaptive({...a,profile,runs:[]});
    assert(unknown.limitedByHistory);
    assert(unknown.sessions.every(s=>s.qualityMinutes===0));
    assert.equal(generateAdaptive({...a,profile}).sessions.find(s=>s.date===addDays(today,2))?.minutes,0);
  }
});

test('easy execution effort is assessed separately from matching and only with prior dated intent',()=>{
  const plan=timed(addDays(today,-1),{id:'p',date:today,kind:'easy',distanceM:10000,seconds:3600,avgHr:140,pace:360});
  const run=timed(today,{id:'r',date:today,distanceM:10000,seconds:3300,rpe:7,avgHr:160});
  const result=comparePlan([plan],[run])[0];
  assert.equal(result.status,'matched');
  assert.equal(result.delta?.durationS,-300);
  assert.deepEqual(result.intent,{status:'harder-than-planned',reasons:['high-rpe']});
  assert.equal(comparePlan([plan],[{...run,perceivedActual:'hard',rpe:4}])[0].intent?.status,'harder-than-planned');
  assert.equal(comparePlan([plan],[{...run,perceivedActual:'easy',rpe:3}])[0].intent?.status,'no-clear-overrun');
  assert.deepEqual(comparePlan([plan],[{...run,hard:true,rpe:undefined}])[0].intent,
    {status:'insufficient-evidence',reasons:['missing-effort-evidence']});
  assert.deepEqual(comparePlan([{...plan,knownAt:ts(today)}],[run])[0].intent,
    {status:'insufficient-evidence',reasons:['plan-not-known-before-run']});
  assert.equal(comparePlan([{...plan,kind:'tempo'}],[run])[0].intent,undefined);
  assert.equal(comparePlan([plan],[run,{...run,id:'r2'}])[0].intent,undefined);
  assert.equal(comparePlan([plan,{...plan,id:'p2'}],[run])[0].intent,undefined);
});

test('reported break caps proposals to spaced easy sessions without raising volume',()=>{
  const base=fixture({profile:timed('2026-07-01',{age:35,experienceMonths:32,method:'pyramidal',minutesByDay:[90,90,90,90,90,90,90],pastInjury:false})});
  const result=generateAdaptive({...base,checkIns:[timed(today,{fatigue:1,pain:'none',breakDays:9})]});
  assert.equal(result.status,'reduced');
  assert.equal(result.returnEvidence?.confirmed?.days,9);
  const runs=result.sessions.filter(s=>s.minutes>0);
  assert(runs.length>0&&runs.length<=2);
  assert(runs.every(s=>s.kind==='easy'&&s.qualityMinutes===0&&s.minutes<=39));
  if(runs.length===2)assert(Date.parse(runs[1].date)-Date.parse(runs[0].date)>=2*86400000);
  assert(runs.reduce((a,s)=>a+s.minutes,0)<=generateAdaptive(base).sessions.reduce((a,s)=>a+s.minutes,0));
  assert.equal(result.sessions.find(s=>s.date===today)?.minutes,0,'avoid the day after a logged run');
});
test('reported break does not invent a baseline or lift another safety hold',()=>{
  const beginner=fixture({runs:[],checkIns:[timed(today,{fatigue:1,pain:'none',breakDays:9})]});
  beginner.profile.experienceMonths=1;
  const noBaseline=generateAdaptive(beginner);
  assert(noBaseline.reasons.includes('break-no-load-baseline'));
  assert(noBaseline.sessions.every(s=>s.minutes===0));
  const injury=generateAdaptive(fixture({checkIns:[timed(today,{fatigue:1,pain:'gait',breakDays:9})]}));
  assert(injury.reasons.includes('pain-hold'));
  assert(injury.sessions.every(s=>s.minutes===0));
  const stale=generateAdaptive(fixture({checkIns:[timed(addDays(today,-3),{fatigue:1,pain:'none',breakDays:10})]}));
  assert(stale.reasons.includes('break-checkin'));
});
test('missing history and future check-ins cannot start a break-return restriction',()=>{
  const base=fixture();
  const events=[...base.checkIns,timed(addDays(today,1),{fatigue:1,pain:'none',breakDays:14})] as Input['checkIns'];
  assert.equal(generateAdaptive({...base,checkIns:events}).status,generateAdaptive(base).status);
  const sparse=generateAdaptive({...base,runs:base.runs.filter(r=>r.date<=addDays(today,-10)),checkIns:base.checkIns});
  assert.equal(sparse.returnEvidence?.noRecentLogs,true);
  assert.equal(sparse.returnEvidence?.confirmed,null);
  assert(!sparse.reasons.includes('reported-break-return'));
});

test('completed questionnaire differentiates four sparse-history starts without intensity',()=>{
  const base=fixture({runs:[],goal:undefined});
  const f=(answer:NonNullable<Input['initialBackground']>['answer'])=>
    generateAdaptive({...base,initialBackground:timed(today,{answer})}).sessions.filter(s=>s.minutes>0);
  const a=f({pattern:'regular',daysPerWeek:5,months:36}), b=f({pattern:'occasional',daysPerWeek:1}),
    c=f({pattern:'returning',breakWeeks:12,oldWeeklyKm:70}),d=f({pattern:'starting',activeMinutes:15});
  assert.deepEqual(a,[]);
  assert.deepEqual(b.map(s=>[s.kind,s.minutes]),[['run_walk',12]]);
  assert.deepEqual(c.map(s=>[s.kind,s.minutes]),[['run_walk',12],['run_walk',12]]);
  assert.deepEqual(d.map(s=>[s.kind,s.minutes]),[['run_walk',15],['run_walk',15]]);
  assert(d.every(s=>s.steps?.some(t=>t.kind==='jog')&&s.steps.reduce((n,t)=>n+t.minutes,0)===s.minutes));
  for(const s of [...a,...b,...c,...d])assert(s.qualityMinutes===0&&!s.pace&&!s.hr);
});
test('completed log baseline, safety, and cutoff have priority over declared background',()=>{
  const bg=timed(today,{answer:{pattern:'starting' as const,activeMinutes:10}});
  const base=fixture();
  assert.deepEqual(generateAdaptive({...base,initialBackground:bg}),generateAdaptive(base));
  const sparse=fixture({runs:[],goal:undefined,initialBackground:bg});
  assert(generateAdaptive({...sparse,checkIns:[]}).sessions.every(s=>s.minutes===0));
  assert(generateAdaptive({...sparse,checkIns:[timed(today,{fatigue:1,pain:'urgent'})]}).reasons.includes('urgent-symptoms'));
  assert(generateAdaptive({...sparse,checkIns:[timed(today,{fatigue:4,pain:'none'})]}).sessions.every(s=>s.minutes===0));
  assert(generateAdaptive({...sparse,reducedDays:['2027-01-12']}).sessions.every(s=>s.date!=='2027-01-12'||s.minutes===0));
  assert(generateAdaptive({...sparse,initialBackground:timed(addDays(today,1),{answer:bg.answer})}).sessions.every(s=>s.minutes===0));
  assert(generateAdaptive({...sparse,initialBackground:timed(addDays(today,-14),{answer:bg.answer})}).reasons.includes('initial-background-stale'));
  assert(generateAdaptive({...sparse,initialBackground:timed(today,{answer:{pattern:'starting',activeMinutes:5}})}).reasons.includes('initial-low-capacity'));
});

test('regular runner gets a measured-in-minutes week from completed current answers, not a 15-minute default',()=>{
  const base=fixture({runs:[],goal:undefined,
    profile:timed('2026-07-01',{age:35,experienceMonths:32,method:'pyramidal',minutesByDay:[0,65,0,65,0,0,65],runWeekdays:[1,3,6],sessionsPerWeekOptions:[3],pastInjury:false}),
    initialBackground:timed(today,{answer:{pattern:'regular',daysPerWeek:4,typicalMinutes:60,months:24}})});
  const plan=generateAdaptive(base);
  assert.equal(plan.sessions.length,7);
  assert.equal(plan.stats.priorWeeklyMinutes,null);
  assert.deepEqual(plan.sessions.filter(s=>s.minutes>0).map(s=>[s.date,s.minutes]),[['2027-01-12',60],['2027-01-14',60],['2027-01-17',60]]);
  assert(plan.sessions.every(s=>s.qualityMinutes===0&&!s.pace&&!s.hr));
  const reduced=generateAdaptive({...base,blockedDays:['2027-01-14']});
  assert.equal(reduced.sessions.find(s=>s.date==='2027-01-14')?.minutes,0);
  assert.equal(generateAdaptive({...base,checkIns:[timed(today,{fatigue:1,pain:'worsening'})]}).sessions.filter(s=>s.minutes>0).length,0);
});
