import { summarizeRollingHistory } from '../adaptiveCoach/rollingHistory.ts';
import { activityPeakExceedsProfile, maxHrConfidence, maxHrSources, validProfileMaxHr } from '../adaptiveCoach/maxHeartRate.ts';
import { weeklyTrainingMix } from '../adaptiveCoach/weeklyTrainingMix.ts';
import type { DecisionTrigger } from '../adaptiveCoach/decisionJournal.ts';
import { ensureDecisionJournal, eraseJournal, enableJournal, journalEnabledAt, readJournal, recordDecision } from '../adaptiveCoach/decisionJournalStore.ts';
import { createMacrocycle } from '../adaptiveCoach/macrocycle.ts';
import { racePreparationEvidence } from '../adaptiveCoach/racePreparation.ts';
import { decisionObservations } from '../adaptiveCoach/decisionObservations.ts';
import { Router } from 'express';
import { z } from 'zod';
import { HttpError, randomUUID, requireRole, requireUser } from '../auth.ts';
import { all, db, get, run, tx } from '../db.ts';
import { activityLocalDay, addDays, todayLocal, validTimeZone } from '../analytics/dates.ts';
import { comparePlan, generateAdaptive, known, type CheckIn, type Goal, type Planned, type Profile, type Run, type Session, type Timed, type Wellness } from '../adaptiveCoach/engine.ts';
import { runnCoachAvailable } from '../adaptiveCoach/access.ts';
import { addConsentedImportedRuns, addConsentedRecordedRuns } from '../adaptiveCoach/recordedRuns.ts';
import { gpsRunSource } from '../adaptiveCoach/recordedRunSummary.ts';
import { runSurfaces } from '../adaptiveCoach/runContext.ts';
import { athleteEvidence } from '../adaptiveCoach/athleteEvidence.ts';
import type { OwnerCriticalSpeedEffort } from '../adaptiveCoach/criticalSpeed.ts';
import { listVerifiedRaceFinishes } from '../raceForecastData.ts';
import { PILOT_AUTO_HISTORY_STATUS } from '../adaptiveCoach/history.ts';
import { route } from './util.ts';
import { t } from '../i18n.ts';
import { getProfile } from '../onboarding.ts';
import { isRunType, listActivities } from '../activities.ts';
import { legacyLongRunDays, WEEKDAYS_MON0 } from '../../src/lib/schedulePreferences.ts';

let storageReady=false;
function ensurePilotStorage(){
  if(storageReady)return;
  db.exec(`
CREATE TABLE IF NOT EXISTS adaptive_coach_events (
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('profile','check-in','run','planned','wellness')),
  happened_at TEXT NOT NULL,
  known_at TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY(runner_id,id)
);
CREATE INDEX IF NOT EXISTS adaptive_coach_known ON adaptive_coach_events(runner_id,kind,known_at);
CREATE TABLE IF NOT EXISTS adaptive_coach_completed_races (
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  distance_m REAL NOT NULL,
  happened_at TEXT NOT NULL,
  known_at TEXT NOT NULL,
  PRIMARY KEY(runner_id,date,distance_m)
);
CREATE TABLE IF NOT EXISTS adaptive_coach_time_trials (
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  known_at TEXT NOT NULL,
  elapsed_s INTEGER NOT NULL,
  distance_m REAL NOT NULL,
  measurement TEXT NOT NULL,
  conditions_key TEXT NOT NULL,
  PRIMARY KEY(runner_id,id),
  UNIQUE(runner_id,ended_at)
);
`);
  ensureDecisionJournal();
  storageReady=true;
}

