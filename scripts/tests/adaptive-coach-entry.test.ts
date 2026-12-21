import test from 'node:test';
import assert from 'node:assert/strict';
import { canOpenRunnCoach, defaultsToRunnCoach } from '../../src/lib/adaptiveCoachEntry.ts';
import { href, parseHash } from '../../src/router.ts';

test('RUNN coach is the one default weekly plan path for self-coached runners',()=>{
  const runner={role:'runner' as const,coachId:null};
  assert.equal(defaultsToRunnCoach({...runner,runnCoachEnabled:true}),true);
  assert.equal(defaultsToRunnCoach(runner),false);
  assert.equal(defaultsToRunnCoach({...runner,runnCoachEnabled:false}),false);
  const personallyCoached={...runner,coachId:'synthetic-trainer',runnCoachEnabled:false};
  assert.equal(defaultsToRunnCoach(personallyCoached),false);
  assert.equal(canOpenRunnCoach(personallyCoached),false);
  assert.equal(canOpenRunnCoach({role:'trainer',runnCoachEnabled:true}),false);
});

test('RUNN coach has one dedicated route without replacing Calendar or onboarding routes',()=>{
  assert.equal(parseHash(href.adaptiveCoach).name,'adaptive-coach');
  assert.equal(parseHash(href.calendar).name,'calendar');
  assert.equal(parseHash(href.welcome).name,'welcome');
  assert.equal(parseHash('#/adaptive-coach/another-account').name,'not-found');
});

// Include the calendar overlay in the normal RUNN regression suite.
import "./adaptive-calendar.test.ts";
