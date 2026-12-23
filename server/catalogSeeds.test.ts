import test from 'node:test';
import assert from 'node:assert/strict';
import { get, run } from './db.ts';
import type { User } from './auth.ts';
import { CATALOG_SEEDS, ensureCatalogSeeds } from './catalogSeeds.ts';
import { approvePlan, catalog, cleanStyle, deletePlan, getPlan, planFitsGoal, styleProblem, updatePlan } from './plans.ts';

const ids = CATALOG_SEEDS.map((p) => p.id);
const env = { RUNN_ADMIN_EMAILS: 'cs_admin@example.invalid' };
const user = (id: string) => get<User>('SELECT * FROM users WHERE id = ?', id)!;

test('every proposed plan fits the plan form as it is and can be approved', () => {
  assert.equal(new Set(ids).size, ids.length);
  for (const { id, style } of CATALOG_SEEDS) {
    assert.deepEqual(cleanStyle(style), style, `${id}: nothing is cut or replaced`);
    assert.equal(styleProblem(style), null, id);
  }
});

test('the goal check matches what each plan says it is for', () => {
  const fits = Object.fromEntries(CATALOG_SEEDS.map(({ id, style }) => [id, [5000, 10000, 21097, 42195].filter((m) => planFitsGoal(style, m))]));
  assert.deepEqual(fits, {
    'nuo-ejimo-iki-5-km': [5000],
    'trys-begimai-per-savaite': [5000, 10000, 21097],
    'kontroliuojamas-slenkstis': [5000, 10000, 21097, 42195],
    'greitas-5-10-km': [5000, 10000, 21097],
    'kalvos-ir-jega': [5000, 10000, 21097, 42195],
    'maratono-istverme': [5000, 10000, 21097, 42195],
    'maratonas-be-30-km': [5000, 10000, 21097, 42195],
    '10-20-30': [5000],
  });
});

test('proposals wait for the admin, and edited or deleted ones are left alone', () => {
  ensureCatalogSeeds(env);
  assert.equal(getPlan(ids[0]), null, 'nobody to review them yet');

  run(`INSERT INTO users (id,email,name,role,password_hash,is_demo,created_at) VALUES ('cs_admin','cs_admin@example.invalid','Admin','trainer','synthetic',0,'2026-01-01')`);
  run(`UPDATE users SET is_admin = 1 WHERE id = 'cs_admin'`);
  ensureCatalogSeeds(env);
  for (const id of ids) assert.equal(getPlan(id)?.status, 'pending', id);
  assert.deepEqual(catalog(null, null).filter((p) => ids.includes(p.id)), [], 'runners do not see them before approval');

  const admin = user('cs_admin');
  deletePlan(admin, ids[0]);
  updatePlan(admin, ids[1], { ...CATALOG_SEEDS[1].style, pitch: 'Edited' });
  approvePlan(ids[1]);
  ensureCatalogSeeds(env);
  assert.equal(getPlan(ids[0]), null, 'a deleted plan does not come back');
  assert.equal(getPlan(ids[1])?.live?.pitch, 'Edited');
  assert.deepEqual(catalog(null, null).filter((p) => ids.includes(p.id)).map((p) => p.id), [ids[1]]);
});
