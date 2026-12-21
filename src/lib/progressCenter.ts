import type { CoachData } from '../components/runner/AdaptiveCoach';
import type { CalendarDay } from './api';
import { addDays } from './format';
import { getLang, stored } from '../i18n/i18n';

type Session=NonNullable<CoachData['plan']>['sessions'][number];
export const coachDistance=(s:Session)=>s.targetDistanceM??s.habitual?.approxDistanceM??s.declaredDistanceM;
export const coachHeartRate=(s:Session,lt:boolean)=>s.hrCeiling!=null?(lt?'iki ':'up to ')+s.hrCeiling+' bpm':s.hr?s.hr.join('–')+' bpm':undefined;
/** Presentation only. Never infer rest, HR, distance, or a workout for a missing/held proposal. */
export function centerWeek(today:string,plan?:CoachData['plan'],saved?:CalendarDay[]){
  return Array.from({length:7},(_,i)=>{
    const date=addDays(today,i);
    const session=plan?.status!=='hold'?plan?.sessions.find(s=>s.date===date):undefined;
    const day=saved?.find(d=>d.date===date),workout=day?.workout;
    return {date,session,kind:session?.kind??workout?.kind??'',title:workout?stored(workout.title):undefined,
      running:session?session.minutes>0:!!workout&&workout.kind!=='rest',
      distanceM:session?coachDistance(session):workout?.distanceM,
      minutes:session?.minutes??(workout?.durationS!=null?workout.durationS/60:undefined),
      hr:session?coachHeartRate(session,getLang()==='lt'):undefined};
  });
}
