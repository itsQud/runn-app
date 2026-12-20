import { addDays, isDate } from '../analytics/dates.ts';
import { raceSpecificity, type RaceBand, type TrainingFocus } from './specificity.ts';
import type { Goal, Plan } from './engine.ts';

type Phase = 'base' | 'build' | 'specific' | 'taper' | 'race' | 'recovery';
type Emphasis = 'routine' | 'aerobic-base' | 'gradual-development' | 'short-repetitions' |
  'longer-repetitions' | 'sustained-control' | 'long-run-durability' | 'general-preparation' |
  'reduce-load' | 'race-review' | 'reassess-recovery';
export type Macrocycle = {
  version: 'macrocycle-0.1.0';
  goal: Goal;
  raceBand: RaceBand | 'custom';
  priority: TrainingFocus;
  weeklyStatus: Plan['status'];
  baseEvidence: 'recent-load-observed' | 'insufficient';
  reviewOn: string;
  phases: { phase: Phase; from: string; to: string; emphasis: Emphasis; conditional: boolean }[];
};

/** Offsets shared with the weekly decision. They are planning defaults, not safe prescriptions. */
export function goalWindows(distanceM: number) {
  const race = raceSpecificity(distanceM);
  return {
    specificDays: race?.buildDays ?? 56,
    taperDays: race?.taperDays ?? (distanceM >= 30000 ? 21 : distanceM >= 15000 ? 14 : 7),
    // General development is separate from the event-specific window. No extra load is assigned.
    developmentDays: race?.band === 'marathon' ? 42 : race?.band === 'half' ? 35 : 28,
    raceBand: race?.band ?? 'custom' as const,
  };
}

const emphasisByBand: Record<Macrocycle['raceBand'],Emphasis> = {
  '5k':'short-repetitions', '10k':'longer-repetitions', half:'sustained-control',
  marathon:'long-run-durability', custom:'general-preparation',
};

type Snapshot = Pick<Plan,'date'|'focus'|'status'|'phase'|'limitedByHistory'|'reasons'>;

/** Remaining course of preparation as of the real weekly decision, not a calendar writer. */
export function createMacrocycle(snapshot: Snapshot, goal?: Goal): Macrocycle | null {
  const {date} = snapshot;
  if (!goal || !isDate(goal.date) || addDays(goal.date,0)!==goal.date || goal.date<date ||
    !Number.isFinite(goal.distanceM) || goal.distanceM<=0 || snapshot.reasons.includes('adult-scope')) return null;
  const {specificDays,taperDays,developmentDays,raceBand} = goalWindows(goal.distanceM);
  const specific = addDays(goal.date,-specificDays);
  const taper = addDays(goal.date,-taperDays);
  const development = addDays(specific,-developmentDays);
  // A protected prior race can postpone all preparation. Do not promise when training may resume.
  const recovering = snapshot.phase==='post-race' && date<goal.date;
  const recheck = recovering ? addDays(date,1) : addDays(date,7);
  const reviewOn = recheck<goal.date ? recheck : goal.date;
  const firstPreparation = recovering ? recheck : date;
  const phases: Macrocycle['phases'] = [];
  function add(phase: Phase, from: string, to: string, emphasis: Emphasis, conditional: boolean) {
    if(from<=to) phases.push({phase,from,to,emphasis,conditional});
  }
  function prepare(phase: Phase, from: string, to: string, emphasis: Emphasis) {
    const start = from>firstPreparation ? from : firstPreparation;
    add(phase,start,to,emphasis,phase!=='base' || snapshot.status!=='normal' || snapshot.limitedByHistory);
  }
  if(recovering) add('recovery',date,date,'reassess-recovery',false);
  prepare('base',firstPreparation,addDays(development,-1),snapshot.limitedByHistory?'routine':'aerobic-base');
  prepare('build',development,addDays(specific,-1),'gradual-development');
  prepare('specific',specific,addDays(taper,-1),emphasisByBand[raceBand]);
  prepare('taper',taper,addDays(goal.date,-1),'reduce-load');
  add('race',goal.date,goal.date,'race-review',true);
  // Never infer that a goal was completed. Show a checkpoint, not a future return-to-run date.
  const after = addDays(goal.date,1);
  add('recovery',after,after,'reassess-recovery',true);
  return {version:'macrocycle-0.1.0',goal,raceBand,priority:snapshot.focus,weeklyStatus:snapshot.status,
    baseEvidence:snapshot.limitedByHistory?'insufficient':'recent-load-observed',reviewOn,phases};
}
