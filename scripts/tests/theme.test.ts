import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyStoredTheme, setTheme, storedTheme } from '../../src/theme.ts';

test('a fresh or invalid preference is dark; deliberate choices apply on reload', (ctx) => {
  const values = new Map<string, string>();
  const attributes = new Map<string, string>();
  const dataset: Record<string, string> = {};
  const events: string[] = [];
  const stub = (key: string, value: unknown) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    ctx.after(() => previous ? Object.defineProperty(globalThis, key, previous) : Reflect.deleteProperty(globalThis, key));
  };
  stub('localStorage', {
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => values.set(key, value),
  });
  stub('document', { documentElement: { dataset }, querySelector: () => ({ setAttribute: (key: string, value: string) => attributes.set(key, value) }) });
  stub('window', { dispatchEvent: (e: Event) => events.push(e.type) });
  assert.equal(storedTheme(), 'dark');
  applyStoredTheme();
  assert.equal(dataset.theme, 'dark');
  assert.equal(attributes.get('content'), '#101712');
  setTheme('runn');
  assert.deepEqual(events, ['runn-theme']);
  assert.equal(values.get('runn-theme'), 'runn');
  applyStoredTheme();
  assert.equal(dataset.theme, 'runn');
  values.set('runn-theme', 'ocean');
  applyStoredTheme();
  assert.equal(dataset.theme, 'ocean');
  values.set('runn-theme', 'unknown');
  applyStoredTheme();
  assert.equal(dataset.theme, 'dark');
});

test('both HTML entry points default to dark before any UI renders', () => {
  for (const relativePath of ['../../index.html', '../../public/privacy.html']) {
    const html = readFileSync(new URL(relativePath, import.meta.url), 'utf8');
    assert.match(html, /<html\b[^>]*data-theme="dark"/);
  }
});
