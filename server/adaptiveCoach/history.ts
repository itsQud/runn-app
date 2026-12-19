import { addDays } from '../analytics/dates.ts';
import { generateAdaptive, known, type Input, type Plan, type Run, type Timed, type Wellness } from './engine.ts';

export const HISTORY_POLICY_VERSION = 'history-0.2.0';
export const ACTIVITY_LOOKBACK = 365;
const MAX_WINDOW_DAYS=31;
const MAX_PAGES_PER_SCOPE=100;
const MAX_PAGE_COUNT = 25;
const MAX_ITEMS_PER_PAGE = 250;
export type Scope = 'activity-history' | 'recovery-history';
type IsoDay = string;
export type Range = { from: IsoDay; to: IsoDay };
export const historyRange = (today: IsoDay, days=ACTIVITY_LOOKBACK): Range =>
  ({from:addDays(today,-days),to:addDays(today,-1)});

export type HistoryGrant = Readonly<{
  runnerId: string; connectorId: string; providerSubject: string; generation: string;
  grantedAt: string; validUntil?: string; scopes: readonly Scope[];
  // Earliest complete local day explicitly authorized by provider/contract, independent by scope.
  earliestByScope: Readonly<Partial<Record<Scope,IsoDay>>>;
}>;
export type ImportedRun = { sessionKey: string; recordKind:'performed'|'scheduled'|'demo'|'unknown'; sport: 'run'|'trail-run'|'treadmill'|'other'; localDate: IsoDay; endedAt: string;
  movingSeconds?: number; meters?: number; avgBpm?: number; hard?: boolean };
export type ImportedRecovery = { sampleKey: string; metricContext: string; localDate: IsoDay; measuredAt: string;
  sleepSeconds?: number; restingBpm?: number; hrvMs?: number };
export type HistoryItem = ImportedRun | ImportedRecovery;
export type ProviderPage = Readonly<{
  providerSubject: string; from: IsoDay; to: IsoDay; items: readonly HistoryItem[]; cursor?: string;
  // Explicit guarantee for this requested scope AND date range, not simply page size/no next token.
  wholeRangeCovered: boolean;
}>;
export interface TrustedHistoryAdapter {
  connectorId: string;
  // Supplied by server-owned contract registry only; never from frontend, customer or provider payload.
  permittedScopes: ReadonlySet<Scope>;
  maxWindowDays?: number;
  // Use only the authorized completed activity-reading endpoint; no training plans, schedule or device writes.
  fetchPage(grant: HistoryGrant, scope: Scope, range: Range, cursor?: string): Promise<ProviderPage>;
}
export type RangeOutcome = { scope:Scope; range:Range; state:'complete'|'partial'|'error'|'not-authorized'; received:number };
export type HistorySnapshot = {
  runnerId:string; connectorId:string; providerSubject:string; generation:string;
  recordedAt:string; policyVersion:string; runs:Timed<Run>[]; wellness:Timed<Wellness>[]; outcomes:RangeOutcome[];
};
export interface HistoryStore {
  // Synthetic implementations may keep data in RAM. Real stores must bind write transaction to grant
  // generation/vitality and prevent delayed async jobs from committing after disconnect or ownership changes.
  findGrant(runnerId:string):Promise<HistoryGrant|null>;
  commitIfCurrent(grant:HistoryGrant, snapshot:HistorySnapshot):Promise<boolean>;
}
const dayOK=(d:unknown):d is IsoDay=>{
  if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
  const n=Date.parse(d);
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===d;
};
const epoch=(d:unknown)=>typeof d==='string'&&dayOK(d.slice(0,10))&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.test(d)?Date.parse(d):Number.NaN;
const inside=(d:IsoDay,r:Range)=>dayOK(d)&&d>=r.from&&d<=r.to;
const clean=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max?n:undefined;
const nonEmpty=(x:unknown)=>typeof x==='string'&&x.trim().length>0&&x.length<=180;

