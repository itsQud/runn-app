import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../analytics/dates.ts';
import { assessHistory, collectOwnerHistory, historyRange, normalizeHistoryStatus, planWithAuthorizedHistory,
  type HistoryGrant, type HistorySnapshot, type HistoryStore, type ImportedRecovery, type ImportedRun, type TrustedHistoryAdapter } from './history.ts';
const today='2027-01-11';
const now=today+'T12:00:00.000Z';
const clock=()=>now;
const owner='synthetic-runner';
const stamp=(d:string)=>d+'T08:00:00.000Z';
const day=(ago:number)=>addDays(today,-ago);
const mutation=(over:Partial<HistoryGrant>={}):HistoryGrant=>({runnerId:owner,connectorId:'synthetic-adapter',providerSubject:'synthetic-owner-subject',
  generation:'opt-in-v1',grantedAt:stamp('2026-10-01'),scopes:['activity-history','recovery-history'],earliestByScope:{'activity-history':day(365),'recovery-history':day(35)},...over});
function memory(initial:HistoryGrant|null){
  let grant=initial;
  let committed:HistorySnapshot|null=null;
  const store:HistoryStore={
    findGrant:async id=>grant?.runnerId===id?grant:null,
    commitIfCurrent:async(g,s)=>{if(!grant||grant!==g||grant.generation!==s.generation||grant.providerSubject!==s.providerSubject)return false;committed=s;return true;},
  };
  return {store,revoke:()=>{grant=null},result:()=>committed};
}
function runs():ImportedRun[]{
  return [1,3,7,9,13,16,19,21,24,29,60,300].map((ago,i)=>({
    sessionKey:'fixture-run-'+i,recordKind:'performed',sport:'run',localDate:day(ago),endedAt:stamp(day(ago)),
    movingSeconds:2400,meters:ago>=60?28000:7000,
  }));
}
function recovery():ImportedRecovery[]{
  return Array.from({length:25},(_,i)=>({sampleKey:'sleep-'+i,metricContext:'single-device/RMSSD/night',
    localDate:day(i+1),measuredAt:stamp(day(i+1)),hrvMs:49+i%10,restingBpm:51+i%3,sleepSeconds:25000}));
}
const within=<T extends {localDate:string}>(xs:T[],r:{from:string;to:string})=>xs.filter(x=>x.localDate>=r.from&&x.localDate<=r.to);
const adapter=(override:Partial<TrustedHistoryAdapter>={}):TrustedHistoryAdapter=>({
  connectorId:'synthetic-adapter',permittedScopes:new Set(['activity-history','recovery-history']),
  async fetchPage(g,scope,r,c){
    if(scope==='recovery-history')return {...r,providerSubject:g.providerSubject,items:within(recovery(),r),wholeRangeCovered:true};
    const values=within(runs(),r);
    if(values.length<5)return {...r,providerSubject:g.providerSubject,items:values,wholeRangeCovered:true};
    return {...r,providerSubject:g.providerSubject,items:c?values.slice(4):values.slice(0,5),cursor:c?undefined:'page-2',wholeRangeCovered:Boolean(c)};
  },...override
});
test('365-day owner connection imports once per ID; reports separate 7/30/84/365 and 28-day load',async()=>{
  const {store}=memory(mutation());
  const s=await collectOwnerHistory(store,adapter(),owner,today,clock);
  assert(s);assert.equal(s.runs.length,12);assert.equal(s.wellness.length,25);
  assert.equal(s.runs[0].knownAt,now);
  const x=assessHistory(s,today,now);
  assert.deepEqual(historyRange(today),{from:'2026-01-11',to:'2027-01-10'});
  assert.equal(x.last7.loggedRuns,3);assert.equal(x.last84.loggedRuns,11);assert.equal(x.last30.loggedRuns,10);assert.equal(x.last365.loggedRuns,12);assert.equal(x.last365.coverage,'complete');
  assert.equal(x.longestRecordedDistanceM,7000,'long run 60 days ago does not qualify as current');
  assert.equal(x.rolling28.length,4);assert(x.rolling28.every(w=>w.minutes!==null));
  assert.equal(x.activityBaseline,'quantifiable');
  assert.equal(x.recovery.status,'comparable-reference');
  assert.equal(x.recovery.referenceDays,18);
});
test('missing permission, stale/changed owner, and expired consent hard stop',async()=>{
  let reads=0;
  const a=adapter({permittedScopes:new Set()});a.fetchPage=async()=>{reads++;throw Error('must not fetch');};
  assert.equal(await collectOwnerHistory(memory(mutation()).store,a,owner,today,clock),null);
  assert.equal(await collectOwnerHistory(memory(mutation({scopes:['recovery-history']})).store,adapter(),owner,today,clock),null);
  assert.equal(await collectOwnerHistory(memory(mutation({runnerId:'someone-else'})).store,adapter(),owner,today,clock),null);
  assert.equal(await collectOwnerHistory(memory(mutation({validUntil:now})).store,adapter(),owner,today,clock),null);
  assert.equal(reads,0);
});
test('owner mismatch returns no rows; revocation blocks late commit',async()=>{
  const store=memory(mutation());
  const wrong=adapter({async fetchPage(_g,_s,r){return {...r,providerSubject:'other-subject',items:runs(),wholeRangeCovered:true};}});
  const snap=await collectOwnerHistory(store.store,wrong,owner,today,clock);
  assert(snap);assert.equal(snap.runs.length,0);assert.equal(normalizeHistoryStatus(snap.outcomes),'sync-error');
  const late=memory(mutation());
  const interrupted=adapter({async fetchPage(g,scope,r){late.revoke();return {...r,providerSubject:g.providerSubject,
    items:scope==='activity-history'?within(runs(),r):within(recovery(),r),wholeRangeCovered:true};}});
  assert.equal(await collectOwnerHistory(late.store,interrupted,owner,today,clock),null);
  assert.equal(late.result(),null);
});
test('truncated cursor loop and dubious measurements fail closed; missing is not zero',async()=>{
  const a=adapter({async fetchPage(g,scope,r){
    if(scope==='recovery-history'||r.to<day(7))return {...r,providerSubject:g.providerSubject,items:[],wholeRangeCovered:false};
    return {...r,providerSubject:g.providerSubject,items:[{...runs()[0],movingSeconds:undefined,avgBpm:999},{...runs()[1],localDate:'2027-02-31'}],cursor:'same-token',wholeRangeCovered:false};
  }});
  const snap=await collectOwnerHistory(memory(mutation()).store,a,owner,today,clock);
  assert(snap);assert.equal(snap.runs[0].seconds,undefined);assert.equal(snap.runs[0].avgHr,undefined);
  const x=assessHistory(snap,today,now);
  assert.equal(x.last30.coverage,'partial');assert.equal(x.last7.observedMinutes,null);assert.equal(x.activityBaseline,'conservative');
  assert(x.rolling28.every(x=>x.minutes===null));
});
test('no recorded run and partial/absent coverage are different from verified zero duration',async()=>{
  const s=await collectOwnerHistory(memory(mutation()).store,adapter({
    async fetchPage(g,_scope,r){return {...r,providerSubject:g.providerSubject,items:[],wholeRangeCovered:true};}
  }),owner,today,clock);
  assert(s);assert.equal(assessHistory(s,today,now).last7.observedMinutes,0);
  assert.equal(assessHistory(null,today,now).last7.observedMinutes,null);
  assert.equal(assessHistory(s,today,addDays(today,-1)+'T12:00:00.000Z').last7.loggedRuns,0);
  assert.equal(assessHistory(s,addDays(today,1),addDays(today,1)+'T12:00:00.000Z').last7.coverage,'partial');
});
test('different nightly HRV devices are not combined to create a comparable reference',async()=>{
  const a=adapter({async fetchPage(g,scope,r){const items=scope==='recovery-history'
    ?recovery().map((w,i)=>({...w,metricContext:i%2?'device B/SDNN/evening':'device A/RMSSD/morning'})):runs();
    return {...r,providerSubject:g.providerSubject,items:within<ImportedRun|ImportedRecovery>(items,r),wholeRangeCovered:true};}});
  const s=await collectOwnerHistory(memory(mutation()).store,a,owner,today,clock);
  assert(s);
  assert.equal(assessHistory(s,today,now).recovery.status,'mixed-context');
  assert.equal(assessHistory(s,today,now,'synthetic-adapter:device A/RMSSD/morning').recovery.status,'insufficient');
});


