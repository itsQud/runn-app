import test from 'node:test';
import type { DecisionObservation } from './decisionObservations.ts';
import type { racePreparationEvidence } from './racePreparation.ts';
import type { athleteEvidence } from './athleteEvidence.ts';
import { PILOT_AUTO_HISTORY_STATUS } from './history.ts';
import assert from 'node:assert/strict';
import express, { type ErrorRequestHandler } from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { authRouter } from '../routes/auth.ts';
import { onboardingRouter } from '../routes/onboarding.ts';
import { runnersRouter } from '../routes/runners.ts';
import { aiCoachRouter } from '../routes/aiCoach.ts';
import { adaptiveCoachRouter } from '../routes/adaptiveCoach.ts';
import { addDays, todayLocal } from '../analytics/dates.ts';
import { get, run } from '../db.ts';
import { HttpError } from '../auth.ts';

type TestResponse = { user?: {id:string;adaptiveCoachPilot?:boolean}; inserted?:number; recorded?:number; profile?:unknown;
  historySources?:{lookbackDays:number;ownerRecordedRuns:number;importedProviderRuns:number;excludedUnverifiedRunRows:number;excludedDemoRunRows:number};
  racePreparation?:ReturnType<typeof racePreparationEvidence>|null;
  macrocycle?:{goal:{date:string;distanceM:number};weeklyStatus:string}|null;
  plan?:{status:string;phase:string;reasons:string[];basis?:{questionnaire:boolean;recordedRuns:number};stats:{runs:number}}; comparison?:{delta:{distanceM:number;avgHr:number;intervalDurationS:number[]}}[] };
const bodyOf=async(r:Response)=>await r.json() as TestResponse;

