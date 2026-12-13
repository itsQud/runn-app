import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AttemptLimiter } from './rateLimit.ts';
import { hashPassword, verifyPassword } from './auth.ts';

test('after the allowed attempts, the next one waits until the window ends', () => {
  const l = new AttemptLimiter(3, 60_000);
  const t0 = 1_000_000;
  for (let i = 0; i < 3; i++) {
    assert.equal(l.blockedFor('a', t0), 0);
    l.hit('a', t0);
  }
  assert.equal(l.blockedFor('a', t0 + 1000), 59, 'blocked, seconds left');
  assert.equal(l.blockedFor('b', t0), 0, 'other keys are not affected');
  assert.equal(l.blockedFor('a', t0 + 60_001), 0, 'free again after the window');
  l.hit('c', t0);
  l.reset('c');
  assert.equal(l.blockedFor('c', t0), 0);
});

test('passwords are stored as salted scrypt hashes, never as the password', () => {
  const h1 = hashPassword('correct horse');
  const h2 = hashPassword('correct horse');
  assert.match(h1, /^scrypt\$/);
  assert.ok(!h1.includes('correct horse'));
  assert.notEqual(h1, h2, 'a new salt every time');
  assert.equal(verifyPassword('correct horse', h1), true);
  assert.equal(verifyPassword('wrong', h1), false);
});
