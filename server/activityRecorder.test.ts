import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptPosition, distanceBetween, isGpsPoint, summarizeTrack, type GpsPoint, type Sport} from '../src/lib/activityRecorder.ts';

const metersPerDegree = Math.PI * 6_371_008.8 / 180;
const point = (meters: number, sec: number, rest: Partial<GpsPoint> = {}): GpsPoint =>
  ({lat: 0, lon: meters / metersPerDegree, t: 1_800_000_000_000 + sec * 1_000, accuracy: 5, ...rest});
function sample(input: GpsPoint[], sport: Sport = 'run') {
  const clean: GpsPoint[] = [];
  for (const p of input) {
    const accepted = acceptPosition(clean, p, sport);
    if (accepted) clean.push(accepted);
  }
  return clean;
}
function near(actual: number, expected: number) {
  assert(Math.abs(actual - expected) < .001, `${actual} ≈ ${expected}`);
}

test('invalid, untrustworthy, duplicate and out-of-order GNSS samples do not enter the route', () => {
  const anchor = point(0, 0);
  assert(!isGpsPoint(point(0, 0, {lat: -100})));
  assert(!isGpsPoint(point(0, 0, {lon: NaN})));
  assert(!isGpsPoint(point(0, 0, {t: Infinity})));
  assert(!isGpsPoint(point(0, 0, {accuracy: -1})));
  assert.equal(acceptPosition([], point(0, 0, {accuracy: 31}), 'run'), null);
  assert.equal(acceptPosition([anchor], point(8, 0), 'run'), null);
  assert.equal(acceptPosition([anchor], point(8, -1), 'run'), null);
});
test('eliminates stationary jitter and implausible jumps without throwing away the next valid point', () => {
  const track = sample([point(0, 0), point(2, 1), point(500, 2), point(12, 4), point(18, 7)]);
  assert.deepEqual(track.map(p => p.t), [0,4,7].map(s => point(0,s).t));
  near(summarizeTrack(track, 7_000).distanceM, 18);
  assert.equal(sample([point(0, 0), point(12, 2)], 'walk').length, 1);
  assert.equal(sample([point(0, 0), point(12, 2)], 'run').length, 2);
});
test('summarizes contiguous measured movement and interpolates full and final partial splits', () => {
  const track = sample(Array.from({length: 66}, (_, i) => point(i * 20, i * 10)));
  const summary = summarizeTrack(track, 650_000);
  near(summary.distanceM, 1_300);
  near(summary.seconds, 650);
  near(summary.paceSecondsPerKm!, 500);
  assert.equal(summary.splits.length, 2);
  near(summary.splits[0].distanceM, 1_000);
  near(summary.splits[0].seconds, 500);
  near(summary.splits[1].distanceM, 300);
  near(summary.splits[1].seconds, 150);
});
test('manual pauses and long sample gaps never add distance or join splits', () => {
  const track = sample([point(0, 0), point(60, 10), point(900, 12, {breakBefore:true}),
    point(960, 22), point(4_000, 55), point(4_060, 65)]);
  assert.deepEqual(track.filter(p => p.breakBefore).map(p => p.t), [0,12,55].map(s => point(0,s).t));
  const result = summarizeTrack(track, 32_000);
  near(result.distanceM, 180);
  assert.equal(result.seconds, 32);
  assert.equal(result.splits.length, 3);
  result.splits.forEach(s => { near(s.distanceM, 60); near(s.seconds, 10); });
});
test('dateline crossings use the short arc', () => {
  const p = point(0, 0, {lon:179.9999});
  const q = point(0, 10, {lon:-179.9999});
  near(distanceBetween(p,q), metersPerDegree * .0002);
  assert.equal(sample([p,q]).length, 2);
});
test('closed routes retain segment lengths, and an empty track does not imply a pace', () => {
  const closed = summarizeTrack(sample([point(0,0),point(60,12),point(0,24)]), 24_000);
  near(closed.distanceM, 120);
  assert.equal(closed.splits.length, 1);
  assert.deepEqual(summarizeTrack([], 4_000), {distanceM:0,seconds:4,paceSecondsPerKm:null,splits:[]});
});
