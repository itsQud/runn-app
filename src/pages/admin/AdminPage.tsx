// Admin: overview numbers, users and their groups, and which cards
// each group sees. Only admins reach it (#/admin/...).
import { useMemo, useState } from 'react';
import { api, errorText } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { formatDate } from '../../lib/format';
import { SECTION_PAGES } from '../../lib/sections';
import { locale, num, t } from '../../i18n/i18n';
import { Card, CardTitle, ErrorNote, Field, Icon, Loading, MainCard, Page, PageHeader, PageTabs } from '../../components/ui';
import { btn, inputClass } from '../../components/styles';
import { TranslationsAdmin } from './TranslationsAdmin';
import { TrainerSettings } from './TrainerSettings';
import { RequestLogs } from './RequestLogs';
import { AdminPlans } from '../plans/AdminPlans';

import type { AdminTab } from '../../router';
const ADMIN_TABS: AdminTab[] = ['overview', 'users', 'groups', 'plans', 'trainer-settings', 'translations', 'sync-log', 'claude-log'];

interface Stats {
  visitors: { today: number; last7: number; last30: number };
  signups: { last7: number; last30: number };
  purchases: { total: number; revenueEur: number; last30: number };
  users: { total: number; runners: number; trainers: number; demo: number };
  stillPaying: number;
  daily: { date: string; visitors: number; signups: number; purchases: number }[];
}

interface Group {
  id: string;
  name: string;
  builtin: boolean;
  members: number;
  hidden: string[];
}

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'runner' | 'trainer';
  isDemo: boolean;
  isAdmin: boolean;
  createdAt: string;
  lastSyncAt: string | null;
  groups: { id: string; name: string }[];
  stillPaying: boolean;
}

const TAB_META: Record<AdminTab, { label: () => string; icon: string }> = {
  overview: { label: () => t('Overview'), icon: 'insights' },
  users: { label: () => t('Users'), icon: 'group' },
  groups: { label: () => t('Groups & cards'), icon: 'dashboard_customize' },
  plans: { label: () => t('Training plans'), icon: 'list_alt' },
  'trainer-settings': { label: () => t('Training intensity'), icon: 'tune' },
  translations: { label: () => t('Translations'), icon: 'translate' },
  'sync-log': { label: () => t('Sync log'), icon: 'sync' },
  'claude-log': { label: () => t('Claude log'), icon: 'smart_toy' },
};

export function AdminPage({ tab }: { tab: AdminTab }) {
  return (
    <Page>
      <PageHeader eyebrow={t('Admin')} title={TAB_META[tab].label()} />
      <PageTabs label={t('Admin')} tabs={ADMIN_TABS.map((id) => ({ key: id, label: TAB_META[id].label(), icon: TAB_META[id].icon, href: `#/admin/${id}`, active: id === tab }))} />
      {tab === 'overview' && <Overview />}
      {tab === 'users' && <Users />}
      {tab === 'groups' && <Groups />}
      {tab === 'plans' && <AdminPlans />}
      {tab === 'trainer-settings' && <TrainerSettings />}
      {tab === 'translations' && <TranslationsAdmin />}
      {tab === 'sync-log' && <RequestLogs key="sync" kind="sync" />}
      {tab === 'claude-log' && <RequestLogs key="claude" kind="claude" />}
      <AppVersion />
    </Page>
  );
}

