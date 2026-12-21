import test from 'node:test';
import assert from 'node:assert/strict';
import { activityLocalDay } from '../analytics/dates.ts';
import { activityPeakExceedsProfile,easyZoneFromMeasuredMax,maxHrConfidence } from './maxHeartRate.ts';
import { cleanAnswers } from '../onboarding.ts';

test('a session peak is a private review signal, not the athlete profile',()=>{
  const profile={maxHr:190,maxHrSource:'measurement' as const};
  assert.deepEqual(easyZoneFromMeasuredMax(profile),[114,152]);
  assert.equal(activityPeakExceedsProfile(profile,192),true);
  assert.equal(activityPeakExceedsProfile(profile,157),false);
  assert.equal(profile.maxHr,190);
  assert.equal(easyZoneFromMeasuredMax({maxHr:null}),undefined);
  assert.equal(activityPeakExceedsProfile({maxHr:null},192),false);
  assert.equal(maxHrConfidence({maxHr:192,maxHrSource:'device_estimate'}),'unverified');
  assert.equal(easyZoneFromMeasuredMax({maxHr:192,maxHrSource:'device_estimate'}),undefined);
});
test('onboarding preserves known and unknown without accepting an activity peak',()=>{
  const answers=cleanAnswers({maxHr:190,maxHrSource:'test',activityMaxHr:192});
  assert.equal(answers.maxHr,190);
  assert.equal(answers.maxHrSource,'test');
  assert.equal('activityMaxHr' in answers,false);
  assert.equal(cleanAnswers({maxHr:null,maxHrSource:'test'}).maxHr,null);
  assert.equal(cleanAnswers({maxHr:null,maxHrSource:'test'}).maxHrSource,undefined);
  assert.equal(cleanAnswers({maxHr:'192'}).maxHr,undefined);
});
test('runner local calendar day can differ across both midnight and a DST boundary',()=>{
  const at=new Date('2026-03-29T22:15:00Z');
  assert.equal(activityLocalDay(at,'Europe/Vilnius'),'2026-03-30');
  assert.equal(activityLocalDay(at,'America/Los_Angeles'),'2026-03-29');
});