test('adaptive coach HTTP contract: consent, manual logs, recovery, visibility, unlink and deletion',async()=>{
  assert.equal(process.env.RUNN_DB,':memory:','test must use only ephemeral synthetic data');
  const app=express();
  app.use(express.json(),authRouter,adaptiveCoachRouter);
  const errors:ErrorRequestHandler=(e,_req,res,_next)=>{void _next;res.status(e instanceof HttpError?e.status:500).json({error:e.message});};
  app.use(errors);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const flag='RUNN_ADAPTIVE_COACH_PILOT';
  const list='RUNN_ADAPTIVE_COACH_OWNER_IDS';
  const envBefore=[process.env[flag],process.env[list]];
  delete process.env[flag];
  delete process.env[list];
  try {
    const base='http://127.0.0.1:'+((server.address() as AddressInfo).port);
    const call=(path:string,method='GET',body?:unknown,cookie?:string)=>fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body==null?undefined:JSON.stringify(body)});
    const signup=async (name:string,role='runner')=>{
      const r=await call('/auth/signup','POST',{name,email:name+'@example.invalid',password:'only synthetic test password',role});
      assert.equal(r.status,201);const result=await bodyOf(r);return {cookie:r.headers.get('set-cookie')!.split(';')[0],id:result.user!.id};
    };
    const anonymous=await call('/adaptive-coach');assert.equal(anonymous.status,401);
    assert.equal((await call('/adaptive-coach/athlete-model')).status,401);
    const a=await signup('coach-test-runner-1'),b=await signup('coach-test-runner-2'),c=await signup('coach-test-trainer','trainer');
    const path='/adaptive-coach';
    const cap=async(cookie:string)=>(await bodyOf(await call('/me','GET',undefined,cookie))).user?.adaptiveCoachPilot;
    assert.equal(await cap(a.cookie),false);
    assert.equal((await call(path,'GET',undefined,a.cookie)).status,404);
    assert.equal(get<{n:number}>("SELECT count(*) AS n FROM sqlite_master WHERE name='adaptive_coach_events'")?.n,0,'default-off requests must not initialize pilot storage');
    process.env[list]=[a.id,c.id].join(', ');
    assert.equal(await cap(a.cookie),false,'allowlist by itself does not enable pilot');
    process.env[flag]='1';
    process.env[list]=a.id+',invalid-config';
    assert.equal(await cap(a.cookie),false,'malformed configuration fails closed');
    process.env[list]=[a.id,c.id].join(', ');
    assert.equal(await cap(a.cookie),true);
    assert.equal(await cap(b.cookie),false);
    assert.equal(await cap(c.cookie),false);
    assert.equal((await call(path,'GET',undefined,c.cookie)).status,404);
    assert.equal((await call(path,'GET',undefined,b.cookie)).status,404);
    assert.equal((await call(path+'/profile?runnerId='+a.id,'PUT',{age:40,runnerId:a.id},b.cookie)).status,404);
    for(const [suffix,method] of [['/runs','POST'],['/planned','POST'],['/wellness','POST'],['/check-in','POST'],['/completed-race','POST']]){
      assert.equal((await call(path+suffix,method,{},b.cookie)).status,404);
    }
    run('UPDATE users SET is_demo=1 WHERE id=?',a.id);
    assert.equal(await cap(a.cookie),false,'demo is excluded even when explicitly allowlisted');
    run('UPDATE users SET is_demo=0 WHERE id=?',a.id);

    const day=addDays(todayLocal(),-1);
    // Seed unverified legacy rows and verified Garmin/Strava imports; only the latter feed plan load.
    run("INSERT INTO activities (id,user_id,source,name,type,start_local,date,distance_m,duration_s) VALUES (?,?,?,?,?,?,?,?,?)",'forbidden-fixture',a.id,'strava','Synthetic upstream run','Running',day+'T09:00:00',day,12000,5000);
    const legacyRow=(id:string,userId:string,source:string,type:string,date=day)=>run(
      "INSERT INTO activities (id,user_id,source,name,type,start_local,date,distance_m,duration_s) VALUES (?,?,?,?,?,?,?,?,?)",
      id,userId,source,'Synthetic cache row',type,date+'T09:00:00',date,18000,6000);
    legacyRow('demo-provider-fixture',a.id,'garmin','Trail Running');
    legacyRow('unverified-fixture',a.id,'manual','Running');
    legacyRow('cross-account-fixture',b.id,'garmin','Running');
    legacyRow('not-running-fixture',a.id,'garmin','Cycling');
    legacyRow('old-provider-fixture',a.id,'garmin','Running',addDays(todayLocal(),-365));
    legacyRow('future-provider-fixture',a.id,'garmin','Running',addDays(todayLocal(),1));
    const importedDay=addDays(todayLocal(),-10);
    const importedStart=importedDay+'T09:00:00';
    run("INSERT INTO activities (id,user_id,source,name,type,start_local,date,distance_m,duration_s,avg_hr) VALUES (?,?,?,?,?,?,?,?,?,?)",
      'garmin-10001',a.id,'garmin','Synthetic Garmin run','Running',importedStart,importedDay,10000,3600,145);
    run("INSERT INTO activities (id,user_id,source,name,type,start_local,date,distance_m,duration_s,avg_hr) VALUES (?,?,?,?,?,?,?,?,?,?)",
      'strava-20002',a.id,'strava','Synthetic Strava run','Run',importedStart,importedDay,10020,3610,146);
    const beforeConsent=await call(path+'?runnerId='+b.id,'GET',undefined,a.cookie);
    assert.equal(beforeConsent.headers.get('cache-control'),'private, no-store');
    const modelBefore=await call(path+'/athlete-model','GET',undefined,a.cookie);
    assert.equal(modelBefore.headers.get('cache-control'),'private, no-store');
    assert.deepEqual(await modelBefore.json(),{model:null});
    assert.equal((await bodyOf(beforeConsent)).historySources,undefined);
    run("INSERT INTO workouts (id,runner_id,date,kind,title,distance_m,updated_at) VALUES (?,?,?,?,?,?,?)",'calendar-fixture',a.id,day,'easy','Legacy calendar synthetic row',9000,new Date().toISOString());
    assert.equal((await call('/adaptive-coach/runs','POST',{ownData:true,runs:[{date:day,seconds:10}]},a.cookie)).status,409);
    const preferences={age:35,maxHr:189,maxHrSource:'measurement',experienceMonths:24,method:'pyramidal',pastInjury:false,importedHistoryConsent:true,minutesByDay:[30,0,45,0,0,0,80]};
    assert.equal((await call(path+'/profile','PUT',{...preferences,consent:false},a.cookie)).status,400);
    assert.equal((await call(path+'/profile','PUT',{...preferences,importedHistoryConsent:undefined,consent:true},a.cookie)).status,400,'the updated consent scope is required');
    assert.equal((await call(path+'/profile','PUT',{...preferences,consent:true,initialCheckIn:{fatigue:2,pain:'none'}},a.cookie)).status,200);
    const empty=await bodyOf(await call(path,'GET',undefined,a.cookie));
    assert.equal((empty.profile as {maxHr:number}).maxHr,189);
    assert.equal((empty as {checkIn?:{fatigue:number}}).checkIn?.fatigue,2);
    assert.equal('maxHrConfidence' in (empty.profile as object),false);
    assert.equal(empty.recorded,1,'only the eligible Garmin run is used, not its Strava twin');
    assert.equal(empty.plan?.stats.runs,1,'an imported run contributes to the private plan load');
    assert.equal(empty.plan?.basis?.recordedRuns,1);
    assert.equal(empty.macrocycle,null);
    const raceDay=addDays(todayLocal(),270);
    run('INSERT INTO goals (runner_id,race_name,race_date,distance_m,target_time_s,updated_at) VALUES (?,?,?,?,?,?)',
      a.id,'Synthetic goal',raceDay,42195,14400,new Date().toISOString());
    const outline=await bodyOf(await call(path+'?runnerId='+b.id,'GET',undefined,a.cookie));
    assert.deepEqual(outline.macrocycle?.goal,{date:raceDay,distanceM:42195});
    assert.equal(outline.macrocycle?.weeklyStatus,outline.plan?.status);
    assert.equal(outline.racePreparation?.status,'no-runs','imported provider rows feed plan load but stay outside owner-attested race-preparation evidence');
    assert.equal(outline.racePreparation?.daysToRace,270);
    assert.equal(outline.racePreparation?.focus,'long');
    run('UPDATE goals SET updated_at=? WHERE runner_id=?',addDays(todayLocal(),1)+'T00:00:00.000Z',a.id);
    const futureGoal=await bodyOf(await call(path,'GET',undefined,a.cookie));
    assert.equal(futureGoal.macrocycle,null,'future knowledge is never used');
    assert.equal(futureGoal.racePreparation,null);
    run('DELETE FROM goals WHERE runner_id=?',a.id);

    assert.deepEqual(empty.historySources,{
      lookbackDays:365,ownerRecordedRuns:0,importedProviderRuns:1,excludedUnverifiedRunRows:2,excludedDemoRunRows:1,
    });
    const attemptedRebrand=await call(path+'/runs','POST',{ownData:true,runs:[{date:day,seconds:900,source:'garmin'}]},a.cookie);
    assert.equal(attemptedRebrand.status,400);
    assert.deepEqual(empty.comparison,[]);
    const rows={ownData:true,runs:[{date:day,distanceM:3200,seconds:1080,avgHr:140,activityMaxHr:196,intervals:[60,64]}]};
    const r=await call(path+'/runs','POST',rows,a.cookie);
    assert.equal(r.status,200);assert.equal((await bodyOf(r)).inserted,1);
    const runRecord=get<{payload:string}>("SELECT payload FROM adaptive_coach_events WHERE runner_id=? AND kind='run'",a.id);
    assert.equal(JSON.parse(runRecord!.payload).internalHrReview,true);
    assert.equal(((await bodyOf(await call(path,'GET',undefined,a.cookie))).profile as {maxHr:number}).maxHr,189);
    const model=((await (await call(path+'/athlete-model?runnerId='+b.id,'GET',undefined,a.cookie)).json()) as {model:ReturnType<typeof athleteEvidence>}).model;
    assert.equal(model.history.windows[0].distanceM,3200,'only recipient-owned data, never legacy rows');
    assert.equal(model.assessments.length,5);
    assert.equal((await call(path+'/athlete-model','GET',undefined,b.cookie)).status,404);
    const dup=await call(path+'/runs','POST',rows,a.cookie);
    assert.equal((await bodyOf(dup)).inserted,0);
    assert.equal((await call(path+'/planned','POST',{ownData:true,plans:[{date:day,kind:'intervals',distanceM:3000,avgHr:144,intervals:[60,60]}]},a.cookie)).status,200);
    assert.equal((await call(path+'/completed-race','POST',{ownData:true,date:addDays(day,2),distanceM:42195},a.cookie)).status,400);
    assert.equal((await call(path+'/completed-race','POST',{ownData:true,date:day,distanceM:42195},a.cookie)).status,200);
    const held=await bodyOf(await call(path,'GET',undefined,a.cookie));
    assert.equal(held.plan?.phase,'post-race');
    assert(held.plan?.reasons.includes('post-race-protection'));
    assert.equal((await call(path+'/check-in','POST',{fatigue:1,pain:'gait'},a.cookie)).status,200);
    const read=await bodyOf(await call(path,'GET',undefined,a.cookie));
    assert.equal(read.plan?.status,'hold');
    assert.equal(read.historySources?.ownerRecordedRuns,1);
    assert.equal(read.historySources?.importedProviderRuns,1);
    assert.equal(read.plan?.stats.runs,2);
    assert.equal(read.comparison?.length,1);
    const matched=read.comparison?.find(c=>c.delta);
    assert.equal(matched?.delta.distanceM,200);
    assert.equal(matched?.delta.avgHr,-4);
    assert.deepEqual(matched?.delta.intervalDurationS,[0,4]);
    assert.equal((await call(path,'GET',undefined,b.cookie)).status,404);
    // Allowing a different runner still does not share the owner's profile or logs.
    process.env[list]=[a.id,b.id,c.id].join(',');
    assert.deepEqual(await(await call(path,'GET',undefined,b.cookie)).json(),{profile:null,automaticHistory:PILOT_AUTO_HISTORY_STATUS});
    assert.equal((await call(path+'/profile','PUT',{...preferences,consent:true},b.cookie)).status,200);
    const ownOnly=await bodyOf(await call(path+'?runnerId='+a.id,'GET',undefined,b.cookie));
    assert.deepEqual(ownOnly.historySources,{
      lookbackDays:365,ownerRecordedRuns:0,importedProviderRuns:0,excludedUnverifiedRunRows:1,excludedDemoRunRows:0,
    });
    assert.equal(ownOnly.plan?.stats.runs,0);
    const other=((await (await call(path+'/athlete-model?runnerId='+a.id,'GET',undefined,b.cookie)).json()) as {model:ReturnType<typeof athleteEvidence>}).model;
    assert.equal(other.history.windows[0].distanceM,null);
    const splitDay=addDays(todayLocal(),-4);
    const steadyMeasurement={originalMeasurement:true,steady:true,flat:true,continuous:true,comparableConditions:true,comparisonGroup:1,
      splits:Array.from({length:7},(_,i)=>({km:i+1,elapsedS:300,avgHr:i<4?140:154}))};
    const payload={date:splitDay,seconds:2100,distanceM:7000,kind:'easy',steadyMeasurement};
    assert.equal((await call(path+'/runs','POST',{ownData:true,runs:[{...payload,kind:'intervals'}]},a.cookie)).status,400);
    assert.equal((await call(path+'/runs','POST',{ownData:true,runs:[{...payload,steadyMeasurement:{...steadyMeasurement,comparisonGroup:9}}]},a.cookie)).status,400);
    assert.equal((await call(path+'/runs','POST',{ownData:true,runs:[payload]},a.cookie)).status,200);
    const trial=(offset:number,elapsedS:number)=>({ownData:true,continuous:true,maximal:true,
      endedAt:addDays(todayLocal(),-offset)+'T09:00:00Z',elapsedS,distanceM:elapsedS*4.4+135,measurement:'marked-track',conditionsKey:'Synthetic track conditions'});
    const sample=trial(3,180);
    assert.equal((await call(path+'/time-trial','POST',{...sample,source:'garmin'},a.cookie)).status,400);
    for(const trialRow of [sample,trial(7,300),trial(11,450),trial(15,720)]){
      assert.equal((await call(path+'/time-trial','POST',trialRow,a.cookie)).status,200);
    }
    assert.equal((await bodyOf(await call(path+'/time-trial','POST',sample,a.cookie))).inserted,0);
    assert.equal((await call(path+'/time-trial','POST',{...sample,distanceM:999},a.cookie)).status,409);
    const additional=((await (await call(path+'/athlete-model','GET',undefined,a.cookie)).json()) as {model:ReturnType<typeof athleteEvidence>}).model;
    assert.equal(additional.quality.steadyUsable,1);
    assert.equal(additional.aerobicTrend.eligibleRecent,1);
    assert.equal(additional.aerobicTrend.comparison,null);
    assert.ok(!JSON.stringify(additional).includes('comparisonGroup'));
    assert.equal(additional.quality.criticalSpeedStatus,'experimental-estimate');
    assert.equal(additional.assessments[2].metrics.find(m=>m.key==='criticalSpeedPace')?.value,227.27);
    assert.equal(additional.history.windows[0].runs,2,'benchmarks do not inflate load');
    assert.ok(!JSON.stringify(additional).includes('Synthetic track conditions'));
    const otherAfter=((await (await call(path+'/athlete-model?runnerId='+a.id,'GET',undefined,b.cookie)).json()) as {model:ReturnType<typeof athleteEvidence>}).model;
    assert.equal(otherAfter.quality.criticalSpeedStatus,'insufficient-evidence');
    assert.equal(otherAfter.aerobicTrend.eligibleRecent,0);
    const journal=path+'/decision-history';
    const readHistory=async(cookie:string)=>((await (await call(path+'?runnerId='+a.id,'GET',undefined,cookie)).json()) as {
      decisionHistory:{enabledAt:string|null;entries:{change:string;trigger:string;plan:{status:string}}[];observations?:DecisionObservation[]}
    }).decisionHistory;
    assert.deepEqual(await readHistory(a.cookie),{enabledAt:null,entries:[]});
    assert.equal((await call(journal,'PUT',{consent:false},b.cookie)).status,400);
    assert.equal((await call(journal,'PUT',{consent:true},c.cookie)).status,404);
    assert.equal((await call(journal,'DELETE',undefined)).status,401);
    const training=Array.from({length:28},(_,i)=>i+1).filter(d=>[1,3].includes(d%7))
      .map(d=>({kind:'easy',date:addDays(todayLocal(),-d),seconds:3600,distanceM:10000}));
    assert.equal((await call(path+'/runs','POST',{ownData:true,runs:training},b.cookie)).status,200);
    assert.equal((await call(journal,'PUT',{consent:true},b.cookie)).status,200);
    assert.equal((await readHistory(b.cookie)).entries.length,1);
    assert.equal((await readHistory(b.cookie)).entries[0].change,'first');
    assert.equal((await readHistory(b.cookie)).entries.length,1,'GET does not write history');
    assert.equal((await call(path+'/check-in','POST',{fatigue:1,pain:'gait'},b.cookie)).status,200);
    const bHistory=await readHistory(b.cookie);
    assert.equal(bHistory.entries.length,2);
    assert.equal(bHistory.entries[0].plan.status,'hold');
    assert.equal(bHistory.entries[0].trigger,'check-in');
    assert.ok(!JSON.stringify(bHistory).includes('gait'));
    assert.equal((await call(path+'/check-in','POST',{fatigue:1,pain:'gait'},b.cookie)).status,200);
    assert.equal((await readHistory(b.cookie)).entries.length,2,'unchanged suggestion is not appended');
    assert.deepEqual(await readHistory(a.cookie),{enabledAt:null,entries:[]},'another owner cannot read the journal');
    assert.equal((await call(journal,'PUT',{consent:true},a.cookie)).status,200);
    assert.equal((await readHistory(a.cookie)).entries.length,1);
    const earlierDate=addDays(todayLocal(),-4), observedDate=addDays(todayLocal(),-3), earlierAt=earlierDate+'T00:00:00.000Z';
    run('UPDATE adaptive_coach_journal_consent SET enabled_at=? WHERE runner_id=?', earlierAt,a.id);
    run('INSERT INTO adaptive_coach_journal (runner_id,decided_at,trigger,change_type,snapshot) VALUES (?,?,?,?,?)',
      a.id,earlierAt,'enabled','first',JSON.stringify({asOf:earlierAt,date:earlierDate,version:'synthetic',status:'normal',phase:'foundation',
        reasons:[],sessions:[{date:observedDate,kind:'easy',minutes:45,qualityMinutes:0}]}));
    assert.equal((await call(path+'/runs','POST',{ownData:true,runs:[{date:observedDate,seconds:2400,kind:'easy'}]},a.cookie)).status,200);
    const observed=(await readHistory(a.cookie)).observations?.find(o=>o.date===observedDate);
    assert.deepEqual(observed,{decisionAt:earlierAt,date:observedDate,status:'observed',
      suggested:{kind:'easy',seconds:2700},actual:{kind:'easy',seconds:2400}});
    assert.equal((await readHistory(b.cookie)).observations?.some(o=>o.date===observedDate),false,'journal observations are owner only');



    delete process.env[flag];
    assert.equal(await cap(a.cookie),false);
    assert.equal((await call(path,'GET',undefined,a.cookie)).status,404);
    assert.equal((await call(journal,'DELETE',undefined,b.cookie)).status,200);
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM adaptive_coach_journal WHERE runner_id=?',b.id)?.n,0);
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM adaptive_coach_events WHERE runner_id=?',b.id)?.n===0,false);
    // Withdrawal works even when the experiment was paused and does not change Calendar.
    assert.equal((await call(path,'DELETE',undefined,a.cookie)).status,200);
    assert.equal((await call(path+'/athlete-model','GET',undefined,a.cookie)).status,404);
    process.env[flag]='1';
    assert.deepEqual(await (await call(path+'/athlete-model','GET',undefined,a.cookie)).json(),{model:null});
    delete process.env[flag];
    process.env[flag]='1';
    assert.deepEqual(await(await call(path,'GET',undefined,a.cookie)).json(),{profile:null,automaticHistory:PILOT_AUTO_HISTORY_STATUS});
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM adaptive_coach_events WHERE runner_id=?',a.id)?.n,0);
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM adaptive_coach_completed_races WHERE runner_id=?',a.id)?.n,0);
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM adaptive_coach_time_trials WHERE runner_id=?',a.id)?.n,0);
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM adaptive_coach_journal WHERE runner_id=?',a.id)?.n,0);
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM adaptive_coach_journal_consent WHERE runner_id=?',a.id)?.n,0);

    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM workouts WHERE runner_id=?',a.id)?.n,1);
  } finally {
    for(const [i,key] of [flag,list].entries())if(envBefore[i]===undefined)delete process.env[key];else process.env[key]=envBefore[i];
    server.closeAllConnections();server.close();await once(server,'close');
  }
});