function compareGrant(grant:HistoryGrant,rid:string,now:string){
  const n=epoch(now), started=epoch(grant.grantedAt), ends=grant.validUntil?epoch(grant.validUntil):Infinity;
  return grant.runnerId===rid&&nonEmpty(grant.providerSubject)&&nonEmpty(grant.generation)&&nonEmpty(grant.connectorId)
    && started<=n&&n<ends;
}
function normalize(scope:Scope,items:readonly HistoryItem[],range:Range,connectorId:string,knownAt:string){
  const runs=new Map<string,Timed<Run>>();
  const wellness=new Map<string,Timed<Wellness>>();
  let invalid=0;
  for(const record of items){
    if(!record||typeof record!=='object'||!inside(record.localDate,range)){invalid++;continue;}
    if(scope==='activity-history'){
      const v=record as ImportedRun;
      if(v.recordKind==='scheduled'||v.recordKind==='demo')continue;
      if(v.recordKind!=='performed'){invalid++;continue;}
      if(!['run','trail-run','treadmill','other'].includes(v.sport)||!nonEmpty(v.sessionKey)||!(epoch(v.endedAt)<=epoch(knownAt))){invalid++;continue;}
      if(v.sport==='other')continue;
      const seconds=clean(v.movingSeconds,1,18*3600),distanceM=clean(v.meters,1,200000),avgHr=clean(v.avgBpm,40,240);
      // Stable provider-owned key, one selected source per owner. A duplicate page must not add minutes.
      const id=connectorId+':'+v.sessionKey;
      const item={id,date:v.localDate,happenedAt:new Date(epoch(v.endedAt)).toISOString(),knownAt,seconds,distanceM,avgHr,hard:typeof v.hard==='boolean'?v.hard:undefined,sources:[connectorId]};
      const previous=runs.get(id);
      // Conflicting records do not become silently complete or partially combined with a different measurement.
      if(previous&&JSON.stringify(item)!==JSON.stringify(previous)){invalid++;continue;}
      runs.set(id,item);
    }else{
      const v=record as ImportedRecovery;
      if(!nonEmpty(v.sampleKey)||!nonEmpty(v.metricContext)||!(epoch(v.measuredAt)<=epoch(knownAt))){invalid++;continue;}
      const sleepS=clean(v.sleepSeconds,3600,20*3600),restingHr=clean(v.restingBpm,25,130),hrvMs=clean(v.hrvMs,1,300);
      if(sleepS==null&&restingHr==null&&hrvMs==null){invalid++;continue;}
      const key=connectorId+':'+v.sampleKey, source=connectorId+':'+v.metricContext;
      const item={source,date:v.localDate,happenedAt:new Date(epoch(v.measuredAt)).toISOString(),knownAt,sleepS,restingHr,hrvMs};
      const previous=wellness.get(key);
      if(previous&&JSON.stringify(item)!==JSON.stringify(previous)){invalid++;continue;}
      wellness.set(key,item);
    }
  }
  return {runs:[...runs.values()],wellness:[...wellness.values()],invalid};
}
async function scan(a:TrustedHistoryAdapter,g:HistoryGrant,scope:Scope,range:Range,budget:{remaining:number},clock:()=>string){
  const items:HistoryItem[]=[];
  if(!a.permittedScopes.has(scope)||!g.scopes.includes(scope))
    return {state:'not-authorized' as const,items};
  const seen=new Set<string>();
  let cursor:string|undefined;
  try {
    for(let i=0;i<MAX_PAGE_COUNT;i++){
      if(!compareGrant(g,g.runnerId,clock()))return {state:'not-authorized' as const,items:[]};
      if(budget.remaining<=0)return {state:'partial' as const,items};
      budget.remaining--;
      const p=await a.fetchPage(g,scope,range,cursor);
      if(p.providerSubject!==g.providerSubject)return {state:'identity-error' as const,items:[]};
      if(p.from!==range.from||p.to!==range.to||!Array.isArray(p.items)||p.items.length>MAX_ITEMS_PER_PAGE)
        return {state:'error' as const,items:[]};
      items.push(...p.items);
      if(p.cursor===undefined)return {state:p.wholeRangeCovered===true?'complete' as const:'partial' as const,items};
      if(!nonEmpty(p.cursor)||seen.has(p.cursor))return {state:'partial' as const,items};
      seen.add(p.cursor);cursor=p.cursor;
    }
  } catch {
    // Do not retain response or exception details (could include account/device identifiers or tokens).
    return {state:'error' as const,items:[]};
  }
  return {state:'partial' as const,items};
}
export function normalizeHistoryStatus(outcomes:RangeOutcome[]){
  const activity=outcomes.filter(x=>x.scope==='activity-history');
  if(!activity.some(x=>x.state!=='not-authorized'))return 'unavailable' as const;
  if(activity.every(x=>x.state==='complete'))return 'history-received' as const;
  return activity.some(x=>x.state==='partial'||x.state==='complete')?'history-partial' as const:'sync-error' as const;
}
const outcome=(scope:Scope,range:Range,state:RangeOutcome['state'],received=0):RangeOutcome=>({scope,range,state,received});