export const adaptiveCoachRouter = Router();
// Account holders can withdraw and erase active pilot records even if a rollout is paused.
adaptiveCoachRouter.delete('/adaptive-coach',requireUser,requireRole('runner'),route((req,res)=>{
  tx(()=>{
    eraseJournal(req.user!.id);
    if (get("SELECT name FROM sqlite_master WHERE type='table' AND name='adaptive_coach_events'"))
      run('DELETE FROM adaptive_coach_events WHERE runner_id=?',req.user!.id);
    if (get("SELECT name FROM sqlite_master WHERE type='table' AND name='adaptive_coach_completed_races'"))
      run('DELETE FROM adaptive_coach_completed_races WHERE runner_id=?',req.user!.id);
    if (get("SELECT name FROM sqlite_master WHERE type='table' AND name='adaptive_coach_time_trials'"))
      run('DELETE FROM adaptive_coach_time_trials WHERE runner_id=?',req.user!.id);
  });
  res.json({ok:true});
}));
adaptiveCoachRouter.delete('/adaptive-coach/decision-history',requireUser,requireRole('runner'),route((req,res)=>{
  res.set('Cache-Control','private, no-store');
  eraseJournal(req.user!.id);
  res.json({ok:true});
}));
adaptiveCoachRouter.use('/adaptive-coach',requireUser,(req,res,next)=>{
  if(!runnCoachAvailable(req.user!))return res.status(404).json({error:t('Not found.')});
  ensurePilotStorage();
  next();
});
const ranges=(a: number,b: number)=>z.tuple([z.number().min(a).max(b),z.number().min(a).max(b)]).refine(([lo,hi])=>lo<=hi);
const dates = z.iso.date();
const check = z.object({fatigue:z.number().int().min(1).max(5),pain:z.enum(['none','mild','worsening','gait','urgent']),breakDays:z.number().int().min(7).max(365).optional()}).strict();
const configured = z.object({
  consent: z.literal(true), importedHistoryConsent:z.literal(true), useGpsRecordings:z.boolean().optional(), age: z.number().int().min(18).max(100), experienceMonths: z.number().int().min(0).max(1000),
  method: z.enum(['pyramidal','polarized','threshold']), focus:z.enum(['balanced','speed','endurance']).optional(), pastInjury: z.boolean(),
  minutesByDay: z.array(z.number().int().min(0).max(180)).length(7).refine(d=>d.some(x=>x>=10)),
  easyPace: ranges(150,900).optional(), easyHr: ranges(55,220).optional(),
  timeZone:z.string().refine(validTimeZone).optional(), initialCheckIn:check.optional(),
  maxHr:z.number().refine(validProfileMaxHr).nullable().optional(), maxHrSource:z.enum(maxHrSources).optional(),
  sessionsPerWeekOptions:z.array(z.number().int().min(2).max(7)).max(6).transform(a=>[...new Set(a)]).optional(),
  longRunDays:z.array(z.number().int().min(0).max(6)).max(7).transform(a=>[...new Set(a)]).optional(),
  runWeekdays:z.array(z.number().int().min(0).max(6)).min(1).max(7).transform(a=>[...new Set(a)]).optional(),
}).strict().refine(p=>p.maxHrSource===undefined||typeof p.maxHr==='number').refine(p=>!p.runWeekdays||p.minutesByDay.every((min,d)=>p.runWeekdays!.includes(d)?min>=10:min===0)
  &&(p.longRunDays??[]).every(d=>p.runWeekdays!.includes(d)));
const planSettings=['method','focus','runWeekdays','minutesByDay','sessionsPerWeekOptions','longRunDays','easyPace','easyHr'] as const;
const completedRace=z.object({ownData:z.literal(true),date:dates,distanceM:z.number().min(800).max(200000)}).strict();
const timeTrial=z.object({
  ownData:z.literal(true),continuous:z.literal(true),maximal:z.literal(true),endedAt:z.iso.datetime(),
  elapsedS:z.number().int().min(120).max(900),distanceM:z.number().min(200).max(8000),
  measurement:z.enum(['marked-track','measured-course','calibrated-treadmill']),
  conditionsKey:z.string().trim().min(1).max(32).regex(/^[\p{L}\p{N} _.-]+$/u),
}).strict();
const intervals = z.array(z.number().int().min(1).max(3600)).max(35);
const steadyMeasurement=z.object({
  originalMeasurement:z.literal(true),steady:z.literal(true),flat:z.literal(true),continuous:z.literal(true),comparableConditions:z.literal(true),
  comparisonGroup:z.number().int().min(1).max(8).optional(),
  splits:z.array(z.object({km:z.number().int().min(1).max(100),elapsedS:z.number().int().min(120).max(1200),avgHr:z.number().min(40).max(240),warmup:z.boolean().optional()}).strict()).min(1).max(100),
}).strict();
const runContext=z.object({
  surface:z.enum(runSurfaces).optional(), temperatureC:z.number().min(-50).max(60).optional(),
  humidityPct:z.number().min(0).max(100).optional(), windKph:z.number().min(0).max(150).optional(),
  climbM:z.number().min(0).max(20000).optional(), shoe:z.string().trim().min(1).max(48).optional(),
  device:z.string().trim().min(1).max(48).optional(), cadenceSpm:z.number().min(80).max(260).optional(),
  contactMs:z.number().min(80).max(600).optional(),
}).strict().refine(c=>{
  const weather=c.temperatureC!=null||c.humidityPct!=null||c.windKph!=null;
  return (!weather||(c.surface!=null&&c.surface!=='treadmill'))&&
    (c.surface!=='treadmill'||c.climbM==null)&&((c.cadenceSpm==null&&c.contactMs==null)||c.device!=null);
});
const record = z.object({date:dates, kind:z.enum(['recovery','easy','long','tempo','intervals']).optional(), seconds:z.number().int().positive().max(18*3600),distanceM:z.number().positive().max(200000).optional(),
  avgHr:z.number().min(40).max(240).optional(),activityMaxHr:z.number().min(40).max(240).optional(),hard:z.boolean().optional(),perceivedActual:z.enum(['easy','hard']).optional(),rpe:z.number().int().min(1).max(10).optional(),intervals:intervals.optional(),
  steadyMeasurement:steadyMeasurement.optional(),context:runContext.optional()}).strict().refine(r=>{
    if(r.activityMaxHr!=null&&r.avgHr!=null&&r.activityMaxHr<r.avgHr)return false;
    const a=r.steadyMeasurement?.splits;
    if(!a)return true;
    return (r.kind==='easy'||r.kind==='recovery'||r.kind==='long')&&r.hard!==true&&r.perceivedActual!=='hard'&&(r.rpe??0)<6&&r.intervals===undefined&&
      r.distanceM!=null&&a.length===Math.floor(r.distanceM/1000)&&a.every((split,i)=>split.km===i+1)&&
      a.reduce((n,x)=>n+x.elapsedS,0)<=r.seconds*1.03;
  });
