import test from 'node:test';
import assert from 'node:assert/strict';
import { get, run } from './db.ts';
import type { User } from './auth.ts';
import { ensureIgnoPlan, IGNO_PLAN_ID, ignoStyle } from './ignoPlan.ts';
import { runnCoachAvailable } from './adaptiveCoach/access.ts';
import { catalog, catalogPlanForWriting, choosePlan, cleanStyle, runnerPlan, updatePlan } from './plans.ts';
import { planName } from './planSwitch.ts';
import { addDays, todayLocal } from './analytics/dates.ts';

const user = (id: string) => get<User>('SELECT * FROM users WHERE id = ?', id)!;
const owner = () => get<{ author_id: string }>('SELECT author_id FROM plans WHERE id = ?', IGNO_PLAN_ID)?.author_id;
function insert(id: string, role: 'runner' | 'trainer', coach?: string) {
  run(`INSERT INTO users (id,email,name,role,password_hash,coach_id,is_demo,created_at) VALUES (?,?,?,?,?,?,0,?)`, id, id + '@example.invalid', id, role, 'synthetic', coach ?? null, '2026-01-01');
}
const env = { RUNN_ADAPTIVE_PLAN_AUTHOR_EMAIL: 'IP_IGNAS@example.invalid', RUNN_ADMIN_EMAILS: 'ip_admin@example.invalid' };

test('Igno planas belongs to its author only while they are a trainer or an admin', () => {
  insert('ip_ignas', 'runner');
  insert('ip_admin', 'trainer');
  ensureIgnoPlan(env);
  assert.equal(owner(), 'ip_admin', 'a runner cannot own it');
  run(`UPDATE users SET role = 'trainer' WHERE id = 'ip_ignas'`);
  ensureIgnoPlan(env);
  assert.equal(owner(), 'ip_ignas');
  ensureIgnoPlan({ RUNN_ADMIN_EMAILS: 'ip_admin@example.invalid' });
  assert.equal(owner(), 'ip_ignas', 'the admin fallback never takes it from a trainer');
});

test('Igno planas works like any other catalog plan', () => {
  insert('ip_self', 'runner');
  insert('ip_coached', 'runner', 'ip_admin');
  assert.equal(planName(IGNO_PLAN_ID), 'Igno planas');
  assert.equal(catalog(user('ip_self'), null).find((p) => p.id === IGNO_PLAN_ID)?.authorName, 'ip_ignas');
  assert.deepEqual(cleanStyle(ignoStyle()), ignoStyle(), 'it fits the plan form as it is');
  assert.equal(catalogPlanForWriting(IGNO_PLAN_ID)?.style.name, 'Igno planas');

  const tomorrow = addDays(todayLocal(), 1);
  run(`INSERT INTO workouts (id,runner_id,date,kind,title,updated_at) VALUES ('ip_w','ip_self',?,'easy','Easy','2026-01-01')`, tomorrow);
  for (const id of ['ip_self', 'ip_coached']) {
    choosePlan(user(id), IGNO_PLAN_ID);
    assert.equal(runnerPlan(id)?.id, IGNO_PLAN_ID);
    assert.equal(runnCoachAvailable(user(id)), false, 'it does not turn the RUNN coach on');
  }
  assert.ok(get('SELECT 1 FROM workouts WHERE id = ?', 'ip_w'), 'choosing a plan leaves the calendar alone');

  assert.throws(() => updatePlan(user('ip_self'), IGNO_PLAN_ID, ignoStyle()));
  assert.equal(updatePlan(user('ip_ignas'), IGNO_PLAN_ID, { ...ignoStyle(), pitch: 'Edited by its trainer' }).style.pitch, 'Edited by its trainer');
});

test('the first catalog text is replaced once, edited text stays', () => {
  const old = { ...ignoStyle(), pitch: 'Adaptyvus planas tavo tikslui: RUNN treneris kas savaitę jį perskaičiuoja pagal tavo bėgimus ir savijautą.', intensity: 4 };
  run('UPDATE plans SET live = ? WHERE id = ?', JSON.stringify(old), IGNO_PLAN_ID);
  ensureIgnoPlan(env);
  const row = get<{ data: string; live: string }>('SELECT data, live FROM plans WHERE id = ?', IGNO_PLAN_ID)!;
  assert.equal(JSON.parse(row.live).pitch, ignoStyle().pitch);
  assert.equal(JSON.parse(row.live).intensity, 4);
  assert.equal(JSON.parse(row.data).pitch, 'Edited by its trainer');
});
