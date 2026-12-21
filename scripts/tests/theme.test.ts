import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('both HTML entry points are dark before any UI renders', () => {
  for (const path of ['index.html', 'public/privacy.html']) {
    assert.match(read(path), /<html\b[^>]*data-theme="dark"/);
  }
});

test('dark is the only theme, and an old saved choice is not read', () => {
  const themes = [...read('src/index.css').matchAll(/data-theme='([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(themes)], ['dark']);
  for (const path of ['src/main.tsx', 'public/privacy.html']) {
    assert.doesNotMatch(read(path), /runn-theme|dataset\.theme/);
  }
});