const planned = z.object({date:dates,kind:z.enum(['easy','long','tempo','intervals','recovery','race','rest']),
  seconds:z.number().int().positive().max(18*3600).optional(),distanceM:z.number().positive().max(200000).optional(),
  avgHr:z.number().min(40).max(240).optional(),pace:z.number().min(130).max(1200).optional(),intervals:intervals.optional()}).strict();
const recovery = z.object({ownData:z.literal(true),date:dates,source:z.string().trim().min(1).max(40),sleepS:z.number().int().min(3600).max(20*3600).optional(),
  hrvMs:z.number().min(1).max(300).optional(),restingHr:z.number().min(25).max(130).optional()}).strict().refine(x=>x.sleepS!=null||x.hrvMs!=null||x.restingHr!=null);
type Kind='profile'|'check-in'|'run'|'planned'|'wellness';
type Row = {id:string;happened_at:string;known_at:string;payload:string;kind:Kind};
function valid<T>(schema:z.ZodType<T>, input: unknown): T {
  const d=schema.safeParse(input);
  if (!d.success) throw new HttpError(400,t('Check the RUNN coach fields.'));
  return d.data;
}
function collect<T>(id:string, kind:Kind, cutoff:string):Timed<T>[]{
  return all<Row>(`SELECT id,happened_at,known_at,payload,kind FROM adaptive_coach_events
    WHERE runner_id=? AND kind=? AND happened_at<=? AND known_at<=? ORDER BY known_at, rowid`,id,kind,cutoff,cutoff)
    .map(r=>({...JSON.parse(r.payload),happenedAt:r.happened_at,knownAt:r.known_at}));
}
function save<T extends object>(runner:string,kind:Kind,data:T,happenedAt:string,now:string,id=randomUUID()){
  run('INSERT INTO adaptive_coach_events (runner_id,id,kind,payload,happened_at,known_at) VALUES (?,?,?,?,?,?)',
      runner,id,kind,JSON.stringify(data),happenedAt,now);
}
function optIn(id:string,now:string){
  const profile=collect<Profile>(id,'profile',now).at(-1);
  if(!profile) throw new HttpError(409,t('Enable the RUNN coach first.'));
  return profile;
}
function stamp(day:string,now:string,zone?:string){
  const today=activityLocalDay(new Date(now),zone);
  if(day>today||day<addDays(today,-365))throw new HttpError(400,t('Use a date within the past year.'));
  // Day resolution for user-entered history. The known-at clock remains the
  // actual server time, so entering an older run never leaks into prior decisions.
  return day===today?now:day+'T23:59:59.999Z'<now?day+'T23:59:59.999Z':now;
}

const sourceLookbackDays = 365;
const importedSources = new Set<string>(['garmin','strava']);

