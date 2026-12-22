import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRing, ringEffort, RING } from '../../src/lib/effortRing';

/** The same "random" numbers on every run. */
function seeded() {
  let s = 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function run(km: number | null, seconds = 6) {
  const ring = createRing(seeded());
  const effort = ringEffort(km === null ? null : km * 1000);
  let collisions = 0;
  for (let i = 0; i < seconds * 60; i++) collisions += ring.step(effort);
  return { collisions, particles: ring.particles };
}

test('on a rest day the ring keeps its shape and nothing collides', () => {
  const { collisions, particles } = run(null);
  assert.equal(collisions, 0);
  for (const p of particles) assert.ok(Math.abs(Math.hypot(p.x, p.y) - p.orbit) < 1);
});

test('the longer the run, the more collisions', () => {
  const counts = [0, 5, 10, 21, 42].map((km) => run(km).collisions);
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i] > counts[i - 1] * 1.1, counts.join(' '));
});

test('even on a marathon day the particles stay around the ring', () => {
  const { particles } = run(42);
  const near = particles.filter((p) => { const r = Math.hypot(p.x, p.y); return r > RING.line - 40 && r < RING.outer + 40; });
  assert.ok(near.length > particles.length * 0.9);
});
