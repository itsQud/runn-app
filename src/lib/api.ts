// Typed client for the app's backend (server/). All requests send the session cookie
// and the current language, so server messages come back translated.

import { getLang, t } from '../i18n/i18n';
import { nativePlatform, nativeApiRequest } from './nativeApi';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const headers=new Headers(rest.headers);
  headers.set('X-Runn-Lang',getLang());
  if (json!==undefined&&!headers.has('content-type')) headers.set('Content-Type','application/json');
  const request:RequestInit={credentials:'same-origin',...rest,headers,
    body:json!==undefined?JSON.stringify(json):rest.body};
  let status:number,raw:unknown;
  try {
    if(nativePlatform()){
      const response=await nativeApiRequest(path,request);
      status=response.status;
      try{raw=JSON.parse(response.body)}catch{raw={}}
    }else{
      const response=await fetch(path,request);
      status=response.status;
      raw=await response.json().catch(()=>({}));
    }
  } catch {
    throw new ApiError(0,t('Cannot reach the app server. Is it running (npm run dev)?'));
  }
  const body=(raw??{}) as T & {error?:string};
  if(status<200||status>=300)throw new ApiError(status,typeof body.error==='string'?body.error:t('Request failed ({status}).',{status}));
  return body;
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

// ---------- Shared types (mirror server responses) ----------

export type Role = 'runner' | 'trainer';
export type Units = 'km' | 'mi';

export interface Me {
  id: string;
  email: string;
  name: string;
  role: Role;
  units: Units;
  inviteCode?: string;
  coachId: string | null;
  maxHr: number | null;
  /** The Runn trainer writes this runner's plan (subscribed, no personal trainer). */
  aiCoach: boolean;
  /** Private server-side allowlist capability for the signed-in user only. */
  adaptiveCoachPilot?: boolean;
  runnTrainer: RunnTrainerInfo | null;
  level?: RunnerLevelInfo | null;
  language: 'lt' | 'en';
  isDemo: boolean;
  isAdmin?: boolean;
  /** Cards the admin hid for all of this user's groups. */
  hiddenSections?: string[];
  /** New-runner wizard: done, closed with X, or started. */
  profile?: { completed: boolean; dismissed: boolean; started: boolean } | null;
  /** Email when the daily update changes the plan (or suggests a change). */
  emailUpdates?: boolean;
  /** The catalog plan the runner trains with (null = the balanced default). */
  planId?: string | null;
  lastSyncAt: string | null;
}

export type Source = 'garmin' | 'strava' | 'suunto' | 'whoop' | 'oura';
export type WorkoutKind = 'easy' | 'long' | 'tempo' | 'intervals' | 'recovery' | 'race' | 'rest';
export type DayStatus = 'completed' | 'partial' | 'missed' | 'excused' | 'unplanned' | 'rest' | 'pending' | 'upcoming';
export type ActivityLabel = 'on_plan' | 'partial' | 'off_plan' | 'not_evaluated' | 'cross_training';
export type Outlook = 'on_track' | 'within_reach' | 'at_risk' | 'unknown';

export interface Activity {
  id: string;
  name: string;
  type: string;
  isRun: boolean;
  start: string;
  date: string;
  sources: Source[];
  distanceM?: number;
  durationS?: number;
  paceSPerKm?: number;
  avgHr?: number;
  maxHr?: number;
  elevationM?: number;
  calories?: number;
}

export interface LabeledActivity extends Activity {
  plan: { label: ActivityLabel; detail: string; planned: string | null };
}

export interface Workout {
  id: string;
  date: string;
  kind: WorkoutKind;
  title: string;
  distanceM?: number;
  durationS?: number;
  paceSPerKm?: number;
  notes?: string;
}

export interface Availability {
  date: string;
  status: 'unavailable' | 'low';
  note?: string | null;
}