/** Counts only date-bounded metadata. No activity IDs, measurements, or day-level details leave the query. */
function historySources(runnerId: string, today: string, training: Timed<Run>[], importedHistoryConsent:boolean) {
  const from = addDays(today,1-sourceLookbackDays);
  const counts = {
    lookbackDays:sourceLookbackDays,
    ownerRecordedRuns:training.filter(r=>r.date>=from&&r.date<=today&&!r.sources?.includes(gpsRunSource)&&!r.sources?.some(s=>importedSources.has(s))).length,
    importedProviderRuns:training.filter(r=>r.date>=from&&r.date<=today&&r.sources?.some(s=>importedSources.has(s))).length,
    ...(training.some(r=>r.sources?.includes(gpsRunSource))?{ownerGpsRuns:training.filter(r=>r.sources?.includes(gpsRunSource)&&r.date>=from&&r.date<=today).length}:{}),
    excludedUnverifiedRunRows:0,
    excludedDemoRunRows:0,
  };
  if(!importedHistoryConsent)return counts;
  // Only ids written by the Garmin/Strava import paths count as verified imports.
  // Source labels alone do not prove a row came through those paths.
  const groups = all<{source:string;type:string;demo:number;verified:number;n:number}>(`
    SELECT source,type,id GLOB 'demo-*' AS demo,
      CASE WHEN source IN ('garmin','strava')
        AND substr(id,length(source)+2) GLOB '[1-9]*'
        AND substr(id,length(source)+2) NOT GLOB '*[^0-9]*' THEN 1 ELSE 0 END AS verified,
      count(*) AS n
    FROM activities
    WHERE user_id=? AND date BETWEEN ? AND ?
    GROUP BY source,type,demo,verified`,runnerId,from,today);
  for (const group of groups) {
    if (!isRunType(group.type)) continue;
    if (group.demo) counts.excludedDemoRunRows+=group.n;
    else if (!group.verified) counts.excludedUnverifiedRunRows+=group.n;
  }
  return counts;
}

// Separate athlete model: owner-recorded and consented RUNN GPS runs only; no provider calls, plan writes or AI.
adaptiveCoachRouter.get('/adaptive-coach/athlete-model',route((req,res)=>{
  const u=req.user!;
  res.set('Cache-Control','private, no-store');
  const now=new Date().toISOString();
  const ownerProfile=collect<Profile>(u.id,'profile',now).at(-1);
  if(!ownerProfile)return res.json({model:null});
  const r=get<{race_date:string;distance_m:number;updated_at:string}>('SELECT race_date,distance_m,updated_at FROM goals WHERE runner_id=?',u.id);
  return res.json({model:athleteEvidence({asOf:now,date:todayLocal(new Date(now)),configuredEasyPace:ownerProfile.easyPace,
    runs:addConsentedRecordedRuns(u.id,collect<Run & {steadyMeasurement?:z.infer<typeof steadyMeasurement>;context?:z.infer<typeof runContext>}>(u.id,'run',now),ownerProfile,now), wellness:collect<Wellness>(u.id,'wellness',now),
    checkIns:collect<CheckIn>(u.id,'check-in',now), races:listVerifiedRaceFinishes(u.id),
    trials:all<Omit<OwnerCriticalSpeedEffort,'source'|'ownerAttested'|'continuous'|'maximal'>>(`
      SELECT id,ended_at AS endedAt,known_at AS knownAt,elapsed_s AS elapsedS,distance_m AS distanceM,measurement,conditions_key AS conditionsKey
      FROM adaptive_coach_time_trials WHERE runner_id=? AND known_at<=? AND ended_at>=?
      ORDER BY ended_at DESC LIMIT 100`,u.id,now,addDays(todayLocal(new Date(now)),-43))
      .map(row=>({...row,source:'owner-attested',ownerAttested:true,continuous:true,maximal:true})),
    goal:r?{date:r.race_date,distanceM:r.distance_m,happenedAt:r.updated_at,knownAt:r.updated_at}:undefined,
  })});
}));

