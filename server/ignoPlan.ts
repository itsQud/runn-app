// "Igno planas" is an ordinary catalog plan: tried on, written, switched to and edited like any other.
// This file only puts it in the catalog and keeps its owner a trainer or an admin.
import { isAdmin, type User } from './auth.ts';
import { get, run } from './db.ts';
import { defaultStyle, type PlanStyle } from './plans.ts';

export const IGNO_PLAN_ID = 'igno-planas';

/** The first catalog text. The owner edits it later like any of their plans. */
export function ignoStyle(): PlanStyle {
  return {
    ...defaultStyle(),
    name: 'Igno planas',
    pitch: 'Daugiausia lengvi bėgimai, kas savaitę ilgas bėgimas ir šiek tiek greičio darbo.',
    description:
      'Didžiąją treniruočių dalį sudaro lengvi ir ilgi bėgimai, o tempo bėgimai, intervalai ir pagreitėjimai juos papildo. Krūvis didėja tolygiai, o prieš varžybas dvi savaites mažinamas.',
    tags: ['Lengvi bėgimai', 'Tolygus krūvis'],
    mix: { easy: 60, long: 20, tempo: 10, intervals: 5, sprints: 0, hills: 0, strides: 5 },
    progression: 'steady',
    recoveryEvery: 0,
    taperWeeks: 2,
  };
}

/** Ignas's account, the plan's author unless RUNN_ADAPTIVE_PLAN_AUTHOR_EMAIL names another. */
export const DEFAULT_IGNO_PLAN_AUTHOR = 'ignas.andriukevicius@gmail.com';

/** The configured or default author's email. */
function authorEmail(env: NodeJS.ProcessEnv) {
  return (env.RUNN_ADAPTIVE_PLAN_AUTHOR_EMAIL || DEFAULT_IGNO_PLAN_AUTHOR).trim().toLowerCase();
}
type Account = Pick<User, 'id' | 'email' | 'role' | 'is_admin'>;
const account = (where: string, value: string) => get<Account>(`SELECT id, email, role, is_admin FROM users WHERE ${where} = ? AND is_demo = 0`, value);
/** Only a trainer or an admin may own the plan, because the owner is who edits it. */
const mayOwn = (u: Account | undefined, admins: string[]) => Boolean(u && (u.role === 'trainer' || isAdmin(u) || admins.includes(u.email.toLowerCase())));

const adminEmails = (env: NodeJS.ProcessEnv) => (env.RUNN_ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);

/** The first configured admin with an account, else the oldest admin account. */
export function firstAdminId(env: NodeJS.ProcessEnv = process.env): string | undefined {
  for (const email of adminEmails(env)) {
    const u = account('lower(email)', email);
    if (u) return u.id;
  }
  return get<{ id: string }>('SELECT id FROM users WHERE is_admin = 1 AND is_demo = 0 ORDER BY created_at LIMIT 1')?.id;
}

/** Who the plan belongs to: the author if they are a trainer or an admin, else the first admin. */
function authorId(env: NodeJS.ProcessEnv, currentId?: string): string | undefined {
  const admins = adminEmails(env);
  const author = account('lower(email)', authorEmail(env));
  if (mayOwn(author, admins)) return author!.id;
  // Without the author, an owner who may still edit the plan keeps it.
  if (currentId && mayOwn(account('id', currentId), admins)) return currentId;
  return firstAdminId(env);
}

/** The text the plan was first created with; it promised weekly recalculation, which catalog plans don't do. */
const OLD_PITCH = 'Adaptyvus planas tavo tikslui: RUNN treneris kas savaitę jį perskaičiuoja pagal tavo bėgimus ir savijautą.';
/** Replaces that first text once; anything the owner has rewritten stays. */
function refreshText(json: string | null): string | null {
  if (!json) return json;
  const style = JSON.parse(json) as PlanStyle;
  if (style.pitch !== OLD_PITCH) return json;
  const { pitch, description, tags } = ignoStyle();
  return JSON.stringify({ ...style, pitch, description, tags });
}

/** Puts Igno planas in the catalog once it has an owner, and keeps the owner a trainer or an admin. */
export function ensureIgnoPlan(env: NodeJS.ProcessEnv = process.env) {
  const row = get<{ author_id: string; data: string; live: string | null }>('SELECT author_id, data, live FROM plans WHERE id = ?', IGNO_PLAN_ID);
  if (row) {
    const data = refreshText(row.data), live = refreshText(row.live);
    if (data !== row.data || live !== row.live) run('UPDATE plans SET data = ?, live = ? WHERE id = ?', data, live, IGNO_PLAN_ID);
  }
  const author = authorId(env, row?.author_id);
  if (!author) return;
  if (!row) {
    const now = new Date().toISOString();
    const data = JSON.stringify(ignoStyle());
    run(
      `INSERT INTO plans (id, author_id, status, data, live, version, live_version, created_at, updated_at, submitted_at, approved_at)
       VALUES (?, ?, 'approved', ?, ?, 1, 1, ?, ?, ?, ?)`,
      IGNO_PLAN_ID, author, data, data, now, now, now, now,
    );
  } else if (row.author_id !== author) {
    run('UPDATE plans SET author_id = ? WHERE id = ?', author, IGNO_PLAN_ID);
  }
}