export interface CalendarDay {
  date: string;
  workout: Workout | null;
  availability: Availability | null;
  activities: Activity[];
  status: DayStatus | null;
  detail: string | null;
}

export interface Goal {
  raceName: string;
  raceDate: string;
  distanceM: number;
  targetTimeS: number;
  surface?: 'road' | 'trail';
  finishOnly?: boolean;
}

export interface Adherence {
  rate: number | null;
  completed: number;
  partial: number;
  missed: number;
  excused: number;
  unplanned: number;
}

export interface GoalPrediction {
  outlook: Outlook;
  probability: number | null;
  predictedTimeS: number | null;
  currentTimeS: number | null;
  weeksToRace: number;
  currentVdot: number | null;
  projectedVdot: number | null;
  requiredVdot: number;
  factors: { impact: 'positive' | 'negative' | 'neutral'; text: string }[];
  /** Every number behind the prediction (server/analytics/fitness.ts → PredictionWorking). */
  working: {
    runsUsed: number;
    runsNeeded: number;
    method: 'heart_rate' | 'pace' | null;
    restingHr: number | null;
    maxHr: number | null;
    baseTimeS: number | null;
    avgWeeklyKm: number;
    longestRunKm: number;
    volumeTargetKm: number;
    longRunTargetKm: number;
    volumePenalty: number;
    longRunPenalty: number;
    raceWeeklyKm: number;
    raceLongestKm: number;
    racePenalty: number;
    gainPerWeek: number;
    reliability: number;
    reliabilityFrom: 'plan' | 'consistency';
    gain: number;
  };
}

export interface PredictionWeekAgo {
  asOf: string;
  predictedTimeS: number | null;
  currentTimeS: number | null;
  probability: number | null;
  vdot: number | null;
  avgWeeklyKm: number;
  runsLast7Days: number;
  kmLast7Days: number;
}

export interface RaceForecastEstimate {
  seconds: number; lowerSeconds: number; upperSeconds: number;
  confidence: 'low' | 'moderate'; rangeType: 'heuristic'; optimisticSeconds: number | null;
}
export interface RaceForecastDistance {
  distanceM: number; today: RaceForecastEstimate | null; future: RaceForecastEstimate | null;
  factors: string[]; change7dS: number | null;
  methods: { method: string; seconds: number; anchorDate: string; weight?: number | null }[];
}
export interface SavedRaceForecastComparison {
  finishId:string; raceDate:string; distanceM:number; actualSeconds:number;
  snapshot:null|{date:string;daysBefore:number;version:string;seconds:number;errorSeconds:number;absErrorPct:number};
}
export interface RaceForecast {
  savedComparisons?:SavedRaceForecastComparison[];
  version: string; asOf: string; goalDate: string | null;
  distances: RaceForecastDistance[];
  finishes: { id: string; date: string; distanceM: number; seconds: number }[];
  trainingWindows: { weeks: number; observedRunDays: number; weeksWithRuns: number; distanceM: number | null; longestM: number | null }[];
  cacheRuns: number;
  deviceHistoryEnabled: boolean;
}

export interface Insights {
  today: string;
  maxHr: number | null;
  fitness: { vdot: number; method: 'heart_rate' | 'pace'; basedOn: number; restingHr?: number; maxHr?: number } | null;
  predictions: { key: string; label: string; distanceM: number; timeS: number }[] | null;
  vdotTrend: { weekStart: string; vdot: number | null }[];
  weeks: { weekStart: string; plannedDistanceM: number; actualDistanceM: number; adherence: Adherence }[];
  adherence6w: Adherence;
  avgWeeklyKm: number;
  longestRunKm: number;
  goal: Goal | null;
  prediction: GoalPrediction | null;
  /** False when the runner's catalog plan doesn't fit their goal race. */
  planFitsGoal?: boolean;
  predictionWeekAgo: PredictionWeekAgo | null;
  raceForecast?: RaceForecast;
}

