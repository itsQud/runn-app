import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import { getGoal } from './runnerData.ts';
import { levelInfo } from './runnerLevel.ts';
import { cleanAnswers, finishOnboarding, finishTimeEstimate, getProfile, levelFromAnswers, planRequestFromAnswers, profileForPlan, saveAnswers } from './onboarding.ts';

// These flows belong to the RUNN coach, which is off by default (server/adaptiveCoach/access.ts).
process.env.RUNN_ADAPTIVE_COACH = '1';

test('level table: weekly km × longest run; starting from zero is always beginner', () => {
  assert.equal(levelFromAnswers({ weeklyKm: 'none', longest: '18p' }), 'beginner', 'not running now');
  assert.equal(levelFromAnswers({ weeklyKm: '0_25', longest: 'lt5' }), 'beginner');
  assert.equal(levelFromAnswers({ weeklyKm: '0_25', longest: '10_18' }), 'recreational');
  assert.equal(levelFromAnswers({ weeklyKm: '25_45', longest: '18p' }), 'intermediate');
  assert.equal(levelFromAnswers({ weeklyKm: '45p', longest: '18p' }), 'advanced');
  assert.equal(levelFromAnswers({ aim: 'start', weeklyKm: '45p', longest: '18p' }), 'beginner');
});

test('first plan: weeks, days within the level limit, careful after injury', () => {
  const today = '2026-12-07';
  const race = { name: 'Vilnius', date: addDays(today, 70), distanceM: 21097, surface: 'road' as const, targetTimeS: null };
  const r = planRequestFromAnswers({ race, days: 5, longRunDay: 'sun', speedWork: 'intervals', injury: 'no' }, 'recreational', today);
  assert.equal(r.weeks, 10);
  assert.equal(r.daysPerWeek, 4, 'recreational allows at most 4 days');
  assert.equal(r.longRunDay, 6);
  assert.equal(r.quality, 'intervals');
  assert.equal(planRequestFromAnswers({ race: { ...race, date: addDays(today, 200) } }, 'advanced', today).weeks, 12, 'first block at most 12 weeks');
  assert.equal(planRequestFromAnswers({ aim: 'faster', speedWork: 'tempo', injury: 'past' }, 'intermediate', today).quality, 'mixed', 'no chosen speed work right after an injury');
  assert.equal(planRequestFromAnswers({ aim: 'start', days: 5 }, 'beginner', today).daysPerWeek, 3);
  assert.equal(planRequestFromAnswers({ aim: 'regular' }, 'recreational', today).weeks, 4);
});

test('self-coached onboarding saves level, race goal and profile for RUNN coach', () => {
  const u = createAccount({ name: 'Wizard Runner', email: `wiz-${Date.now()}@example.com`, role: 'runner', password: 'password1' });
  saveAnswers(u.id, { coaching: 'runn' });
  const answers = cleanAnswers({
    coaching: 'runn',
    hasRace: true,
    race: { name: 'Trail 25', date: addDays(todayLocal(), 60), distanceM: 25000, surface: 'trail', targetTimeS: null },
    weeklyKm: '25_45',
    longest: '10_18',
    days: 4,
    longRunDay: 'sat',
    weekdayTime: '45',
    injury: 'now',
    bogus: 'x',
  });
  const out = finishOnboarding(u, answers);
  assert.equal(out.level, 'intermediate');
  assert.equal(levelInfo(u.id).level, 'intermediate');
  assert.equal(out.request,null,'the built-in RUNN coach owns the weekly plan');
  const goal = getGoal(u.id)!;
  assert.equal(goal.surface, 'trail');
  assert.equal(goal.finishOnly, true);
  assert.ok(goal.targetTimeS > 7200, 'an estimated finish time for 25 km trail');
  assert.ok(getProfile(u.id)!.completedAt);
  const words = profileForPlan(u.id)!;
  assert.equal(words.weekdaySessionMaxMinutes, 45);
  assert.match(words.injury, /doctor/);
  assert.match(words.trailRace ?? '', /Trail/);
});