// A completed wizard may update the opted-in coach's availability. A newer
// manual coach edit wins; incomplete wizard answers cannot change an active plan.
function scheduleFromOnboarding(owner:string,profile:Timed<Profile>,now:string):Timed<Profile>{
  const onboarding=getProfile(owner);
  const own=onboarding?.confirmedMaxHr;
  const settings=get<{max_hr:number|null}>('SELECT max_hr FROM users WHERE id=?',owner)?.max_hr;
  if(own&&own.knownAt<=now&&(profile.maxHr===undefined||own.knownAt>profile.knownAt)){
    profile={...profile,maxHr:own.maxHr,maxHrSource:own.maxHrSource};
  }else if(profile.maxHr===undefined&&validProfileMaxHr(settings)){
    profile={...profile,maxHr:settings,maxHrSource:'unknown'};
  }
  const schedule=onboarding?.confirmedAdaptiveSchedule;
  if(!schedule||schedule.knownAt<=profile.knownAt||schedule.knownAt>now)return profile;
  const {runWeekdays,longRunDays,sessionsPerWeekOptions,minutes}=schedule;
  return {...profile,knownAt:schedule.knownAt,runWeekdays,longRunDays,sessionsPerWeekOptions,
    minutesByDay:profile.minutesByDay.map((m,i)=>runWeekdays.some(d=>d===i)?minutes??m:0)};
}
function buildPrivatePreview(owner:string,now:string,profile:Timed<Profile>,firstConsentAt:string) {
  const date=activityLocalDay(new Date(now),profile.timeZone);
  const ownerRuns=addConsentedRecordedRuns(owner,collect<Run>(owner,'run',now),profile,now);
  const training=addConsentedImportedRuns(owner,ownerRuns,profile,now);
  const history=summarizeRollingHistory({asOf:now,date,runs:training});
  const wellness=collect<Wellness>(owner,'wellness',now);
  const checkIns=collect<CheckIn>(owner,'check-in',now);
  const completedRaces=all<Timed<Goal>>(`SELECT date,distance_m AS distanceM,happened_at AS happenedAt,known_at AS knownAt
    FROM adaptive_coach_completed_races WHERE runner_id=? AND date>=? AND date<=? AND known_at<=?`,
    owner,addDays(date,-30),date,now);
  const goalRow=get<{race_date:string;distance_m:number;updated_at:string}>('SELECT race_date,distance_m,updated_at FROM goals WHERE runner_id=?',owner);
  const goal=goalRow?{date:goalRow.race_date,distanceM:goalRow.distance_m,happenedAt:goalRow.updated_at,knownAt:goalRow.updated_at}:undefined;
  const avail=all<{date:string;status:string}>('SELECT date,status FROM availability WHERE runner_id=? AND date BETWEEN ? AND ?',owner,date,addDays(date,6));
  const plannedRows=collect<Planned>(owner,'planned',now);
  const declared=getProfile(owner)?.confirmedRunningBackground;
  const plan=generateAdaptive({asOf:now,date,profile:scheduleFromOnboarding(owner,profile,now),goal,checkIns,completedRaces,runs:training,wellness,planned:plannedRows,
    initialBackground:declared?{answer:declared.answer,happenedAt:declared.knownAt,knownAt:declared.knownAt}:undefined,
    calibrationStartedOn:activityLocalDay(new Date(firstConsentAt),profile.timeZone),
    blockedDays:avail.filter(a=>a.status==='unavailable').map(a=>a.date),reducedDays:avail.filter(a=>a.status==='low').map(a=>a.date)});
  return {date,training,checkIns,completedRaces,goal,plannedRows,plan,history};
}
function captureDecision(owner:string,now:string,trigger:DecisionTrigger){
  try {
    if(!journalEnabledAt(owner))return;
    const profiles=collect<Profile>(owner,'profile',now);
    const profile=profiles.at(-1);
    if(profile)recordDecision(owner,buildPrivatePreview(owner,now,profile,profiles[0].knownAt).plan,trigger);
  } catch {
    // This optional private journal must not turn a successfully saved run into a
    // failed response. No IDs, measurements, or symptom details in the log.
    console.warn('[adaptive-coach] decision journal capture failed');
  }
}
adaptiveCoachRouter.put('/adaptive-coach/decision-history',route((req,res)=>{
  res.set('Cache-Control','private, no-store');
  const now=new Date().toISOString(),owner=req.user!.id;
  optIn(owner,now);
  valid(z.object({consent:z.literal(true)}).strict(),req.body);
  enableJournal(owner,now);
  captureDecision(owner,now,'enabled');
  res.json(readJournal(owner));
}));