export interface RunnerOverview {
  runner: {
    id: string;
    name: string;
    email: string;
    units: Units;
    isDemo: boolean;
    lastSyncAt: string | null;
    connections: Record<Source, boolean>;
    profile?: { days?: number; daysOptions?: number[]; longRunWeekdays?: number[]; longRunDay?: 'sat' | 'sun' | 'weekday'; weekdayTime?: string; injury?: 'no' | 'past' | 'now'; aim?: string; race?: { surface: 'road' | 'trail' } } | null;
  };
  coach: { id: string; name: string } | null;
  canEditPlan: boolean;
  canEditAvailability: boolean;
}

export interface RosterRunner {
  id: string;
  name: string;
  email: string;
  isDemo: boolean;
  lastActivity: Activity | null;
  adherence6w: number | null;
  weekKm: number;
  weekPlannedKm: number;
  avgWeeklyKm: number;
  vdot: number | null;
  goal: Goal | null;
  prediction: { outlook: Outlook; probability: number | null; predictedTimeS: number | null } | null;
  recovery: { level: 'fair' | 'poor'; reasons: string[] } | null;
  alerts: { missedLastWeek: number; upcomingUnavailable: number; upcomingLow: number; planDaysAhead: number };
}

// ---------- Sleep and recovery (from Garmin) ----------

export interface WellnessDay {
  date: string;
  sleepS: number | null;
  deepS: number | null;
  remS: number | null;
  lightS: number | null;
  awakeS: number | null;
  sleepScore: number | null;
  restingHr: number | null;
  hrvMs: number | null;
  hrvStatus: string | null;
  bodyBattery: number | null;
  /** WHOOP recovery, 0–100 %. */
  recoveryScore?: number | null;
  /** WHOOP day strain, 0–21. */
  strain?: number | null;
  /** Oura readiness, 0–100, and body temperature against the runner's normal (°C). */
  readinessScore?: number | null;
  tempDeviation?: number | null;
  sleepStart?: string | null;
  sleepEnd?: string | null;
  sleepNeedS?: number | null;
  stages?: [number, number, number][] | null;
}

export interface SleepNight {
  date: string;
  start: string | null;
  end: string | null;
  sleepS: number | null;
  needS: number;
  /** [from, to, stage] in minutes after falling asleep; stage 0 deep, 1 light, 2 REM, 3 awake. */
  stages: [number, number, number][] | null;
}

export interface SleepSummary {
  nights: SleepNight[];
  needS: number;
  needFrom: 'garmin' | 'usual' | 'default';
  usualNeedS: number | null;
  lowS: number;
  highS: number;
  lastS: number | null;
  avgS: number | null;
  nightsWithData: number;
  debtS: number;
  shortNights: number;
  bedtime: { avg: number; spread: number } | null;
  wake: { avg: number; spread: number } | null;
  regularity: 'steady' | 'variable' | 'irregular' | null;
  verdict: 'enough' | 'short' | 'very_short' | null;
  tonight: { sleepS: number; bedtime: number; wake: number; window: [number, number] | null };
}

export type ReadinessLevel = 'good' | 'fair' | 'poor';

export interface Readiness {
  date: string;
  level: ReadinessLevel;
  reasons: string[];
  sleepS: number | null;
  sleepScore: number | null;
  restingHr: number | null;
  restingHrNormal: number | null;
  hrvMs: number | null;
  hrvNormal: [number, number] | null;
  bodyBattery: number | null;
  recoveryScore?: number | null;
  strain?: number | null;
  readinessScore?: number | null;
  tempDeviation?: number | null;
}

export interface WellnessOverview {
  readiness: Readiness | null;
  sleep: SleepSummary | null;
  days: WellnessDay[];
  garminConnected: boolean;
  /** Connected sources of sleep and recovery data: "Garmin", "WHOOP", "Oura". */
  sources?: string[];
}