/** Which release is live: version from package.json and the git commit (docs/RELEASING.md). */
function AppVersion() {
  const { data } = useApi<{ version: string; commit: string | null; startedAt: string }>('/api/admin/version');
  if (!data) return null;
  return (
    <p className="text-xs font-label text-on-surface-variant tabular-nums">
      {t('Version')} {data.version}
      {data.commit && <> · <a className="underline hover:text-on-surface" href={`https://github.com/itsQud/runn-app/commit/${data.commit}`} target="_blank" rel="noreferrer">{data.commit}</a></>}
      {' · '}{t('running since')} {new Date(data.startedAt).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
    </p>
  );
}

// ---------- Overview ----------

function Kpi({ icon, label, value, note }: { icon: string; label: string; value: string; note?: string }) {
  return (
    <Card className="card-pad">
      <p className="flex items-center gap-1.5 text-xs font-label text-on-surface-variant">
        <Icon name={icon} className="text-base text-primary" /> {label}
      </p>
      <p className="mt-2 font-headline text-3xl font-semibold text-on-surface tabular-nums">{value}</p>
      {note && <p className="mt-1 text-xs font-label text-on-surface-variant">{note}</p>}
    </Card>
  );
}

/** Daily bars for the last 30 days, with a hover readout. */
function DailyBars({ data, field, label }: { data: Stats['daily']; field: 'visitors' | 'signups' | 'purchases'; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 300;
  const H = 70;
  const max = Math.max(1, ...data.map((d) => d[field]));
  const bw = W / data.length;
  const shown = data[hover ?? data.length - 1];
  return (
    <figure>
      <figcaption className="flex items-baseline justify-between text-xs font-label text-on-surface-variant">
        <span>{label}</span>
        <span className="tabular-nums">
          {formatDate(shown.date, { month: 'short', day: 'numeric' })}: <span className="font-semibold text-on-surface">{num(shown[field])}</span>
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + 2}`} className="mt-2 w-full" role="img" aria-label={label} onPointerLeave={() => setHover(null)}>
        <line x1={0} x2={W} y1={H} y2={H} stroke="var(--color-outline-variant)" strokeWidth={1} />
        {data.map((d, i) => {
          const h = (d[field] / max) * H;
          const active = hover === i || (hover == null && i === data.length - 1);
          return (
            <g key={d.date} onPointerEnter={() => setHover(i)}>
              <rect x={i * bw} y={0} width={bw} height={H} fill="transparent" />
              {d[field] > 0 && <rect x={i * bw + 1.5} y={H - h} width={Math.max(1.5, bw - 3)} height={h} rx={2} fill="var(--color-chart)" opacity={active ? 1 : 0.5} />}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function Overview() {
  const { data, error, reload } = useApi<Stats>('/api/admin/stats');
  if (!data) return error ? <ErrorNote message={error} onRetry={reload} /> : <Loading />;
  return (
    <>
      <MainCard eyebrow={t('Visitors today')} value={num(data.visitors.today)} text={t('{n} in 7 days · {m} in 30 days', { n: num(data.visitors.last7), m: num(data.visitors.last30) })} />
      <div className="grid gap-[var(--page-gap)] sm:grid-cols-3">
        <Kpi icon="person_add" label={t('New accounts, 30 days')} value={num(data.signups.last30)} note={t('{n} in 7 days', { n: num(data.signups.last7) })} />
        <Kpi
          icon="shopping_cart"
          label={t('Purchases')}
          value={num(data.purchases.total)}
          note={t('{n} in 30 days · {eur} € in total', { n: num(data.purchases.last30), eur: num(data.purchases.revenueEur, 2) })}
        />
        <Kpi icon="credit_card" label={t('Old subscriptions still paying')} value={num(data.stillPaying)} note={t('The subscription is no longer offered. Cancel these in Stripe.')} />
      </div>
      <Card className="card-pad grid md:grid-cols-3 gap-6">
        <DailyBars data={data.daily} field="visitors" label={t('Visitors per day, last 30 days')} />
        <DailyBars data={data.daily} field="signups" label={t('New accounts per day')} />
        <DailyBars data={data.daily} field="purchases" label={t('Purchases per day')} />
      </Card>
      <Card className="card-pad">
        <CardTitle>{t('Accounts')}</CardTitle>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            [t('All accounts'), data.users.total],
            [t('Runners'), data.users.runners],
            [t('Trainers'), data.users.trainers],
            [t('Demo accounts'), data.users.demo],
          ].map(([label, n]) => (
            <div key={label as string}>
              <dt className="text-xs font-label text-on-surface-variant">{label}</dt>
              <dd className="font-headline text-2xl text-on-surface tabular-nums">{num(n as number)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs font-label text-on-surface-variant">{t('Visitors are counted once a day per browser, without storing who they are.')}</p>
      </Card>
    </>
  );
}

// ---------- Users ----------

function useAdminUsers() {
  const res = useApi<{ users: AdminUser[]; groups: Group[] }>('/api/admin/users');
  const [override, setOverride] = useState<{ users: AdminUser[]; groups: Group[] } | null>(null);
  const data = override ?? res.data;
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (id: string, path: string, json: unknown) => {
    setBusy(id);
    setError(undefined);
    try {
      setOverride(await api<{ users: AdminUser[]; groups: Group[] }>(path, { method: 'PUT', json }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };
  return { data, error: error ?? res.error, reload: res.reload, act, busy };
}

const roleLabel = (u: AdminUser) => (u.role === 'trainer' ? t('Trainer') : t('Runner'));

function Users() {
  const { data, error, reload, act, busy } = useAdminUsers();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const users = useMemo(() => (data?.users ?? []).filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase())), [data, q]);
  if (!data) return error ? <ErrorNote message={error} onRetry={reload} /> : <Loading />;
  const custom = data.groups.filter((g) => !g.builtin);
  return (
    <>
      <MainCard eyebrow={t('Users')} value={num(users.length)}>
        <div className="mt-auto max-w-md">
          <Field label={t('Search by name or email')}>
            <input type="search" className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} />
          </Field>
        </div>
      </MainCard>
      <ErrorNote message={error} />
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-label text-on-surface-variant border-b border-outline-variant/40">
              <th className="p-3 font-semibold">{t('User')}</th>
              <th className="p-3 font-semibold">{t('Role')}</th>
              <th className="p-3 font-semibold">{t('Groups')}</th>
              <th className="p-3 font-semibold">{t('Old subscription')}</th>
              <th className="p-3 font-semibold">{t('Joined')}</th>
              <th className="p-3 font-semibold">{t('Admin')}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-outline-variant/20 align-top">
                <td className="p-3">
                  <p className="font-label font-semibold text-on-surface">{u.name}</p>
                  <p className="text-xs font-body text-on-surface-variant">{u.email}</p>
                </td>
                <td className="p-3 font-label text-on-surface">{roleLabel(u)}</td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-1">
                    {u.groups.map((g) => (
                      <span key={g.id} className="rounded-full bg-surface-container-high px-2 py-0.5 text-xs font-label text-on-surface">
                        {g.name}
                      </span>
                    ))}
                    {custom.length > 0 && (
                      <button type="button" className="text-xs font-label font-semibold text-primary px-1" onClick={() => setEditing(editing === u.id ? null : u.id)}>
                        {editing === u.id ? t('Done') : t('Edit')}
                      </button>
                    )}
                  </div>
                  {editing === u.id && (
                    <div className="mt-2 space-y-1 rounded-lg bg-surface-container-low p-2">
                      {custom.map((g) => {
                        const on = u.groups.some((x) => x.id === g.id);
                        const ids = u.groups.filter((x) => custom.some((c) => c.id === x.id)).map((x) => x.id);
                        return (
                          <label key={g.id} className="flex items-center gap-2 text-xs font-label text-on-surface cursor-pointer">
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-[var(--color-primary)]"
                              checked={on}
                              disabled={busy === u.id}
                              onChange={() => void act(u.id, `/api/admin/users/${u.id}/groups`, { groupIds: on ? ids.filter((x) => x !== g.id) : [...ids, g.id] })}
                            />
                            {g.name}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </td>
                <td className="p-3 text-xs font-label text-on-surface-variant">{u.stillPaying ? t('Still paying') : '–'}</td>
                <td className="p-3 text-xs font-label text-on-surface-variant whitespace-nowrap">{formatDate(u.createdAt.slice(0, 10), { year: 'numeric', month: 'short', day: 'numeric' })}</td>
                <td className="p-3">
                  <input
                    type="checkbox"
                    aria-label={t('Admin')}
                    className="h-4 w-4 accent-[var(--color-primary)]"
                    checked={u.isAdmin}
                    disabled={busy === u.id}
                    onChange={() => void act(u.id, `/api/admin/users/${u.id}/admin`, { isAdmin: !u.isAdmin })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="text-xs font-label text-on-surface-variant">{t('Built-in groups follow the account (role, demo). Custom groups are set here by hand.')}</p>
    </>
  );
}

// ---------- Groups & cards ----------

function Groups() {
  const { data, error, reload } = useApi<{ groups: Group[] }>('/api/admin/groups');
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string>();
  const list = groups ?? data?.groups;
  if (!list) return error ? <ErrorNote message={error} onRetry={reload} /> : <Loading />;

  const save = async (path: string, method: string, json?: unknown) => {
    setErr(undefined);
    try {
      setGroups((await api<{ groups: Group[] }>(path, { method, json })).groups);
    } catch (e) {
      setErr(errorText(e));
    }
  };
  const toggle = (g: Group, key: string) => void save(`/api/admin/groups/${g.id}/sections`, 'PUT', { sections: { [key]: g.hidden.includes(key) } });
  const setAll = (g: Group, keys: string[], visible: boolean) => void save(`/api/admin/groups/${g.id}/sections`, 'PUT', { sections: Object.fromEntries(keys.map((k) => [k, visible])) });

  return (
    <>
      <MainCard eyebrow={t('Groups')} value={num(list.length)} text={t('Tick the cards each group sees. A user sees a card when at least one of their groups sees it, so to hide a card from someone, untick it in all of their groups.')} />
      <ErrorNote message={err} />
      {SECTION_PAGES().map((page) => {
        const keys = page.sections.map((s) => s.key);
        return (
          <Card key={page.page} className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-outline-variant/40">
                  <th className="min-w-40 p-3 text-left">
                    <span className="section-title flex items-center gap-1.5">
                      <Icon name={page.icon} className="text-lg text-primary" /> {page.page}
                    </span>
                  </th>
                  {list.map((g) => (
                    <th key={g.id} className="p-3 text-center align-bottom min-w-24">
                      <span className="block text-xs font-label font-semibold text-on-surface">{g.name}</span>
                      <span className="block text-xs font-label text-on-surface-variant">{t('{n} users', { n: g.members })}</span>
                      <span className="mt-1 flex justify-center gap-1 text-xs font-label">
                        <button type="button" className="min-h-8 px-2 text-primary hover:underline" onClick={() => setAll(g, keys, true)}>
                          {t('All')}
                        </button>
                        <button type="button" className="min-h-8 px-2 text-on-surface-variant hover:underline" onClick={() => setAll(g, keys, false)}>
                          {t('None')}
                        </button>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.sections.map((s) => (
                  <tr key={s.key} className="border-b border-outline-variant/20 hover:bg-surface-container-low">
                    <td className="p-3 font-label text-on-surface">{s.label}</td>
                    {list.map((g) => (
                      <td key={g.id} className="p-3 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${g.name}: ${s.label}`}
                          className="h-4 w-4 accent-[var(--color-primary)] cursor-pointer"
                          checked={!g.hidden.includes(s.key)}
                          onChange={() => toggle(g, s.key)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        );
      })}
      <Card className="card-pad">
        <CardTitle>{t('Custom groups')}</CardTitle>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void save('/api/admin/groups', 'POST', { name: name.trim() }).then(() => setName(''));
          }}
        >
          <input aria-label={t('Group name')} className={`${inputClass} max-w-xs`} placeholder={t('e.g. Beta testers')} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className={btn.primary} disabled={!name.trim()}>
            <Icon name="add" className="text-base" /> {t('Create group')}
          </button>
        </form>
        <ul className="mt-4 divide-y divide-outline-variant/30">
          {list
            .filter((g) => !g.builtin)
            .map((g) => (
              <li key={g.id} className="flex items-center justify-between py-2 text-sm font-label">
                <span className="text-on-surface">
                  {g.name} <span className="text-on-surface-variant">· {t('{n} users', { n: g.members })}</span>
                </span>
                <button type="button" className="text-error text-xs font-semibold" onClick={() => void save(`/api/admin/groups/${g.id}`, 'DELETE')}>
                  {t('Delete')}
                </button>
              </li>
            ))}
        </ul>
        <p className="mt-3 text-xs font-label text-on-surface-variant">{t('Add people to a custom group on the Users tab.')}</p>
      </Card>
    </>
  );
}
