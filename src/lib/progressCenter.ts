import type { CalendarDay } from './api';
import { addDays } from './format';
import { stored } from '../i18n/i18n';

/** Presentation only. Never infer rest, distance, or a workout for a day without one. */
export function centerWeek(today:string,saved?:CalendarDay[]){
  return Array.from({length:7},(_,i)=>{
    const date=addDays(today,i);
    const workout=saved?.find(d=>d.date===date)?.workout;
    return {date,kind:workout?.kind??'',title:workout?stored(workout.title):undefined,
      running:!!workout&&workout.kind!=='rest',
      distanceM:workout?.distanceM,
      minutes:workout?.durationS!=null?workout.durationS/60:undefined};
  });
}