test('future runner rollout defaults to consent-first adaptive setup, not legacy plan generation',async()=>{
  assert.equal(process.env.RUNN_DB,':memory:');
  const flag='RUNN_ADAPTIVE_COACH_PILOT',cut='RUNN_ADAPTIVE_COACH_DEFAULT_FROM',owners='RUNN_ADAPTIVE_COACH_OWNER_IDS';
  const env = [flag,cut,owners].map(k=>process.env[k]);
  process.env[flag]='1';
  process.env[cut]='2026-01-01T00:00:00.000Z';
  delete process.env[owners];
  const app=express();
  app.use(express.json(),authRouter,onboardingRouter,runnersRouter,aiCoachRouter,adaptiveCoachRouter);
  const errors:ErrorRequestHandler=(e,_req,res,_next)=>{void _next;res.status(e instanceof HttpError?e.status:500).json({error:e.message});};
  app.use(errors);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
    const call=(path:string,method='GET',body?:unknown,cookie?:string)=>fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body==null?undefined:JSON.stringify(body)});
    const signup=async (name:string,role='runner')=>{
      const r=await call('/auth/signup','POST',{name,email:name+'@example.invalid',password:'only synthetic test password',role});
      assert.equal(r.status,201);
      return { cookie:r.headers.get('set-cookie')!.split(';')[0], ...((await bodyOf(r)).user!) };
    };
    const recent=await signup('rollout-recent'), older=await signup('rollout-old'), trainer=await signup('rollout-trainer','trainer');
    assert.equal(recent.adaptiveCoachPilot,true);
    assert.equal(trainer.adaptiveCoachPilot,false);
    run("UPDATE users SET created_at='2025-12-31T23:59:59.999Z' WHERE id=?",older.id);
    assert.equal((await bodyOf(await call('/me','GET',undefined,older.cookie))).user?.adaptiveCoachPilot,false);
    assert.equal((await call('/adaptive-coach','GET',undefined,older.cookie)).status,404);
    process.env[cut]='2026-02-31T00:00:00.000Z';
    assert.equal((await bodyOf(await call('/me','GET',undefined,recent.cookie))).user?.adaptiveCoachPilot,false);
    process.env[cut]='2026-01-01T00:00:00.000Z';
    const finish=await call('/me/onboarding/finish','POST',{answers:{coaching:'runn',daysOptions:[2,4,5],runWeekdays:[0,2,5,6],longRunWeekdays:[2,5],injury:'now'}},recent.cookie);
    assert.equal(finish.status,200,await finish.clone().text());
    assert.equal((await finish.json() as {request:unknown}).request,null);
    assert.equal((await call('/me/onboarding/plan-request','GET',undefined,recent.cookie)).status,409);
    assert.equal((await call('/adaptive-coach/runs','POST',{ownData:true,runs:[]},recent.cookie)).status,409);
    assert.deepEqual(await((await call('/adaptive-coach','GET',undefined,recent.cookie)).json()),{profile:null,automaticHistory:PILOT_AUTO_HISTORY_STATUS,scheduleDefaults:{sessionsPerWeekOptions:[2,4,5],longRunDays:[2,5],runWeekdays:[0,2,5,6]}});
    assert.equal((await call('/runners/'+recent.id+'/plan/generate','POST',{},recent.cookie)).status,409);
    assert.equal((await call('/runners/'+recent.id+'/ai-coach/plans','POST',{},recent.cookie)).status,409);
    assert.equal((await call('/runners/'+recent.id+'/garmin/plan-sync','POST',{},recent.cookie)).status,409);
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM adaptive_coach_events WHERE runner_id=?',recent.id)?.n,0);
    const prof={age:31,experienceMonths:18,importedHistoryConsent:true,method:'pyramidal',focus:'endurance',pastInjury:false,minutesByDay:[30,0,45,0,0,80,40],sessionsPerWeekOptions:[2,4,5],longRunDays:[2,5],runWeekdays:[0,2,5,6]};
    assert.equal((await call('/adaptive-coach/profile','PUT',{...prof,consent:true},recent.cookie)).status,200);
    assert.deepEqual((await bodyOf(await call('/adaptive-coach','GET',undefined,recent.cookie))).profile,prof);
    const start=await bodyOf(await call('/adaptive-coach','GET',undefined,recent.cookie));
    assert(start.plan?.reasons.includes('first-week-calibration'));
    const completeAnswers={coaching:'runn',daysOptions:[3],runWeekdays:[0,1,2,3,4,5,6],longRunWeekdays:[6],
      weekdayTime:'60',runningBackground:{pattern:'regular',daysPerWeek:4,typicalMinutes:45}};
    assert.equal((await call('/me/onboarding/finish','POST',{answers:completeAnswers},recent.cookie)).status,200);
    assert.equal((await call('/adaptive-coach/check-in','POST',{fatigue:1,pain:'none'},recent.cookie)).status,200);
    const week=await (await call('/adaptive-coach','GET',undefined,recent.cookie)).json() as {
      profile:{minutesByDay:number[]};plan:{sessions:{minutes:number}[]};
    };
    assert.deepEqual(week.profile.minutesByDay,[60,60,60,60,60,60,60]);
    assert.equal(week.plan.sessions.length,7);
    assert.deepEqual(week.plan.sessions.filter(s=>s.minutes>0).map(s=>s.minutes),[45,45,45]);
    assert.equal((await call('/me/onboarding','PUT',{answers:{...completeAnswers,weekdayTime:'30'}},recent.cookie)).status,200);
    const untouched=await bodyOf(await call('/adaptive-coach','GET',undefined,recent.cookie));
    assert.deepEqual(untouched.profile,week.profile);
    const completedDay=todayLocal();
    const bad=await call('/adaptive-coach/runs','POST',{ownData:true,runs:[{date:completedDay,seconds:1200,rpe:11}]},recent.cookie);
    assert.equal(bad.status,400);
    const rec=await call('/adaptive-coach/runs','POST',{ownData:true,runs:[{date:completedDay,seconds:1210,rpe:8,avgHr:151}]},recent.cookie);
    assert.equal(rec.status,200);
    const update=await bodyOf(await call('/adaptive-coach','GET',undefined,recent.cookie));
    assert.equal(update.recorded,1);
    assert(update.plan?.reasons.includes('session-effort'));
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM workouts WHERE runner_id=?',recent.id)?.n,0);
    const dated=await signup('rollout-dated-route');
    const raceDate=addDays(todayLocal(),125);
    const datedFinish=await call('/me/onboarding/finish','POST',{answers:{...completeAnswers,hasRace:true,
      race:{date:raceDate,name:'Test marathon',distanceM:42195,surface:'road',targetTimeS:null}}},dated.cookie);
    assert.equal(datedFinish.status,200,await datedFinish.clone().text());
    const outline=await (await call('/adaptive-coach','GET',undefined,dated.cookie)).json() as TestResponse & {
      macrocycle:{phases:{phase:string;from:string;to:string}[]};
    };
    assert.equal(outline.profile,null);
    assert.equal(outline.plan,undefined);
    assert.equal(outline.racePreparation,undefined);
    assert.deepEqual(outline.macrocycle?.goal,{date:raceDate,distanceM:42195});
    assert.equal(outline.macrocycle?.phases.find(x=>x.phase==='race')?.from,raceDate);
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM adaptive_coach_events WHERE runner_id=?',dated.id)?.n,0);

  } finally {
    [flag,cut,owners].forEach((k,i)=>env[i]===undefined?delete process.env[k]:process.env[k]=env[i]);
    server.closeAllConnections();server.close();await once(server,'close');
  }
});
