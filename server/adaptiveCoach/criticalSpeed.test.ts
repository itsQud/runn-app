import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateCriticalSpeed, type OwnerCriticalSpeedEffort} from './criticalSpeed.ts';

const asOf = '2027-01-20T12:00:00Z';
const efforts: OwnerCriticalSpeedEffort[] = [180, 300, 450, 720].map((elapsedS, i) => ({
  id: 'synthetic-' + i, source: 'owner-attested', ownerAttested: true, continuous: true, maximal: true,
  endedAt: `2027-01-${String(2 + i * 4).padStart(2, '0')}T10:00:00Z`,
  knownAt: `2027-01-${String(2 + i * 4).padStart(2, '0')}T11:00:00Z`,
  elapsedS, distanceM: elapsedS * 4.4 + 135, measurement: 'marked-track', conditionsKey: 'fixture-protocol',
}));
const fit = (rows = efforts, cutoff = asOf) => estimateCriticalSpeed({efforts:rows, asOf:cutoff});

test('experimental distance–elapsed-time fit recovers planted CS and D′, with stable leave-one-out', () => {
  const result = fit();
  assert.equal(result.status, 'experimental-estimate');
  assert.equal(result.criticalSpeedMps, 4.4);
  assert.equal(result.dPrimeM, 135);
  assert.equal(result.sampleCount, 4);
  assert.deepEqual(result.usedEffortIds, efforts.map(e => e.id));
  assert.deepEqual(result.diagnostics?.leaveOneOutCsRangeMps, [4.4, 4.4]);
  assert.equal(result.diagnostics?.leaveOneOutMaxRelativePredictionError, 0);
});

test('later-known, future and improperly timestamped observations cannot enter or conflict with an as-of fit', () => {
  const invalid = {...efforts[0], distanceM: 512, knownAt: '2027-01-25T10:00:00Z'};
  const future = {...efforts[0], id:'future', endedAt:'2027-01-21T10:00:00Z', knownAt:'2027-01-21T11:00:00Z'};
  const preknown = {...efforts[0], id:'impossible', knownAt:'2027-01-01T10:00:00Z'};
  assert.deepEqual(fit([...efforts, invalid, future, preknown]), fit());
  assert.equal(fit(efforts, '2027-01-14T10:30:00Z').reason, 'too-few-eligible-efforts');
  assert.equal(fit(efforts, '2027-01-14').reason, 'invalid-cutoff');
  for (const bad of ['2027-02-31T12:00:00Z','2027-13-01T12:00:00Z','2027-01-14T24:00:00Z']) {
    assert.equal(fit(efforts, bad).reason, 'invalid-cutoff');
  }
});

test('uncertain, non-maximal, provider and intermittent observations fail closed', () => {
  for (const patch of [{source:'provider'}, {ownerAttested:false}, {continuous:false}, {maximal:false},
    {conditionsKey:''}, {measurement:'gps-estimate'}, {elapsedS:45}, {distanceM:Infinity}]) {
    const bad = {...efforts[0],...patch} as OwnerCriticalSpeedEffort;
    const result = fit([bad,...efforts.slice(1)]);
    assert.equal(result.reason, 'too-few-eligible-efforts', JSON.stringify(patch));
    assert.equal(result.criticalSpeedMps, null);
    assert.equal(result.dPrimeM, null);
  }
});

test('old, almost simultaneous or insufficiently spread efforts are not qualifying coverage', () => {
  assert.equal(fit(efforts, '2027-03-20T12:00:00Z').sampleCount, 0);
  assert.equal(fit([...efforts,{...efforts[0],id:'same-session-new-id'}]).reason, 'efforts-too-close');
  assert.equal(fit(efforts.map((e,i)=>({...e,elapsedS:180+i*45,distanceM:(180+i*45)*4.4+135}))).reason, 'insufficient-duration-spread');
});

test('exact duplicates are idempotent, conflicting duplicates and incompatible conditions abstain', () => {
  assert.deepEqual(fit([...efforts,efforts[0]]),fit());
  assert.equal(fit([...efforts,{...efforts[0],distanceM:efforts[0].distanceM+1}]).reason, 'conflicting-duplicate');
  assert.equal(fit([{...efforts[0],conditionsKey:'different-route'},...efforts.slice(1)]).reason, 'incomparable-conditions');
  assert.equal(fit([{...efforts[0],measurement:'calibrated-treadmill'},...efforts.slice(1)]).reason, 'incomparable-conditions');
});

test('physical plausibility and residual gates withhold a number instead of repairing the input fit', () => {
  const negativeDPrime = efforts.map(e=>({...e,distanceM:e.elapsedS*4.4-60}));
  assert.equal(fit(negativeDPrime).reason, 'implausible-fit');
  const poorFit = efforts.map((e,i)=>({...e,distanceM:e.distanceM+(i===1?150:0)}));
  assert.equal(fit(poorFit).reason, 'poor-fit');
});

test('a highly linear but leverage-dependent fit still abstains under leave-one-out', () => {
  const unstable = efforts.map((e,i)=>({...e,distanceM:e.elapsedS*4.4+24+(i===0?50:0)}));
  const result = fit(unstable);
  assert.equal(result.reason,'unstable-fit');
  assert.deepEqual(result.usedEffortIds, []);
  assert.equal(result.criticalSpeedMps,null);
  assert.equal(result.dPrimeM,null);
});
