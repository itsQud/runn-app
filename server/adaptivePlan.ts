// "Igno planas": Ignas's RUNN coach (server/adaptiveCoach/) offered as one plan in the catalog.
// Runners on it get a rolling week from the RUNN coach instead of weeks written ahead by the Runn
// trainer. Other catalog plans keep the "try it on" and switch flow. See docs/PLANS-AND-PRICING.md.
import { ADAPTIVE_PLAN_ID } from './adaptiveCoach/access.ts';
import { all, get, getSetting, run, setSetting } from './db.ts';
import { defaultStyle, type PlanStyle } from './plans.ts';

export { ADAPTIVE_PLAN_ID };

/** The catalog text for Igno planas. The author can edit it later like any of their plans. */
export function adaptiveStyle(): PlanStyle {
  return {
    ...defaultStyle(),
    name: 'Igno planas',
    pitch: 'Adaptyvus planas tavo tikslui: RUNN treneris kas savaitę jį perskaičiuoja pagal tavo bėgimus ir savijautą.',
    description:
      'Planas, kuris prisitaiko prie tavęs. RUNN treneris kas savaitę sudaro ateinančias 7 dienas pagal tavo tikslą, pasirinktas dienas ir laiką, atliktus bėgimus ir savijautą. Kelias iki varžybų suskirstytas į etapus (bazė, ugdymas, specifinis pasiruošimas, krūvio mažinimas), o skausmas, nuovargis ar neseniai bėgtos varžybos krūvį sumažina. Laikrodžio istorija naudojama tik tavo sutikimu.',
    tags: ['Adaptyvus', 'Slenkantis'],
    mix: { easy: 60, long: 20, tempo: 10, intervals: 5, sprints: 0, hills: 0, strides: 5 },
    progression: 'steady',
    recoveryEvery: 0,
    taperWeeks: 2,
  };
}

/** Ignas's account, the plan's author unless RUNN_ADAPTIVE_PLAN_AUTHOR_EMAIL names another. */
export const DEFAULT_ADAPTIVE_PLAN_AUTHOR = 'ignas.andriukevicius@gmail.com';

/** Who the plan belongs to: the configured or default author, else the first admin in RUNN_ADMIN_EMAILS. */
function authorEmail(env: NodeJS.ProcessEnv) {
  return (env.RUNN_ADAPTIVE_PLAN_AUTHOR_EMAIL || DEFAULT_ADAPTIVE_PLAN_AUTHOR).trim().toLowerCase();
}
function authorId(env: NodeJS.ProcessEnv): string | undefined {
  const emails = [authorEmail(env), ...(env.RUNN_ADMIN_EMAILS ?? '').split(',')]
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  for (const email of emails) {
    const u = get<{ id: string }>('SELECT id FROM users WHERE lower(email) = ? AND is_demo = 0', email);
    if (u) return u.id;
  }
  return undefined;
}

/** Puts Igno planas in the catalog once its author has an account; keeps the author in step with the setting. */
export function ensureAdaptivePlan(env: NodeJS.ProcessEnv = process.env) {
  const author = authorId(env);
  if (!author) return;
  const row = get<{ author_id: string }>('SELECT author_id FROM plans WHERE id = ?', ADAPTIVE_PLAN_ID);
  const now = new Date().toISOString();
  if (!row) {
    const data = JSON.stringify(adaptiveStyle());
    run(
      `INSERT INTO plans (id, author_id, status, data, live, version, live_version, created_at, updated_at, submitted_at, approved_at)
       VALUES (?, ?, 'approved', ?, ?, 1, 1, ?, ?, ?, ?)`,
      ADAPTIVE_PLAN_ID, author, data, data, now, now, now, now,
    );
  } else if (row.author_id !== author && get('SELECT 1 FROM users WHERE id = ? AND lower(email) = ?', author, authorEmail(env))) {
    run('UPDATE plans SET author_id = ? WHERE id = ?', author, ADAPTIVE_PLAN_ID);
  }
}

const MIGRATION = 'migration.adaptive-plan.v1';

/**
 * Since 21 December 2026 every self-coached runner without a catalog plan trained on the RUNN coach.
 * Once, give those runners Igno planas so nothing changes for them; runners who had picked another
 * catalog plan go back to it.
 */
export function migrateRunnersToAdaptivePlan() {
  if (getSetting<string>(MIGRATION)) return;
  const now = new Date().toISOString();
  const ids = all<{ id: string }>(`SELECT id FROM users WHERE role = 'runner' AND is_demo = 0 AND coach_id IS NULL AND plan_id IS NULL`);
  for (const { id } of ids) run('UPDATE users SET plan_id = ?, plan_since = ? WHERE id = ?', ADAPTIVE_PLAN_ID, now, id);
  setSetting(MIGRATION, now);
}

/** New self-coached runners start on Igno planas; they can switch in the catalog. */
export function startOnAdaptivePlan(userId: string) {
  run(
    `UPDATE users SET plan_id = ?, plan_since = ? WHERE id = ? AND role = 'runner' AND is_demo = 0 AND coach_id IS NULL AND plan_id IS NULL`,
    ADAPTIVE_PLAN_ID, new Date().toISOString(), userId,
  );
}