// ---------- Runn trainer (subscription) ----------

export interface RunnTrainerInfo {
  active: boolean;
  status: 'active' | 'trialing' | 'past_due' | 'canceled' | 'incomplete' | null;
  renewsOn: string | null;
  endsOn: string | null;
  provider: 'stripe' | 'test' | 'demo' | 'beta' | 'admin' | 'trial' | null;
  /** Never had the Runn trainer: the first 30 days are free. */
  trialAvailable?: boolean;
  /** The runner left the Runn trainer: it stays off until they come back. */
  left?: boolean;
  autoMode: boolean;
  priceEur: number;
  billing: 'stripe' | 'test' | 'off';
}

/** Today's dish from the Runn trainer (one of the last 10 kept). */
export interface Recipe {
  id: string;
  date: string;
  createdAt: string;
  image: string | null;
  dayTip: string;
  title: string;
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  why: string;
  description: string;
  prepMinutes: number;
  servings: number;
  ingredients: { item: string; amount: string }[];
  steps: string[];
  nutrition: { kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number };
  nutritionScore: number;
  nutritionNote: string;
  fitScore: number;
  fitNote: string;
  vitamins: { name: string; why: string }[];
}

export interface ActivityInsight {
  activityId: string;
  headline: string;
  verdict: 'great' | 'good' | 'ok' | 'tough' | 'concern';
  summary: string;
  insights: { title: string; detail: string; metric: string | null; tone: 'positive' | 'neutral' | 'watch' }[];
  recommendations: string[];
  effort: 'easy' | 'moderate' | 'hard' | 'very_hard';
  recovery: string;
  createdAt: string;
}

export interface DailyRecommendation {
  date: string;
  decision: 'keep' | 'easier' | 'shorter' | 'rest' | 'move';
  headline: string;
  reason: string;
  todayWorkout: { kind: WorkoutKind; title: string; distanceKm: number | null; paceSPerKm: number | null; notes: string } | null;
  moveTo: string | null;
  planned: { kind: WorkoutKind; title: string; distanceM?: number } | null;
  status: 'suggested' | 'applied' | 'auto_applied' | 'dismissed' | 'undone';
  movedTo: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface CalendarInsight {
  headline: string;
  months: string;
  lastWeek: string;
  recentDays: string;
  ahead: string;
  focus: string[];
  watch: { date: string; note: string }[];
  createdAt: string;
  stale: boolean;
}

// ---------- AI coach ----------

export type CoachEngine = 'simple' | 'ai';
export type Quality = 'mixed' | 'intervals' | 'sprints' | 'hills' | 'tempo';

export interface AiPlanRequest {
  engine: CoachEngine;
  quality: Quality;
  weeks: number;
  daysPerWeek: number;
  daysPerWeekOptions?: number[];
  longRunDay: number | null;
  longRunDays?: number[];
  notes: string;
}

export interface AiPlan {
  id: string;
  status: 'draft' | 'applied';
  from: string;
  to: string;
  request: AiPlanRequest;
  engine: CoachEngine;
  costUsd?: number;
  assessment: string;
  message: string;
  weeks: { weekStart: string; focus: string; targetKm: number }[];
  workouts: Omit<Workout, 'id'>[];
  adjustments: string[];
  model: string;
  createdAt: string;
  appliedAt: string | null;
  replacesCount: number;
}

export interface AiCoachState {
  enabled: boolean;
  configured: boolean;
  hasGoal: boolean;
  generating: boolean;
  draft: AiPlan | null;
  current: AiPlan | null;
}

// ---------- Running level ----------

export type RunnerLevel = 'beginner' | 'recreational' | 'intermediate' | 'advanced';
export interface RunnerLevelInfo {
  level: RunnerLevel;
  source: 'auto' | 'manual';
  assessment: { level: RunnerLevel; reasons: string[]; runs: number; fromGarmin: number; assessedAt: string } | null;
}
