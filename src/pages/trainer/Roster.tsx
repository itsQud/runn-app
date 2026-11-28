import { useMemo, useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import type { RosterRunner } from '../../lib/api';
import { formatDate, formatRaceTime, metresToUnit, percent, raceDistanceLabel, unitLabel } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { OutlookPill } from '../../components/runner/status';
import { Card, DemoBadge, EmptyState, ErrorNote, Icon, Loading, Page, PageHeader } from '../../components/ui';
import { btn } from '../../components/styles';

function attentionScore(r: RosterRunner) {
  let s = 0;
  if (r.prediction?.outlook === 'at_risk') s += 3;
  if (r.prediction?.outlook === 'within_reach') s += 1;
  s += r.alerts.missedLastWeek;
  if (r.adherence6w != null && r.adherence6w < 0.6) s += 2;
  if (r.alerts.planDaysAhead < 7) s += 2;
  return s;
}

function InviteCard() {
  const me = useMe();
  const [copied, setCopied] = useState(false);
  return (
    <Card className="p-5 flex flex-col sm:flex-row sm:items-center gap-4 bg-tertiary-fixed/30 border-tertiary/20">
      <Icon name="person_add" className="text-tertiary text-3xl" />
      <div className="flex-1">
        <p className="font-headline text-on-surface">Invite a runner</p>
        <p className="text-sm font-body text-on-surface-variant">
          Share your code. The runner enters it in <em>Settings → Trainer</em> and appears here.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <code className="px-4 py-2 rounded-lg bg-surface-container-lowest font-headline text-lg tracking-[0.2em] text-on-surface border border-outline-variant/30">
          {me.inviteCode}
        </code>
        <button
          type="button"
          className={btn.secondary}
          onClick={() =>
            void navigator.clipboard.writeText(me.inviteCode ?? '').then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          <Icon name={copied ? 'check' : 'content_copy'} className="text-base" />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </Card>
  );
}

function Alerts({ r }: { r: RosterRunner }) {
  const items: { icon: string; text: string; tone: string }[] = [];
  if (r.alerts.missedLastWeek) items.push({ icon: 'cancel', text: `${r.alerts.missedLastWeek} missed last 7 days`, tone: 'text-error' });
  if (r.alerts.upcomingUnavailable) items.push({ icon: 'block', text: `${r.alerts.upcomingUnavailable} can’t-train day${r.alerts.upcomingUnavailable > 1 ? 's' : ''} ahead`, tone: 'text-on-error-container' });
  if (r.alerts.upcomingLow) items.push({ icon: 'battery_3_bar', text: `${r.alerts.upcomingLow} low day${r.alerts.upcomingLow > 1 ? 's' : ''} ahead`, tone: 'text-[#5c3b00]' });
  if (r.alerts.planDaysAhead < 7) items.push({ icon: 'event_note', text: r.alerts.planDaysAhead ? `Plan ends in ${r.alerts.planDaysAhead} days` : 'No plan ahead', tone: 'text-primary' });
  if (!items.length) return <span className="text-xs font-label text-on-surface-variant">All good</span>;
  return (
    <ul className="space-y-0.5">
      {items.map((i) => (
        <li key={i.text} className={`flex items-center gap-1 text-xs font-label ${i.tone}`}>
          <Icon name={i.icon} className="text-sm" /> {i.text}
        </li>
      ))}
    </ul>
  );
}

export function Roster() {
  const me = useMe();
  const u = me.units;
  const { data, error, loading, reload } = useApi<{ runners: RosterRunner[] }>('/api/runners');
  const [sort, setSort] = useState<'attention' | 'name'>('attention');

  const runners = useMemo(() => {
    const list = [...(data?.runners ?? [])];
    return sort === 'name' ? list.sort((a, b) => a.name.localeCompare(b.name)) : list.sort((a, b) => attentionScore(b) - attentionScore(a));
  }, [data, sort]);

  const onTrack = runners.filter((r) => r.prediction?.outlook === 'on_track').length;
  const atRisk = runners.filter((r) => r.prediction?.outlook === 'at_risk').length;
  const withAdh = runners.filter((r) => r.adherence6w != null);
  const avgAdh = withAdh.length ? withAdh.reduce((s, r) => s + (r.adherence6w ?? 0), 0) / withAdh.length : null;

  return (
    <Page wide>
      <PageHeader eyebrow="Trainer workspace" title="Your runners" subtitle={data ? `${runners.length} runner${runners.length === 1 ? '' : 's'}` : undefined} />

      <InviteCard />
      <ErrorNote message={error} onRetry={reload} />
      {loading && !data && <Loading label="Loading your runners…" />}

      {data && runners.length === 0 && (
        <EmptyState icon="groups" title="No runners yet">
          <p>Share your invite code above. Runners join from their Settings page and then show up here with their plan, progress and goal.</p>
        </EmptyState>
      )}

      {runners.length > 0 && (
        <>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Runners', value: runners.length, icon: 'groups' },
              { label: 'On track for goal', value: onTrack, icon: 'trending_up' },
              { label: 'At risk', value: atRisk, icon: 'trending_down' },
              { label: 'Avg adherence (6 wk)', value: percent(avgAdh), icon: 'event_available' },
            ].map((s) => (
              <Card key={s.label} as="div" className="p-4 flex items-center gap-3">
                <Icon name={s.icon} className="text-primary" />
                <div>
                  <dt className="text-xs font-label text-on-surface-variant">{s.label}</dt>
                  <dd className="font-headline text-2xl text-on-surface">{s.value}</dd>
                </div>
              </Card>
            ))}
          </dl>

          <div className="flex items-center justify-end gap-2 text-sm font-label">
            <label htmlFor="roster-sort" className="text-on-surface-variant">
              Sort by
            </label>
            <select id="roster-sort" value={sort} onChange={(e) => setSort(e.target.value as 'attention' | 'name')} className="rounded-lg bg-surface-container-low border border-outline-variant/40 px-2 py-1.5 text-sm">
              <option value="attention">Needs attention</option>
              <option value="name">Name</option>
            </select>
          </div>

          {/* Desktop table */}
          <Card className="hidden lg:block overflow-hidden">
            <table className="w-full text-sm font-label">
              <thead className="bg-surface-container-low text-xs text-on-surface-variant">
                <tr>
                  <th scope="col" className="text-left font-semibold px-5 py-3">Runner</th>
                  <th scope="col" className="text-left font-semibold px-3 py-3">Goal</th>
                  <th scope="col" className="text-right font-semibold px-3 py-3">Adherence</th>
                  <th scope="col" className="text-right font-semibold px-3 py-3">This week</th>
                  <th scope="col" className="text-right font-semibold px-3 py-3">Fitness</th>
                  <th scope="col" className="text-left font-semibold px-3 py-3">Attention</th>
                  <th scope="col" className="sr-only">Open</th>
                </tr>
              </thead>
              <tbody>
                {runners.map((r) => (
                  <tr key={r.id} className="border-t border-outline-variant/15 hover:bg-surface-container-low/60 cursor-pointer" onClick={() => (window.location.hash = href.runner(r.id))}>
                    <td className="px-5 py-4">
                      <a href={href.runner(r.id)} className="font-semibold text-on-surface hover:text-primary flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                        {r.name} {r.isDemo && <DemoBadge />}
                      </a>
                      <p className="text-xs text-on-surface-variant">{r.lastActivity ? `Last run ${formatDate(r.lastActivity.date)}` : 'No activities yet'}</p>
                    </td>
                    <td className="px-3 py-4">
                      {r.goal ? (
                        <div className="space-y-1">
                          <p className="text-on-surface">
                            {r.goal.raceName} <span className="text-on-surface-variant">· {formatRaceTime(r.goal.targetTimeS)}</span>
                          </p>
                          <div className="flex items-center gap-2">
                            {r.prediction && <OutlookPill outlook={r.prediction.outlook} probability={r.prediction.probability} />}
                            {r.prediction?.predictedTimeS && <span className="text-xs text-on-surface-variant">pred. {formatRaceTime(r.prediction.predictedTimeS)}</span>}
                          </div>
                        </div>
                      ) : (
                        <span className="text-on-surface-variant">No goal set</span>
                      )}
                    </td>
                    <td className="px-3 py-4 text-right font-headline text-base text-on-surface">{percent(r.adherence6w)}</td>
                    <td className="px-3 py-4 text-right">
                      <span className="font-headline text-base text-on-surface">{metresToUnit(r.weekKm * 1000, u).toFixed(0)}</span>
                      <span className="text-xs text-on-surface-variant">
                        {' '}
                        / {metresToUnit(r.weekPlannedKm * 1000, u).toFixed(0)} {unitLabel(u)}
                      </span>
                    </td>
                    <td className="px-3 py-4 text-right font-headline text-base text-on-surface">{r.vdot ? r.vdot.toFixed(1) : '–'}</td>
                    <td className="px-3 py-4">
                      <Alerts r={r} />
                    </td>
                    <td className="px-3 py-4 text-on-surface-variant">
                      <Icon name="chevron_right" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Mobile / tablet cards */}
          <ul className="lg:hidden space-y-3">
            {runners.map((r) => (
              <li key={r.id}>
                <a href={href.runner(r.id)} className="block">
                  <Card as="div" className="p-4 space-y-3 hover:border-primary/40">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-headline text-lg text-on-surface flex items-center gap-2">
                          {r.name} {r.isDemo && <DemoBadge />}
                        </p>
                        <p className="text-xs font-label text-on-surface-variant">
                          {r.goal ? `${r.goal.raceName} · ${raceDistanceLabel(r.goal.distanceM, u)} · ${formatRaceTime(r.goal.targetTimeS)}` : 'No goal set'}
                        </p>
                      </div>
                      {r.prediction && <OutlookPill outlook={r.prediction.outlook} probability={r.prediction.probability} />}
                    </div>
                    <dl className="grid grid-cols-3 gap-2 text-center">
                      <div>
                        <dt className="text-[11px] font-label text-on-surface-variant">Adherence</dt>
                        <dd className="font-headline text-on-surface">{percent(r.adherence6w)}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-label text-on-surface-variant">This week</dt>
                        <dd className="font-headline text-on-surface">
                          {metresToUnit(r.weekKm * 1000, u).toFixed(0)}/{metresToUnit(r.weekPlannedKm * 1000, u).toFixed(0)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-label text-on-surface-variant">Fitness</dt>
                        <dd className="font-headline text-on-surface">{r.vdot ? r.vdot.toFixed(1) : '–'}</dd>
                      </div>
                    </dl>
                    <Alerts r={r} />
                  </Card>
                </a>
              </li>
            ))}
          </ul>
          <p className="text-xs font-label text-on-surface-variant">Runners’ Garmin and Strava data refreshes when you open the roster (at most every 30 minutes).</p>
        </>
      )}
    </Page>
  );
}