test('trainer path: no Runn trainer plan request; bad answers are dropped', () => {
  const u = createAccount({ name: 'Coached', email: `coached-${Date.now()}@example.com`, role: 'runner', password: 'password1' });
  assert.equal(finishOnboarding(u, cleanAnswers({ coaching: 'later', weeklyKm: 'none' })).request, null, 'decide later: no plan yet');
  assert.equal(finishOnboarding(u, cleanAnswers({ coaching: 'trainer', weeklyKm: '0_25', longest: 'lt5' })).request, null);
  assert.deepEqual(cleanAnswers({ days: 9, race: { name: 'x', date: '2000-01-01', distanceM: 5000 } }), {});
  assert.ok(finishTimeEstimate(5000, 'road', null, 25 * 60) > 25 * 60);
});

test('schedule checkbox answers round-trip and retain all alternatives across resume', () => {
  const u = createAccount({name:'Multi-answer Runner',email:'multi-answer-runner@example.invalid',role:'runner',password:'password1'});
  const selected=cleanAnswers({
    coaching:'runn',daysOptions:[5,2,4,3,5,45,'4'],longRunWeekdays:[6,5,0,2,0,7,'1'],weekdayTime:'45',
  });
  assert.deepEqual(selected.daysOptions,[2,3,4,5]);
  assert.deepEqual(selected.longRunWeekdays,[0,2,5,6]);
  saveAnswers(u.id,selected);
  // A later step that doesn't send schedule fields must not overwrite these choices.
  saveAnswers(u.id,cleanAnswers({injury:'no'}));
  const resumed=getProfile(u.id)!.answers;
  assert.deepEqual(resumed.daysOptions,[2,3,4,5]);
  assert.deepEqual(resumed.longRunWeekdays,[0,2,5,6]);
  assert.equal(finishOnboarding(u,resumed).request,null,'self-coached runners do not get a second weekly-plan writer');
  const draft=planRequestFromAnswers(resumed,levelInfo(u.id).level);
  assert.equal(draft.daysPerWeek,3,'all options are alternatives, not five assigned days');
  assert.deepEqual(draft.daysPerWeekOptions,[2,3,4,5]);
  assert.deepEqual(draft.longRunDays,[0,2,5,6]);
  assert.equal(draft.longRunDay,null,'multiple suitable weekdays are not collapsed to Saturday');
});

test('legacy single answers, weekday grouping, and deliberately cleared selections remain compatible', () => {
  const u = createAccount({name:'Legacy Schedule Runner',email:'legacy-schedule-runner@example.invalid',role:'runner',password:'password1'});
  const legacy=saveAnswers(u.id,cleanAnswers({days:4,longRunDay:'weekday',weekdayTime:'60'}));
  assert.deepEqual(legacy.answers.daysOptions,[4]);
  assert.deepEqual(legacy.answers.longRunWeekdays,[0,1,2,3,4]);
  const cleared=saveAnswers(u.id,cleanAnswers({daysOptions:[],longRunWeekdays:[]}));
  assert.deepEqual(cleared.answers.daysOptions,[]);
  assert.deepEqual(cleared.answers.longRunWeekdays,[]);
  assert.equal(planRequestFromAnswers({daysOptions:[5]},'beginner').daysPerWeek,3,'runner level cap still takes priority');
  const weekend=planRequestFromAnswers({days:3,longRunDay:'sat'},'recreational');
  assert.deepEqual(weekend.longRunDays,[5]);
  assert.equal(weekend.longRunDay,5);
});

test('quarter-hour questionnaire choices keep the exact minute budget for the plan',()=>{
  const u=createAccount({name:'Quarter hour runner',email:'quarter-tier@example.invalid',role:'runner',password:'password1'});
  for(const time of ['15','30','45','60','75','90']){
    const answers=cleanAnswers({coaching:'later',weekdayTime:time,runWeekdays:[0,2,4]});
    assert.equal(answers.weekdayTime,time);
    finishOnboarding(u,answers);
    assert.equal(profileForPlan(u.id)?.weekdaySessionMaxMinutes,Number(time));
  }
  assert.equal(cleanAnswers({weekdayTime:'72'}).weekdayTime,undefined);
});
