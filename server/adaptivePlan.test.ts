import test from 'node:test';
import assert from 'node:assert/strict';
import { get, run } from './db.ts';
import type { User } from './auth.ts';
import { ADAPTIVE_PLAN_ID, ensureAdaptivePlan, migrateRunnersToAdaptivePlan, startOnAdaptivePlan } from './adaptivePlan.ts';
import { runnCoachAvailable } from './adaptiveCoach/access.ts';
import { catalog, catalogPlanForWriting, choosePlan, runnerPlan } from './plans.ts';
import { planName, planStatus } from './planSwitch.ts';
import { addDays, todayLocal } from './analytics/dates.ts';

const user = (id: string) => get<User>('SELECT * FROM users WHERE id = ?', id)!;
function insert(id: string, role: 'runner' | 'trainer', extra: { coach?: string; demo?: number; plan?: string } = {}) {
  run(`INSERT INTO users (id,email,name,role,password_hash,coach_id,is_demo,plan_id,created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    id, id + '@example.invalid', id, role, 'synthetic', extra.coach ?? null, extra.demo ?? 0, extra.plan ?? null, '2026-01-01');
}

test('Igno planas: migration, catalog row, author and who the RUNN coach plans for', () => {
  insert('ap_author', 'trainer');
  insert('ap_self', 'runner');
  insert('ap_coached', 'runner', { coach: 'ap_author' });
  insert('ap_demo', 'runner', { demo: 1 });
  run(`INSERT INTO plans (id,author_id,status,data,live,version,live_version,created_at,updated_at,approved_at)
    VALUES ('ap_other','ap_author','approved','{"name":"Other plan","pitch":"p"}','{"name":"Other plan","pitch":"p"}',1,1,'2026-01-01','2026-01-01','2026-01-01')`);
  insert('ap_catalog', 'runner', { plan: 'ap_other' });

  migrateRunnersToAdaptivePlan();
  assert.equal(runnCoachAvailable(user('ap_self')), true);
  assert.equal(runnCoachAvailable(user('ap_coached')), false);
  assert.equal(runnCoachAvailable(user('ap_demo')), false);
  assert.equal(runnCoachAvailable(user('ap_catalog')), false, 'a runner who picked another plan keeps it');

  // The migration runs once: a runner who later picks the balanced default is not moved back.
  choosePlan(user('ap_self'), null);
  migrateRunnersToAdaptivePlan();
  assert.equal(runnCoachAvailable(user('ap_self')), false);
  choosePlan(user('ap_self'), ADAPTIVE_PLAN_ID);
  assert.equal(runnCoachAvailable(user('ap_self')), true);

  // New self-coached runners start on it.
  insert('ap_new', 'runner');
  startOnAdaptivePlan('ap_new');
  assert.equal(runnCoachAvailable(user('ap_new')), true);

  // The catalog row belongs to the configured author.
  assert.equal(planName(ADAPTIVE_PLAN_ID), 'Igno planas');
  ensureAdaptivePlan({ RUNN_ADAPTIVE_PLAN_AUTHOR_EMAIL: 'AP_AUTHOR@example.invalid' });
  const listed = catalog(user('ap_self'), null).find((p) => p.id === ADAPTIVE_PLAN_ID);
  assert.equal(listed?.style.name, 'Igno planas');
  assert.equal(listed?.authorName, 'ap_author');
  insert('ap_admin', 'trainer');
  ensureAdaptivePlan({ RUNN_ADMIN_EMAILS: 'ap_admin@example.invalid' });
  assert.equal(get<{ author_id: string }>('SELECT author_id FROM plans WHERE id = ?', ADAPTIVE_PLAN_ID)?.author_id, 'ap_author', 'the admin fallback never takes the plan over');
  ensureAdaptivePlan({ RUNN_ADAPTIVE_PLAN_AUTHOR_EMAIL: 'ap_admin@example.invalid' });
  assert.equal(get<{ author_id: string }>('SELECT author_id FROM plans WHERE id = ?', ADAPTIVE_PLAN_ID)?.author_id, 'ap_admin');

  // An author who is only a runner cannot own it: the admin gets it, and the author gets it back as a trainer.
  const owner = () => get<{ author_id: string }>('SELECT author_id FROM plans WHERE id = ?', ADAPTIVE_PLAN_ID)?.author_id;
  insert('ap_ignas', 'runner');
  const env = { RUNN_ADAPTIVE_PLAN_AUTHOR_EMAIL: 'ap_ignas@example.invalid', RUNN_ADMIN_EMAILS: 'ap_admin@example.invalid' };
  run('UPDATE plans SET author_id = ? WHERE id = ?', 'ap_ignas', ADAPTIVE_PLAN_ID);
  ensureAdaptivePlan(env);
  assert.equal(owner(), 'ap_admin');
  run(`UPDATE users SET role = 'trainer' WHERE id = 'ap_ignas'`);
  ensureAdaptivePlan(env);
  assert.equal(owner(), 'ap_ignas');

  // It is never written ahead, and runners with a trainer cannot pick it.
  assert.throws(() => catalogPlanForWriting(ADAPTIVE_PLAN_ID), /not written ahead/);
  assert.throws(() => choosePlan(user('ap_coached'), ADAPTIVE_PLAN_ID), /without a trainer/);
  run('UPDATE users SET plan_id = ? WHERE id = ?', ADAPTIVE_PLAN_ID, 'ap_coached');
  assert.equal(runnerPlan('ap_coached'), null, 'a coached runner left on it gets the default style');

  // Switching to it ends the old block and clears the old plan's sessions from tomorrow on.
  const today = todayLocal();
  run(`INSERT INTO plan_assignments (id,runner_id,plan_id,plan_version,ai_plan_id,start_date,end_date,applied_by,applied_via,created_at)
    VALUES ('ap_block','ap_catalog','ap_other',1,NULL,?,?,'ap_catalog','runner',?)`, today, addDays(today, 41), new Date().toISOString());
  for (const [id, date, kind] of [['w1', today, 'easy'], ['w2', addDays(today, 1), 'long'], ['w3', addDays(today, 30), 'race']])
    run(`INSERT INTO workouts (id,runner_id,date,kind,title,updated_at) VALUES (?,?,?,?,?,?)`, id, 'ap_catalog', date, kind, kind, '2026-01-01');
  assert.ok(planStatus(user('ap_catalog'), 'ap_catalog').block, 'the catalog plan shows its block');
  choosePlan(user('ap_catalog'), ADAPTIVE_PLAN_ID);
  assert.equal(planStatus(user('ap_catalog'), 'ap_catalog').block, null);
  assert.equal(get<{ ended_at: string | null }>(`SELECT ended_at FROM plan_assignments WHERE id = 'ap_block'`)?.ended_at != null, true);
  const left = (get<{ d: string }>(`SELECT group_concat(id) AS d FROM (SELECT id FROM workouts WHERE runner_id = 'ap_catalog' ORDER BY date)`)?.d) ?? '';
  assert.equal(left, 'w1,w3', 'today and the race stay; tomorrow on goes');
});
