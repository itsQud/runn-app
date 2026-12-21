import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express, { type ErrorRequestHandler } from 'express';
import { authRouter } from '../routes/auth.ts';
import { runnersRouter } from '../routes/runners.ts';
import { aiCoachRouter } from '../routes/aiCoach.ts';
import { HttpError } from '../auth.ts';
import { run, get } from '../db.ts';
import { getPlanCoverage, getWorkouts } from '../runnerData.ts';
import { addDays, todayLocal } from './dates.ts';

process.env.RUNN_TRAINER = '1'; // removed from the app; the server code still has its tests

test('calendar and activities ignore retroactive RUNN workouts and a late draft never edits yesterday', async () => {
  assert.equal(process.env.RUNN_DB, ':memory:');
  const app = express();
  app.use(express.json(), authRouter, runnersRouter, aiCoachRouter);
  const errors: ErrorRequestHandler = (e, _req, res, _next) => {
    res.status(e instanceof HttpError ? e.status : 500).json({ error: e.message });
  };
  app.use(errors);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    const signup = await fetch(base + '/auth/signup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'chronology@example.invalid', name: 'Synthetic chronology runner', password: 'synthetic-only-password' }),
    });
    assert.equal(signup.status, 201);
    const id = (await signup.json() as { user: { id: string } }).user.id;
    const headers = { Cookie: signup.headers.get('set-cookie')!.split(';')[0], 'Content-Type': 'application/json' };
    const call = (path: string, method = 'GET') => fetch(base + `/runners/${id}` + path, { method, headers });
    const date = todayLocal();
    const previous = addDays(date, -1), before = addDays(date, -2), next = addDays(date, 1);
    const stamp = new Date().toISOString();
    run("UPDATE users SET is_demo=1 WHERE id=?", id);
    run("INSERT INTO ai_plans (id,runner_id,status,from_date,to_date,request,result,model,created_at,applied_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
      'old',id,'applied',before,date,'{}','{}','test',stamp,stamp);
    run("INSERT INTO workouts (id,runner_id,date,kind,title,distance_m,updated_at) VALUES (?,?,?,?,?,?,?)",
      'retro',id,before,'easy','Incorrectly backfilled',9000,stamp);
    run("INSERT INTO workouts (id,runner_id,date,kind,title,distance_m,updated_at) VALUES (?,?,?,?,?,?,?)",
      'manual',id,previous,'easy','Legitimate manual workout',5000,new Date(Date.now()-86400_000).toISOString());
    for (const [activityId, day] of [['baseline', before], ['under-plan', date]]) {
      run("INSERT INTO activities (id,user_id,source,name,type,start_local,date,distance_m,duration_s) VALUES (?,?,?,?,?,?,?,?,?)",
        activityId,id,'garmin','Synthetic run','Running',day+'T06:00:00',day,5000,1800);
    }
    const hist = await (await call('/activities')).json() as { activities: { id: string; plan: { label:string } }[] };
    assert.equal(hist.activities.find((r) => r.id === 'baseline')?.plan.label, 'not_evaluated');
    assert.equal(hist.activities.find((r) => r.id === 'under-plan')?.plan.label, 'off_plan');
    const calendar = await (await call(`/calendar?from=${before}&to=${next}`)).json() as { days: { status: unknown; workout: unknown; activities: unknown[] }[] };
    assert.equal(calendar.days[0].status, null);
    assert.equal(calendar.days[0].workout, null);
    assert.equal(calendar.days[0].activities.length, 1);

    const draft = { workouts: [{date:previous,kind:'tempo',title:'Retroactive'}, {date:next,kind:'easy',title:'Future'}] };
    run("INSERT INTO ai_plans (id,runner_id,status,from_date,to_date,request,result,model,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      'late',id,'draft',previous,next,'{}',JSON.stringify(draft),'test',stamp);
    const applied = await call('/ai-coach/plans/late/apply','POST');
    assert.equal(applied.status,200,await applied.clone().text());
    assert.deepEqual(await applied.json(),{applied:1,from:date,to:next});
    assert.equal(get<{title:string}>('SELECT title FROM workouts WHERE id=?','manual')?.title,'Legitimate manual workout');
    assert.equal(getWorkouts(id,previous,next).find(x=>x.date===next)?.title,'Future');
    assert(getPlanCoverage(id).every((p)=>p.from>=date));
  } finally { server.closeAllConnections();server.close();await once(server,'close'); }
});