async function collectScope(
  a:TrustedHistoryAdapter,g:HistoryGrant,scope:Scope,target:Range,clock:()=>string,
){
  const earliest=g.earliestByScope?.[scope];
  if(!a.permittedScopes.has(scope)||!g.scopes.includes(scope)||!dayOK(earliest)||earliest>target.to)
    return [{outcome:outcome(scope,target,'not-authorized'),items:[]}];
  const from=earliest>target.from?earliest:target.from;
  const maxDays=a.maxWindowDays??MAX_WINDOW_DAYS;
  if(!Number.isInteger(maxDays)||maxDays<1)return [{outcome:outcome(scope,target,'error'),items:[]}];
  const days=Math.min(maxDays,MAX_WINDOW_DAYS);
  const chunks:{outcome:RangeOutcome;items:HistoryItem[]}[]=[];
  const budget={remaining:MAX_PAGES_PER_SCOPE};
  let to=target.to;
  while(to>=from){
    if(budget.remaining<=0){chunks.push({outcome:outcome(scope,{from,to},'partial'),items:[]});break;}
    const candidate=addDays(to,1-days);
    const range={from:candidate>from?candidate:from,to};
    const r=await scan(a,g,scope,range,budget,clock);
    if(r.state==='identity-error')return [{outcome:outcome(scope,target,'error'),items:[]}];
    chunks.push({outcome:outcome(scope,range,r.state,r.items.length),items:r.items});
    // Exactly disjoint, closed-date windows; recent windows are collected first.
    to=addDays(range.from,-1);
  }
  if(from>target.from)chunks.push({outcome:outcome(scope,{from:target.from,to:addDays(from,-1)},'not-authorized'),items:[]});
  return chunks;
}

// Gateway seam for an approved read-only provider callback or worker. No live adapter is registered.
export async function collectOwnerHistory(
  store:HistoryStore, adapter:TrustedHistoryAdapter, runnerId:string, today:IsoDay, clock:()=>string,
):Promise<HistorySnapshot|null>{
  const grant=await store.findGrant(runnerId);
  if(!grant||grant.connectorId!==adapter.connectorId||!dayOK(today)||!compareGrant(grant,runnerId,clock())||
     !grant.scopes.includes('activity-history')||!adapter.permittedScopes.has('activity-history'))return null;
  const scopes=['activity-history','recovery-history'] as const;
  const ranges=[historyRange(today),historyRange(today,35)] as const;
  const imports=(await Promise.all(scopes.map((s,i)=>collectScope(adapter,grant,s,ranges[i],clock)))).flat();
  const recordedAt=clock();
  if(!compareGrant(grant,runnerId,recordedAt))return null;
  const outcomes:RangeOutcome[]=[];
  const runRows=new Map<string,Timed<Run>>();
  const wellness:Timed<Wellness>[]=[];
  const conflicts=new Set<string>();
  const conflictingRunIds=new Set<string>();
  for(const entry of imports){
    const o={...entry.outcome};
    const data=normalize(o.scope,entry.items,o.range,adapter.connectorId,recordedAt);
    for(const run of data.runs){
      const previous=runRows.get(run.id);
      if(previous&&JSON.stringify(run)!==JSON.stringify(previous)){conflicts.add(previous.date);conflicts.add(run.date);conflictingRunIds.add(run.id);continue;}
      runRows.set(run.id,run);
    }
    wellness.push(...data.wellness);
    if(o.state==='complete'&&data.invalid>0)o.state='partial';
    outcomes.push(o);
  }
  // An ID appearing on different dates is uncertain. Exclude both records and invalidate affected coverage.
  for(const id of conflictingRunIds)runRows.delete(id);
  for(const o of outcomes)if(o.scope==='activity-history'&&o.state==='complete'&&[...conflicts].some(d=>inside(d,o.range)))o.state='partial';
  const result:HistorySnapshot={
    runnerId,connectorId:adapter.connectorId,providerSubject:grant.providerSubject,generation:grant.generation,
    recordedAt,policyVersion:HISTORY_POLICY_VERSION,runs:[...runRows.values()],wellness,outcomes,
  };
  return await store.commitIfCurrent(grant,result)?result:null;
}

