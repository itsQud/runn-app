import test from 'node:test';
import assert from 'node:assert/strict';
import { canOpenAdaptiveCoach, defaultsToAdaptiveCoach } from '../../src/lib/adaptiveCoachEntry.ts';
import { href, parseHash } from '../../src/router.ts';

test('adaptive is the default for eligible independent runners, not for unentitled or personally coached runners',()=>{
  const runner={role:'runner' as const,coachId:null};
  assert.equal(defaultsToAdaptiveCoach({...runner,adaptiveCoachPilot:true}),true);
  assert.equal(defaultsToAdaptiveCoach(runner),false);
  assert.equal(defaultsToAdaptiveCoach({...runner,adaptiveCoachPilot:false}),false);
  const personallyCoached={...runner,coachId:'synthetic-trainer',adaptiveCoachPilot:true};
  assert.equal(defaultsToAdaptiveCoach(personallyCoached),false);
  assert.equal(canOpenAdaptiveCoach(personallyCoached),true,'personal owner can still review or remove their own opt-in preview');
  assert.equal(canOpenAdaptiveCoach({role:'trainer',adaptiveCoachPilot:true}),false);
});

test('adaptive preview has its own link without replacing Calendar or onboarding routes',()=>{
  assert.equal(parseHash(href.adaptiveCoach).name,'adaptive-coach');
  assert.equal(parseHash(href.calendar).name,'calendar');
  assert.equal(parseHash(href.welcome).name,'welcome');
  assert.equal(parseHash('#/adaptive-coach/another-account').name,'not-found');
});

// Include the calendar overlay in the normal RUNN regression suite.
import "./adaptive-calendar.test.ts";
