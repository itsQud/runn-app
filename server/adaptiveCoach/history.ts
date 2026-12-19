import { addDays } from '../analytics/dates.ts';
import { generateAdaptive, known, type Input, type Plan, type Run, type Timed, type Wellness } from './engine.ts';

export const HISTORY_POLICY_VERSION = 'history-0.1.0';
export const ACTIVITY_LOOKBACK = 84;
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
}>;
export type ImportedRun = { sessionKey: string; sport: 'run'|'trail-run'|'treadmill'|'other'; localDate: IsoDay; endedAt: string;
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
async function scan(a:TrustedHistoryAdapter,g:HistoryGrant,scope:Scope,range:Range){
  const items:HistoryItem[]=[];
  if(!a.permittedScopes.has(scope)||!g.scopes.includes(scope))
    return {state:'not-authorized' as const,items};
  const seen=new Set<string>();
  let cursor:string|undefined;
  try {
    for(let i=0;i<MAX_PAGE_COUNT;i++){
      const p=await a.fetchPage(g,scope,range,cursor);
      if(p.providerSubject!==g.providerSubject||p.from!==range.from||p.to!==range.to||!Array.isArray(p.items)||p.items.length>MAX_ITEMS_PER_PAGE)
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
  if(!outcomes.length)return 'unavailable' as const;
  const a=outcomes.find(x=>x.scope==='activity-history');
  if(!a||a.state==='not-authorized')return 'unavailable' as const;
  return a.state==='complete'?'history-received' as const:a.state==='error'?'sync-error' as const:'history-partial' as const;
}

// A gateway seam for an approved provider callback or worker. No live adapter is registered in the pilot.
export async function collectOwnerHistory(
  store:HistoryStore, adapter:TrustedHistoryAdapter, runnerId:string, today:IsoDay, clock:()=>string,
):Promise<HistorySnapshot|null>{
  const grant=await store.findGrant(runnerId);
  if(!grant||grant.connectorId!==adapter.connectorId||!dayOK(today)||!compareGrant(grant,runnerId,clock())||
     !grant.scopes.includes('activity-history')||!adapter.permittedScopes.has('activity-history'))return null;
  const activityRange=historyRange(today);
  const recoveryRange=historyRange(today,35); // latest 7 closed nights plus the preceding 28-night reference
  const scopes=['activity-history','recovery-history'] as const;
  const ranges=[activityRange,recoveryRange] as const;
  const imports=await Promise.all(scopes.map((s,i)=>scan(adapter,grant,s,ranges[i])));
  const recordedAt=clock();
  if(!compareGrant(grant,runnerId,recordedAt))return null;
  const normalized=imports.map((r,i)=>{
    const data=normalize(scopes[i],r.items,ranges[i],adapter.connectorId,recordedAt);
    const state=r.state==='complete'&&data.invalid>0?'partial':r.state;
    return {outcome:{scope:scopes[i],range:ranges[i],state,received:r.items.length} satisfies RangeOutcome, data};
  });
  const result:HistorySnapshot={
    runnerId,connectorId:adapter.connectorId,providerSubject:grant.providerSubject,generation:grant.generation,
    recordedAt,policyVersion:HISTORY_POLICY_VERSION,runs:normalized[0].data.runs,wellness:normalized[1].data.wellness,
    outcomes:normalized.map(x=>x.outcome),
  };
  return await store.commitIfCurrent(grant,result)?result:null;
}

export type ActivityEvidence = {
  from:IsoDay;to:IsoDay; coverage:'complete'|'partial'|'unavailable'; loggedRuns:number;
  observedMinutes:number|null; missingMinutes:number;
};
const bounded=(a:Range,b:Range)=>a.from<=b.from&&a.to>=b.to;
export function assessHistory(s:HistorySnapshot|null,today:IsoDay,asOf:string,chosenRecoveryContext?:string){
  const valid=s!=null&&epoch(s.recordedAt)<=epoch(asOf);
  const activities=valid?s.runs.filter(r=>known(r,asOf)):[];
  const outcomes=valid?s.outcomes:[];
  const activity=outcomes.find(x=>x.scope==='activity-history');
  const scope=(days:number):ActivityEvidence=>{
    const range=historyRange(today,days);
    const included=activities.filter(r=>inside(r.date,range));
    const withTime=included.filter(r=>r.seconds!=null);
    const coverage=activity?.state==='complete'&&bounded(activity.range,range)?'complete'
      :activity&&(activity.state==='partial'||activity.state==='complete')?'partial':'unavailable';
    return {...range,coverage,loggedRuns:included.length,missingMinutes:included.length-withTime.length,
      observedMinutes:withTime.length?Math.round(withTime.reduce((acc,r)=>acc+r.seconds!,0)/60):coverage==='complete'&&!included.length?0:null};
  };
  const last7=scope(7),last30=scope(30),last84=scope(84);
  const recent=historyRange(today,30);
  const long=activities.filter(r=>inside(r.date,recent));
  const longestRecordedDistanceM=long.some(x=>x.distanceM!=null)?Math.max(...long.map(x=>x.distanceM??0)):null;
  const longestRecordedSeconds=long.some(x=>x.seconds!=null)?Math.max(...long.map(x=>x.seconds??0)):null;
  const rolling28=Array.from({length:4},(_,i)=>{
    const to=addDays(today,-1-7*i),from=addDays(to,-6);
    const r={from,to};const values=activities.filter(a=>inside(a.date,r));
    const complete=activity?.state==='complete'&&bounded(activity.range,r)&&values.every(v=>v.seconds!=null);
    return {from,to,minutes:complete?values.reduce((m,v)=>m+v.seconds!/60,0):null,runs:values.length};
  });
  const sufficientLoad=last30.coverage==='complete'&&last30.missingMinutes===0&&
    rolling28.filter(w=>w.runs>=2&&w.minutes!==null).length>=3&&rolling28[0].runs>=2;
  const recovery=outcomes.find(x=>x.scope==='recovery-history');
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
  const recoveryReference=recovery?.state==='complete'&&signal!=null&&Object.values(metrics).some(n=>n>=14);
  return {
    policyVersion:HISTORY_POLICY_VERSION,last7,last30,last84,rolling28,longestRecordedDistanceM,longestRecordedSeconds,
    recovery:{status:!context&&contexts.length>1?'mixed-context':recoveryReference?'comparable-reference':recovery?.state==='not-authorized'?'unavailable':'insufficient',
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
  policyVersion:HISTORY_POLICY_VERSION});