export type ActivityEvidence = {
  from:IsoDay;to:IsoDay; coverage:'complete'|'partial'|'unavailable'; loggedRuns:number;
  observedMinutes:number|null; missingMinutes:number;
};
const overlaps=(a:Range,b:Range)=>a.from<=b.to&&b.from<=a.to;
function coveredRanges(xs:RangeOutcome[],r:Range){
  let next=r.from;
  for(const x of xs.filter(x=>x.state==='complete'&&overlaps(x.range,r)).sort((a,b)=>a.range.from.localeCompare(b.range.from))){
    if(x.range.from>next)return false;
    if(x.range.to>=r.to)return true;
    if(x.range.to>=next)next=addDays(x.range.to,1);
  }
  return false;
}
export function assessHistory(s:HistorySnapshot|null,today:IsoDay,asOf:string,chosenRecoveryContext?:string){
  const valid=s!=null&&epoch(s.recordedAt)<=epoch(asOf);
  const activities=valid?s.runs.filter(r=>known(r,asOf)):[];
  const outcomes=valid?s.outcomes:[];
  const activity=outcomes.filter(x=>x.scope==='activity-history');
  const scope=(days:number):ActivityEvidence=>{
    const range=historyRange(today,days);
    const included=activities.filter(r=>inside(r.date,range));
    const withTime=included.filter(r=>r.seconds!=null);
    const coverage=coveredRanges(activity,range)?'complete'
      :activity.some(x=>overlaps(x.range,range)&&(x.state==='partial'||x.state==='complete'))?'partial':'unavailable';
    return {...range,coverage,loggedRuns:included.length,missingMinutes:included.length-withTime.length,
      observedMinutes:withTime.length?Math.round(withTime.reduce((acc,r)=>acc+r.seconds!,0)/60):coverage==='complete'&&!included.length?0:null};
  };
  const last7=scope(7),last30=scope(30),last84=scope(84),last365=scope(365);
  const recent=historyRange(today,30);
  const long=activities.filter(r=>inside(r.date,recent));
  const longestRecordedDistanceM=long.some(x=>x.distanceM!=null)?Math.max(...long.map(x=>x.distanceM??0)):null;
  const longestRecordedSeconds=long.some(x=>x.seconds!=null)?Math.max(...long.map(x=>x.seconds??0)):null;
  const rolling28=Array.from({length:4},(_,i)=>{
    const to=addDays(today,-1-7*i),from=addDays(to,-6);
    const r={from,to};const values=activities.filter(a=>inside(a.date,r));
    const complete=coveredRanges(activity,r)&&values.every(v=>v.seconds!=null);
    return {from,to,minutes:complete?values.reduce((m,v)=>m+v.seconds!/60,0):null,runs:values.length};
  });
  const sufficientLoad=last30.coverage==='complete'&&last30.missingMinutes===0&&
    rolling28.filter(w=>w.runs>=2&&w.minutes!==null).length>=3&&rolling28[0].runs>=2;
  const recovery=outcomes.filter(x=>x.scope==='recovery-history');
  const recoveryRows=valid?s.wellness.filter(w=>known(w,asOf)&&inside(w.date,historyRange(today,35))):[];
  // Explicit selected source/context wins. Otherwise only use the single unambiguous context.
  const contexts=[...new Set(recoveryRows.map(r=>r.source))];
  const context=chosenRecoveryContext??(contexts.length===1?contexts[0]:undefined);
  const sourceRows=recoveryRows.filter(r=>r.source===context);
  // One latest available sample per night. Exclude all 7 assessment nights from the 28-night reference.
  const perDay=[...new Map(sourceRows.sort((a,b)=>a.happenedAt.localeCompare(b.happenedAt)).map(r=>[r.date,r])).values()];
  const signal=perDay.find(r=>r.date===addDays(today,-1));
  const assessmentStart=addDays(today,-7);
  const reference=signal?perDay.filter(r=>r.date<assessmentStart&&r.date>=addDays(assessmentStart,-28)):[];
  const metrics={hrvMs:reference.filter(r=>r.hrvMs!=null).length,restingHr:reference.filter(r=>r.restingHr!=null).length,sleepS:reference.filter(r=>r.sleepS!=null).length};
  const recoveryReference=coveredRanges(recovery,historyRange(today,35))&&signal!=null&&Object.values(metrics).some(n=>n>=14);
  return {
    policyVersion:HISTORY_POLICY_VERSION,last7,last30,last84,last365,rolling28,longestRecordedDistanceM,longestRecordedSeconds,
    recovery:{status:!context&&contexts.length>1?'mixed-context':recoveryReference?'comparable-reference':recovery.every(x=>x.state==='not-authorized')?'unavailable':'insufficient',
      referenceDays:reference.length,assessmentDays:perDay.filter(r=>r.date>=assessmentStart).length,metricDays:metrics},
    // Required data sufficiency, never an authorization to prescribe intensity or raise load.
    activityBaseline:sufficientLoad?'quantifiable':'conservative',
  };
}