test('approved history can drive the same planner, while incomplete history or an invalid grant holds',async()=>{
  const grant=mutation();
  const firstDay=addDays(today,-75);
  const input={date:today,asOf:now,
    profile:{happenedAt:stamp(firstDay),knownAt:stamp(firstDay),age:36,experienceMonths:24,method:'pyramidal' as const,pastInjury:false,minutesByDay:[0,70,0,70,0,0,80]},
    goal:{date:addDays(today,35),distanceM:10000,happenedAt:stamp(firstDay),knownAt:stamp(firstDay)},
    checkIns:[{fatigue:1,pain:'none' as const,happenedAt:stamp(today),knownAt:stamp(today)}]};
  const s=await collectOwnerHistory(memory(grant).store,adapter(),owner,today,clock);
  assert(s);assert(s.runs.every(r=>r.knownAt===now&&r.happenedAt<r.knownAt));
  const usable=planWithAuthorizedHistory(input,owner,grant,s);
  assert.equal(usable.evidence.activityBaseline,'quantifiable');
  assert(usable.plan.sessions.some(r=>r.kind!=='rest'));
  const partial={...s,outcomes:s.outcomes.map(r=>({...r,state:'partial' as const}))};
  for(const candidate of [planWithAuthorizedHistory(input,owner,grant,partial),planWithAuthorizedHistory(input,owner,mutation({generation:'revoke-rotate'}),s),planWithAuthorizedHistory(input,owner,grant,null)]){
    assert.equal(candidate.plan.status,'hold');
    assert(candidate.plan.sessions.every(r=>r.kind==='rest'&&r.minutes===0));
  }
});

