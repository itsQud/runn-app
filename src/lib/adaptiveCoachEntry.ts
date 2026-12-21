type CoachCapability = { role:'runner'|'trainer'; runnCoachEnabled?:boolean; coachId?:string|null };
export const canOpenRunnCoach = (me:CoachCapability):boolean => me.role==='runner'&&me.runnCoachEnabled===true;
export const defaultsToRunnCoach = (me:CoachCapability):boolean => canOpenRunnCoach(me)&&!me.coachId;
