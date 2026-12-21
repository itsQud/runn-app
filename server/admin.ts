// Admin: user groups, which cards each group sees, visitor counts and the overview numbers.
//
// Groups: four built in (membership follows the account: runners, trainers, Runn trainer users,
// demo accounts) plus groups the admin creates and fills by hand. A card is shown to a user when
// at least one of their groups may see it; with no setting, every group sees every card.

import { createHash, randomUUID } from 'node:crypto';
import { HttpError, isAdmin, type User, USER_COLUMNS } from './auth.ts';
import { all, get, run, tx } from './db.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import { hasRunnTrainer, runnTrainerOffered, stillPaying, subscriptionInfo, trainerFreeForAll } from './subscription.ts';
import { t } from './i18n.ts';

export const BUILTIN_GROUPS = ['runners', 'trainers', 'runn_trainer', 'demo'] as const;
export type BuiltinGroup = (typeof BUILTIN_GROUPS)[number];

const builtinName = (g: BuiltinGroup) =>
  ({ runners: t('Runners'), trainers: t('Trainers'), runn_trainer: t('Runn trainer users'), demo: t('Demo accounts') })[g];

/** Every group this user is in (built-in ids and custom group ids). */
export function userGroups(user: Pick<User, 'id' | 'role' | 'is_demo'>): string[] {
  const groups: string[] = [user.role === 'trainer' ? 'trainers' : 'runners'];
  if (user.role === 'runner' && hasRunnTrainer(user)) groups.push('runn_trainer');
  if (user.is_demo) groups.push('demo');
  for (const r of all<{ group_id: string }>('SELECT group_id FROM user_group_members WHERE user_id = ?', user.id)) groups.push(r.group_id);
  return groups;
}

/** Cards this user should not see: hidden in every one of their groups. */
export function hiddenSections(user: Pick<User, 'id' | 'role' | 'is_demo'>): string[] {
  const groups = userGroups(user);
  const rows = all<{ group_id: string; section: string; visible: number }>(
    `SELECT group_id, section, visible FROM group_sections WHERE group_id IN (${groups.map(() => '?').join(',')})`,
    ...groups,
  );
  const hiddenIn = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.visible) continue;
    if (!hiddenIn.has(r.section)) hiddenIn.set(r.section, new Set());
    hiddenIn.get(r.section)!.add(r.group_id);
  }
  return [...hiddenIn].filter(([, gs]) => groups.every((g) => gs.has(g))).map(([s]) => s);
}

// ---------- Groups ----------

export function listGroups() {
  const counts = new Map(all<{ group_id: string; n: number }>('SELECT group_id, COUNT(*) AS n FROM user_group_members GROUP BY group_id').map((r) => [r.group_id, r.n]));
  const users = all<User>(`SELECT ${USER_COLUMNS} FROM users`);
  const builtinCount = (g: BuiltinGroup) =>
    users.filter((u) => (g === 'runners' ? u.role === 'runner' : g === 'trainers' ? u.role === 'trainer' : g === 'demo' ? u.is_demo : u.role === 'runner' && hasRunnTrainer(u))).length;
  const hidden = all<{ group_id: string; section: string }>('SELECT group_id, section FROM group_sections WHERE visible = 0');
  const hiddenOf = (id: string) => hidden.filter((h) => h.group_id === id).map((h) => h.section);
  return [
    ...BUILTIN_GROUPS.filter((g) => g !== 'runn_trainer' || runnTrainerOffered()).map((g) => ({ id: g, name: builtinName(g), builtin: true, members: builtinCount(g), hidden: hiddenOf(g) })),
    ...all<{ id: string; name: string }>('SELECT id, name FROM user_groups ORDER BY created_at').map((g) => ({ id: g.id, name: g.name, builtin: false, members: counts.get(g.id) ?? 0, hidden: hiddenOf(g.id) })),
  ];
}

const isGroup = (id: string) => (BUILTIN_GROUPS as readonly string[]).includes(id) || Boolean(get('SELECT 1 FROM user_groups WHERE id = ?', id));

export function createGroup(name: string) {
  const id = randomUUID();
  run('INSERT INTO user_groups (id, name, created_at) VALUES (?, ?, ?)', id, name, new Date().toISOString());
  return id;
}

export function deleteGroup(id: string) {
  if ((BUILTIN_GROUPS as readonly string[]).includes(id)) throw new HttpError(400, t('Built-in groups can’t be deleted.'));
  tx(() => {
    run('DELETE FROM group_sections WHERE group_id = ?', id);
    run('DELETE FROM user_groups WHERE id = ?', id);
  });
}

/** Saves which cards a group sees ({ section: visible }). */
export function setGroupSections(groupId: string, sections: Record<string, boolean>) {
  if (!isGroup(groupId)) throw new HttpError(404, t('Not found.'));
  tx(() => {
    for (const [section, visible] of Object.entries(sections)) {
      if (!/^[a-z][a-zA-Z.]{1,60}$/.test(section)) continue;
      run(
        'INSERT INTO group_sections (group_id, section, visible) VALUES (?, ?, ?) ON CONFLICT(group_id, section) DO UPDATE SET visible = excluded.visible',
        groupId,
        section,
        visible ? 1 : 0,
      );
    }
  });
}

