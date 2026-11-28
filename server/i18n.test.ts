import assert from 'node:assert/strict';
import { test } from 'node:test';
import { num, t, tn, withLang } from './i18n.ts';

const days = (n: number) => tn(n, '{n} day ago', '{n} days ago');

test('Lithuanian plural forms follow 1 / 2–9 / 0,10–20 rules', () => {
  withLang('lt', () => {
    const forms = Object.fromEntries([1, 2, 5, 9, 10, 11, 15, 21, 22, 25, 30, 101, 111].map((n) => [n, tn(n, '{n} week to go: expected fitness gain +{gain} at {pct}% plan adherence.', '{n} weeks to go: expected fitness gain +{gain} at {pct}% plan adherence.', { gain: 1, pct: 80 }).split(':')[0]]));
    assert.deepEqual(forms, {
      1: 'Liko 1 savaitė', 2: 'Liko 2 savaitės', 5: 'Liko 5 savaitės', 9: 'Liko 9 savaitės', 10: 'Liko 10 savaičių',
      11: 'Liko 11 savaičių', 15: 'Liko 15 savaičių', 21: 'Liko 21 savaitė', 22: 'Liko 22 savaitės', 25: 'Liko 25 savaitės',
      30: 'Liko 30 savaičių', 101: 'Liko 101 savaitė', 111: 'Liko 111 savaičių',
    });
  });
});

test('English stays English, interpolation and numbers follow the language', () => {
  withLang('en', () => {
    assert.equal(t('{field} is required.', { field: t('Email') }), 'Email is required.');
    assert.equal(days(1), '1 day ago'); // not in the dictionary: plain English plural
    assert.equal(num(12.5), '12.5');
  });
  withLang('lt', () => {
    assert.equal(t('{field} is required.', { field: t('Email') }), 'Užpildykite lauką „El. paštas“.');
    assert.equal(num(12.5), '12,5');
  });
});
