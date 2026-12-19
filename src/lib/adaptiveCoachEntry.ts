type CoachCapability = { role:'runner'|'trainer'; adaptiveCoachPilot?:boolean; coachId?:string|null };
export const canOpenAdaptiveCoach = (me:CoachCapability):boolean => me.role==='runner'&&me.adaptiveCoachPilot===true;
export const defaultsToAdaptiveCoach = (me:CoachCapability):boolean => canOpenAdaptiveCoach(me)&&!me.coachId;