// The single-source auto path never mixes provider and manual logs. Caller passes the authenticated owner's
// newest grant from the server store, never from a browser. Unavailable history is not treated as rest/no load.
export function planWithAuthorizedHistory(
  input:Omit<Input,'runs'|'wellness'>,
  owner:string, grant:HistoryGrant|null, snapshot:HistorySnapshot|null, recoveryContext?:string,
){
  const valid=grant!=null&&snapshot!=null&&compareGrant(grant,owner,input.asOf)&&grant.scopes.includes('activity-history')&&
    grant.runnerId===snapshot.runnerId&&grant.connectorId===snapshot.connectorId&&grant.providerSubject===snapshot.providerSubject&&
    grant.generation===snapshot.generation&&epoch(snapshot.recordedAt)<=epoch(input.asOf)&&snapshot.policyVersion===HISTORY_POLICY_VERSION;
  const scoped=valid?snapshot:null;
  const evidence=assessHistory(scoped,input.date,input.asOf,recoveryContext);
  const scopeRecovery=valid&&grant.scopes.includes('recovery-history')&&evidence.recovery.status==='comparable-reference';
  const receipts=scopeRecovery?scoped!.wellness.filter(r=>known(r,input.asOf)):[];
  const contexts=[...new Set(receipts.map(r=>r.source))];
  const context=recoveryContext??(contexts.length===1?contexts[0]:undefined);
  const wellness=receipts.filter(r=>r.source===context&&(r.date<addDays(input.date,-7)||r.date===addDays(input.date,-1)));
  const plan=generateAdaptive({...input,runs:scoped?.runs??[],wellness});
  // Assessment insufficiency cannot become generic run-walk or allow an increase when
  // a connected athlete may already have substantial activity that has not synced.
  if(evidence.activityBaseline==='conservative'){
    const held:Plan={...plan,status:'hold',reasons:[...plan.reasons,'automatic-history-incomplete'],
      sessions:plan.sessions.map(s=>({date:s.date,kind:'rest',minutes:0,qualityMinutes:0}))};
    return {evidence,plan:held};
  }
  return {evidence,plan};
}

export const PILOT_AUTO_HISTORY_STATUS = Object.freeze({status:'unavailable',required:'authorized-provider' as const,
  policyVersion:HISTORY_POLICY_VERSION,targetCompletedRunDays:ACTIVITY_LOOKBACK,direction:'read-only' as const});