/** Puts a user in exactly these custom groups (built-in membership follows the account). */
export function setUserGroups(userId: string, groupIds: string[]) {
  const custom = new Set(all<{ id: string }>('SELECT id FROM user_groups').map((g) => g.id));
  tx(() => {
    run('DELETE FROM user_group_members WHERE user_id = ?', userId);
    for (const g of groupIds) if (custom.has(g)) run('INSERT INTO user_group_members (group_id, user_id) VALUES (?, ?)', g, userId);
  });
}

// ---------- Users ----------

export function listUsers() {
  const users = all<User>(`SELECT ${USER_COLUMNS} FROM users ORDER BY created_at DESC`);
  const groupNames = new Map(listGroups().map((g) => [g.id, g.name]));
  return users.map((u) => {
    const sub = u.role === 'runner' ? subscriptionInfo(u) : null;
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      isDemo: Boolean(u.is_demo),
      isAdmin: isAdmin(u),
      createdAt: u.created_at,
      lastSyncAt: u.last_sync_at,
      groups: userGroups(u).map((id) => ({ id, name: groupNames.get(id) ?? id })),
      runnTrainer: sub && { active: sub.active, provider: sub.provider, status: sub.status, endsOn: sub.endsOn, renewsOn: sub.renewsOn },
      stillPaying: stillPaying(u.id),
    };
  });
}

// ---------- Visits ----------

/** Counts one visitor per day, without storing who: a salted hash of address + browser + day. */
export function recordVisit(ip: string, userAgent: string, signedIn: boolean) {
  const day = todayLocal();
  const salt = process.env.RUNN_VISIT_SALT ?? 'runn';
  const visitor = createHash('sha256').update(`${salt}|${day}|${ip}|${userAgent}`).digest('base64url').slice(0, 22);
  run(
    'INSERT INTO visits (day, visitor, signed_in) VALUES (?, ?, ?) ON CONFLICT(day, visitor) DO UPDATE SET signed_in = MAX(signed_in, excluded.signed_in)',
    day,
    visitor,
    signedIn ? 1 : 0,
  );
}

// ---------- Overview ----------

export function adminStats(today = todayLocal()) {
  const from = addDays(today, -29);
  const days = Array.from({ length: 30 }, (_, i) => addDays(from, i));
  const visitsByDay = new Map(all<{ day: string; n: number }>('SELECT day, COUNT(*) AS n FROM visits WHERE day >= ? GROUP BY day', from).map((r) => [r.day, r.n]));
  const signupsByDay = new Map(all<{ day: string; n: number }>('SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS n FROM users WHERE substr(created_at, 1, 10) >= ? GROUP BY day', from).map((r) => [r.day, r.n]));
  const purchasesByDay = new Map(
    all<{ day: string; n: number }>("SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS n FROM purchases WHERE provider = 'stripe' AND substr(created_at, 1, 10) >= ? GROUP BY day", from).map((r) => [r.day, r.n]),
  );
  const sum = (m: Map<string, number>, since: string) => [...m].filter(([d]) => d >= since).reduce((s, [, n]) => s + n, 0);

  const users = all<User>(`SELECT ${USER_COLUMNS} FROM users`);
  const runners = users.filter((u) => u.role === 'runner');
  const withTrainer = runners.filter((u) => hasRunnTrainer(u));
  const byProvider = (p: string) => withTrainer.filter((u) => subscriptionInfo(u).provider === p).length;
  const paid = get<{ n: number; eur: number }>("SELECT COUNT(*) AS n, COALESCE(SUM(amount_eur), 0) AS eur FROM purchases WHERE provider = 'stripe'")!;

  return {
    visitors: { today: visitsByDay.get(today) ?? 0, last7: sum(visitsByDay, addDays(today, -6)), last30: sum(visitsByDay, from) },
    signups: { last7: sum(signupsByDay, addDays(today, -6)), last30: sum(signupsByDay, from) },
    purchases: { total: paid.n, revenueEur: Math.round(paid.eur * 100) / 100, last30: sum(purchasesByDay, from) },
    users: { total: users.length, runners: runners.length, trainers: users.length - runners.length, demo: users.filter((u) => u.is_demo).length },
    runnTrainer: { total: withTrainer.length, paid: byProvider('stripe'), admin: byProvider('admin'), free: byProvider('beta') + byProvider('demo') + byProvider('test') + byProvider('trial'), freeForAll: trainerFreeForAll() },
    stillPaying: users.filter((u) => stillPaying(u.id)).length,
    daily: days.map((d) => ({ date: d, visitors: visitsByDay.get(d) ?? 0, signups: signupsByDay.get(d) ?? 0, purchases: purchasesByDay.get(d) ?? 0 })),
  };
}