test('provider authorization can make the year partial without undermining complete recent load',async()=>{
  const recorded:{scope:string;from:string;to:string}[]=[];
  const one=mutation({scopes:['activity-history'],earliestByScope:{'activity-history':day(60)}});
  const base=adapter({maxWindowDays:15});
  const limited=adapter({maxWindowDays:15,async fetchPage(g,scope,r,c){
    recorded.push({scope,...r});return base.fetchPage(g,scope,r,c);
  }});
  const s=await collectOwnerHistory(memory(one).store,limited,owner,today,clock);
  assert(s);assert(recorded.length>=4);
  assert(recorded.every(r=>r.scope==='activity-history'&&r.from>=day(60)));
  assert(recorded.every(r=>(Date.parse(r.to)-Date.parse(r.from))/86400000<15));
  const result=assessHistory(s,today,now);
  assert.equal(result.last30.coverage,'complete');
  assert.equal(result.last84.coverage,'partial');
  assert.equal(result.last365.coverage,'partial');
  assert.equal(result.activityBaseline,'quantifiable');
  assert.equal(result.recovery.status,'unavailable');
  assert.equal(normalizeHistoryStatus(s.outcomes),'history-partial');
});
test('absent limit means not-authorized; no guessing a full period or calling a scope',async()=>{
  const base=adapter({async fetchPage(){throw Error('must not fetch');}});
  const snap=await collectOwnerHistory(memory(mutation({earliestByScope:{}})).store,base,owner,today,clock);
  assert(snap);assert.equal(snap.runs.length,0);
  assert(snap.outcomes.every(x=>x.state==='not-authorized'));
  assert.equal(normalizeHistoryStatus(snap.outcomes),'unavailable');
});
test('older page failure does not invalidate confirmed recent chunks; recent failure holds',async()=>{
  const a=adapter({async fetchPage(g,scope,r){
    if(scope==='activity-history'&&r.to<day(150))throw Error('old page unavailable');
    return {...r,providerSubject:g.providerSubject,items:scope==='activity-history'?within(runs(),r):within(recovery(),r),wholeRangeCovered:true};
  }});
  const snap=await collectOwnerHistory(memory(mutation()).store,a,owner,today,clock);
  assert(snap);const x=assessHistory(snap,today,now);
  assert.equal(x.last365.coverage,'partial');assert.equal(x.last30.coverage,'complete');assert.equal(x.activityBaseline,'quantifiable');
  const recentFail={...snap,outcomes:snap.outcomes.map(o=>o.scope==='activity-history'&&o.range.to===day(1)?{...o,state:'error' as const}:o)};
  assert.equal(assessHistory(recentFail,today,now).activityBaseline,'conservative');
});

test('only completed real running is retained; unknown records keep coverage uncertain',async()=>{
  const mock=adapter({async fetchPage(g,scope,r){
    const baseline=runs();
    const x=baseline[0];
    const records:ImportedRun[]=[...baseline,{...x,sessionKey:'plan',recordKind:'scheduled'},
      {...x,sessionKey:'demo',recordKind:'demo'},{...x,sessionKey:'cycling',sport:'other'},
      {...x,sessionKey:'unknown',recordKind:'unknown'}];
    return {...r,providerSubject:g.providerSubject,items:scope==='activity-history'?within(records,r):within(recovery(),r),wholeRangeCovered:true};
  }});
  const snap=await collectOwnerHistory(memory(mutation()).store,mock,owner,today,clock);
  assert(snap);assert.equal(snap.runs.length,runs().length);
  assert.equal(assessHistory(snap,today,now).last7.coverage,'partial');
  assert.equal(assessHistory(snap,today,now).activityBaseline,'conservative');
});