adaptiveCoachRouter.get('/adaptive-coach',route((req,res)=>{
  const u=req.user!;
  res.set('Cache-Control','private, no-store');
  const now=new Date().toISOString();
  const profiles=collect<Profile>(u.id,'profile',now);
  const profile=profiles.at(-1);
  if(!profile) {
    // A dated goal can show a read-only route before coach consent. Do not query
    // workouts or wellness, and do not generate or save training sessions here.
    const goal=get<{date:string;distanceM:number}>(`SELECT race_date AS date,distance_m AS distanceM FROM goals WHERE runner_id=? AND updated_at<=?`,u.id,now);
    const macrocycle=goal?createMacrocycle({date:todayLocal(new Date(now)),phase:'foundation',focus:'balanced',status:'conservative',limitedByHistory:true,reasons:[]},goal):null;
    // Offer only self-entered scheduling choices. Never copy health data or consent from onboarding.
    const onboarding=getProfile(u.id);
    const prefs=onboarding?.answers;
    const hr=onboarding?.confirmedMaxHr;
    const accountMaxHr=u.max_hr;
    const hrDefaults=hr?{maxHr:hr.maxHr,maxHrSource:hr.maxHrSource}:validProfileMaxHr(accountMaxHr)?{maxHr:accountMaxHr,maxHrSource:'unknown'}:{};
    const focus=prefs?.aim==='faster'?'speed':prefs?.aim==='endurance'?'endurance':undefined;
    const counts=prefs?.daysOptions??(prefs?.days?[prefs.days]:[]);
    const longRunDays=prefs?.longRunWeekdays??legacyLongRunDays(prefs?.longRunDay);
    const runWeekdays=prefs?.runWeekdays??[];
    return res.json({profile:null,automaticHistory:PILOT_AUTO_HISTORY_STATUS,...(macrocycle?{macrocycle}:{}),
      ...(counts.length||longRunDays.length||runWeekdays.length||focus||'maxHr' in hrDefaults?{scheduleDefaults:{...hrDefaults,focus,sessionsPerWeekOptions:counts,longRunDays,...(runWeekdays.length?{runWeekdays,...(prefs?.weekdayTime?{minutesByDay:WEEKDAYS_MON0.map(d=>runWeekdays.includes(d)?Number(prefs.weekdayTime):0)}:{})}:{})}}:{})});
  }
  const {date,training,checkIns,completedRaces,goal,plannedRows,plan,history}=buildPrivatePreview(u.id,now,profile,profiles[0].knownAt);
  const from=addDays(date,-30);
  // Existing calendar workouts may contain downstream vendor-derived coaching.
  // Never read that table from this feature; compare owner-authored records only.
  const past=[...new Map(plannedRows.filter(r=>r.date>=from&&r.date<date).map(r=>[r.date,r])).values()];
  const events=training.filter(r=>r.date>=from&&r.date<date).map(r=>{
    // The comparison response only exposes the run facts it needs, not original splits.
    const {id,date,seconds,distanceM,avgHr,activityMaxHr,hard,perceivedActual,rpe,intervals,kind,happenedAt,knownAt}=r;
    return {id,date,seconds,distanceM,avgHr,activityMaxHr,hard,perceivedActual,rpe,intervals,kind,happenedAt,knownAt};
  });
  const {happenedAt:_,knownAt:__,...prefs}=scheduleFromOnboarding(u.id,profile,now);
  Reflect.deleteProperty(prefs,"maxHrConfidence");
  void _;void __;
  const macrocycle=createMacrocycle(plan,goal&&known(goal,now)?{date:goal.date,distanceM:goal.distanceM}:undefined);
  const racePreparation=macrocycle?racePreparationEvidence({outline:macrocycle,date,asOf:now,runs:training,finishes:listVerifiedRaceFinishes(u.id)}):null;
  const journal=readJournal(u.id);
  const decisionHistory=journal.enabledAt
    ? {...journal,observations:decisionObservations(journal,training,date,now)} : journal;
  res.json({profile:prefs,automaticHistory:PILOT_AUTO_HISTORY_STATUS,plan,weeklyMix:weeklyTrainingMix(plan,training,plannedRows),decisionHistory,macrocycle,racePreparation,goal:goal?{date:goal.date,distanceM:goal.distanceM}:null,comparison:comparePlan(past,events),
    loggedHistory:history.windows.filter(w=>w.observedRuns>0).map(w=>({days:w.days,from:w.from,through:w.through,runs:w.observedRuns,seconds:w.durationRecords===w.observedRuns?w.observedSeconds:null,distanceM:w.distanceRecords===w.observedRuns?w.observedDistanceM:null})),
    recorded:training.length,historySources:historySources(u.id,date,training,profile.importedHistoryConsent===true),completedRaces:completedRaces.map(({date,distanceM})=>({date,distanceM})),checkIn:checkIns.filter(c=>activityLocalDay(new Date(c.happenedAt),profile.timeZone)===date).at(-1)??null});
}));
adaptiveCoachRouter.post('/adaptive-coach/apply',route((req,res)=>{
  const body=valid(z.object({replace:z.boolean().optional()}).strict(),req.body);
  const replace=body.replace===true;
  const now=new Date().toISOString(),owner=req.user!.id;
  const profiles=collect<Profile>(owner,'profile',now);
  const profile=profiles.at(-1);
  if(!profile)throw new HttpError(409,t('Enable the RUNN coach first.'));
  const {date,plan}=buildPrivatePreview(owner,now,profile,profiles[0].knownAt);
  const to=addDays(date,6);
  if(plan.status==='hold')throw new HttpError(409,t('No RUNN coach sessions are ready to add to your calendar.'));
  const sessions=plan.sessions.filter(s=>s.date>=date&&s.date<=to&&s.minutes>0&&s.kind!=='rest'&&s.kind!=='race_review');
  if(!sessions.length)throw new HttpError(409,t('No RUNN coach sessions are ready to add to your calendar.'));
  const actualDays=new Set([
    ...listActivities(owner,{from:date,to}).filter(a=>a.isRun).map(a=>a.date),
    ...collect<Run>(owner,'run',now).map(r=>r.date).filter(day=>day>=date&&day<=to),
  ]);
  if(!sessions.some(s=>!actualDays.has(s.date)))throw new HttpError(409,t('No RUNN coach sessions are ready to add to your calendar.'));

  const paceLabel=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  const stepLabels:Record<NonNullable<Session['steps']>[number]['kind'],string>={
    warmup:t('Warm-up'),work:t('Work'),recovery:t('Recovery'),cooldown:t('Cool-down'),walk:t('Walk'),jog:t('Jog'),
  };
  let created=0,replaced=0,skipped=0;
  tx(()=>{
    if(replace)for(let i=0;i<7;i++){
      const day=addDays(date,i);
      if(actualDays.has(day))continue;
      const result=run('DELETE FROM workouts WHERE runner_id=? AND date=?',owner,day);
      replaced+=Number(result.changes);
    }
    for(const session of sessions){
      if(actualDays.has(session.date)){skipped++;continue;}
      const existing=get<{id:string}>('SELECT id FROM workouts WHERE runner_id=? AND date=?',owner,session.date);
      if(existing&&!replace){skipped++;continue;}
      if(existing){run('DELETE FROM workouts WHERE runner_id=? AND date=?',owner,session.date);replaced++;}
      if(session.kind==='rest'||session.kind==='race_review')continue;
      const kind=session.kind==='run_walk'?'easy':session.kind;
      const title=session.kind==='run_walk'?t('Run–walk'):({
        easy:t('Easy run'),long:t('Long run'),tempo:t('Tempo run'),intervals:t('Intervals'),recovery:t('Recovery run'),
      } as const)[kind];
      const steps=session.steps?.map(step=>stepLabels[step.kind]+' '+step.minutes+' '+t('min')).join(' · ');
      const notes=[
        session.rpe? t('Effort')+': '+session.rpe.join('–')+'/10':undefined,
        session.pace? t('Pace guidance')+': '+session.pace.map(paceLabel).join('–')+' min/km':undefined,
        session.hr? t('Heart rate guidance')+': '+session.hr.join('–')+' bpm':undefined,
        steps? t('Structure')+': '+steps:undefined,
      ].filter((x):x is string=>Boolean(x)).join('\n')||null;
      const distanceM=session.declaredDistanceM??null;
      const seconds=session.minutes*60;
      run(
        'INSERT INTO workouts (id,runner_id,date,kind,title,distance_m,duration_s,pace_s_per_km,notes,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        randomUUID(),owner,session.date,kind,title,distanceM,seconds,null,notes,now,
      );
      const plannedId=randomUUID();
      save(owner,'planned',{date:session.date,kind,seconds,...(distanceM==null?{}:{distanceM})},now,now,plannedId);
      created++;
    }
  });
  res.json({created,replaced,skipped,from:date,to});
}));
adaptiveCoachRouter.put('/adaptive-coach/profile',route((req,res)=>{
  const {consent,initialCheckIn,...profile}=valid(configured,req.body);void consent;
  const now=new Date().toISOString();
  const prior=collect<Profile>(req.user!.id,'profile',now).at(-1);
  if(profile.maxHr===undefined&&prior?.maxHr!==undefined){
    profile.maxHr=prior.maxHr;profile.maxHrSource=prior.maxHrSource;
  }
  profile.timeZone??=prior?.timeZone;
  // After the first setup a runner updates personal facts and consent only, never the plan settings.
  // Profiles saved before the current consent scope may be set up again.
  if(prior?.importedHistoryConsent===true){
    const current=scheduleFromOnboarding(req.user!.id,prior,now);
    for(const key of planSettings){
      if(profile[key]!==undefined&&JSON.stringify(profile[key])!==JSON.stringify(current[key]))
        throw new HttpError(403,t('Only the plan’s trainer can change the plan settings.'));
      Object.assign(profile,{[key]:current[key]});
    }
  }
  tx(()=>{
    save(req.user!.id,'profile',{...profile,maxHrConfidence:maxHrConfidence(profile)},now,now);
    if(!prior&&initialCheckIn)save(req.user!.id,'check-in',initialCheckIn,now,now);
  });
  captureDecision(req.user!.id,now,'profile');
  res.json({ok:true});
}));
adaptiveCoachRouter.post('/adaptive-coach/completed-race',route((req,res)=>{
  const now=new Date().toISOString(),u=req.user!.id;
  optIn(u,now);
  const result=valid(completedRace,req.body);
  const observed=stamp(result.date,now);
  run(`INSERT OR IGNORE INTO adaptive_coach_completed_races (runner_id,date,distance_m,happened_at,known_at)
       VALUES (?,?,?,?,?)`,u,result.date,result.distanceM,observed,now);
  captureDecision(u,now,'completed-race');
  res.json({ok:true});
}));
// A past benchmark is not a second workout or a prescribed maximal effort.
adaptiveCoachRouter.post('/adaptive-coach/time-trial',route((req,res)=>{
  const u=req.user!.id, now=new Date().toISOString();
  optIn(u,now);
  const x=valid(timeTrial,req.body);
  const at=new Date(x.endedAt).toISOString();
  if(at>now||at<addDays(todayLocal(new Date(now)),-365))throw new HttpError(400,t('Use a date within the past year.'));
  const find=get<{elapsed_s:number;distance_m:number;measurement:string;conditions_key:string}>(
    'SELECT elapsed_s,distance_m,measurement,conditions_key FROM adaptive_coach_time_trials WHERE runner_id=? AND ended_at=?',u,at);
  if(find&&(find.elapsed_s!==x.elapsedS||find.distance_m!==x.distanceM||find.measurement!==x.measurement||find.conditions_key!==x.conditionsKey))
    throw new HttpError(409,t('Check the RUNN coach fields.'));
  const outcome=run(`INSERT OR IGNORE INTO adaptive_coach_time_trials
    (runner_id,id,ended_at,known_at,elapsed_s,distance_m,measurement,conditions_key) VALUES (?,?,?,?,?,?,?,?)`,
    u,randomUUID(),at,now,x.elapsedS,x.distanceM,x.measurement,x.conditionsKey);
  res.json({inserted:Number(outcome.changes)});
}));
adaptiveCoachRouter.post('/adaptive-coach/check-in',route((req,res)=>{
  const now=new Date().toISOString(),u=req.user!.id;
  optIn(u,now);
  save(u,'check-in',valid(check,req.body),now,now);
  captureDecision(u,now,'check-in');
  res.json({ok:true});
}));
adaptiveCoachRouter.post('/adaptive-coach/runs',route((req,res)=>{
  const now=new Date().toISOString(),u=req.user!.id;
  optIn(u,now);
  const body=valid(z.object({ownData:z.literal(true),runs:z.array(record).min(1).max(200)}).strict(),req.body);
  const records=collect<Run>(u,'run',now);
  const profile=scheduleFromOnboarding(u,optIn(u,now),now);
  const key=(r:{date:string;seconds?:number;distanceM?:number})=>[r.date,r.seconds,r.distanceM??''].join(':');
  const seen=new Set(records.map(key));
  const staged=body.runs.map(r=>({r,at:stamp(r.date,now,profile.timeZone)}));
  let inserted=0;
  tx(()=> {
    for(const {r,at} of staged){
      if(seen.has(key(r))) continue;
      seen.add(key(r));
      const id=randomUUID();
      save(u,'run',{...r,id,...(activityPeakExceedsProfile(profile,r.activityMaxHr)?{internalHrReview:true}:{})},at,now,id);
      inserted++;
    }
  });
  if(inserted)captureDecision(u,now,'run');
  res.json({inserted});
}));
adaptiveCoachRouter.post('/adaptive-coach/planned',route((req,res)=>{
  const now=new Date().toISOString(),u=req.user!.id;
  optIn(u,now);
  const body=valid(z.object({ownData:z.literal(true),plans:z.array(planned).min(1).max(200)}).strict(),req.body);
  const today=todayLocal(new Date(now));
  if(body.plans.some(r=>r.date<addDays(today,-365)||r.date>addDays(today,365))) throw new HttpError(400,t('Use a date within one year.'));
  // A plan may target a future date; happened_at is when that plan record was entered.
  tx(()=>{for(const r of body.plans){
    const id=randomUUID();
    save(u,'planned',{...r,id},now,now,id);
  }});
  captureDecision(u,now,'planned');
  res.json({inserted:body.plans.length});
}));
adaptiveCoachRouter.post('/adaptive-coach/wellness',route((req,res)=>{
  const now=new Date().toISOString(),u=req.user!.id;
  optIn(u,now);
  const {ownData,...data}=valid(recovery,req.body);void ownData;
  save(u,'wellness',data,stamp(data.date,now),now);
  captureDecision(u,now,'wellness');
  res.json({ok:true});
}));
