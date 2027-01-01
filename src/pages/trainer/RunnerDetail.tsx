import { useState } from 'react';
import { api, errorText, type CalendarDay, type Insights, type RunnerOverview, type Units } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { href, type RunnerTab } from '../../router';
import { ActivityList } from '../../components/runner/ActivityList';
import { CalendarView } from '../../components/runner/CalendarView';
import { PlanHeader } from '../../components/runner/PlanSwitch';
import { ProgressView } from '../../components/runner/ProgressView';
import { SyncButton } from '../../components/runner/SyncButton';
import { RecoveryCard } from '../../components/runner/RecoveryCard';
import { SevenDays } from '../../components/runner/SevenDays';
import { TodayCard } from '../../components/runner/TodayCard';
import { OUTLOOK } from '../../components/runner/statusMeta';
import { todayIso } from '../../lib/format';
import { DemoBadge, ErrorNote, Icon, Loading, Page, PageHeader, PageTabs } from '../../components/ui';
import { btn } from '../../components/styles';
import { t } from '../../i18n/i18n';

// The same four sections, names and icons the runner has in their own menu.
const TABS: { tab: RunnerTab; label: () => string; icon: string }[] = [
  { tab: 'today', label: () => t('Today'), icon: 'today' },
  { tab: 'calendar', label: () => t('Calendar'), icon: 'calendar_month' },
  { tab: 'activities', label: () => t('Activities'), icon: 'directions_run' },
  { tab: 'progress', label: () => t('Goal'), icon: 'flag' },
];

/** The runner's Today, as they see it: today's session and recovery. */
function RunnerToday({ id, units, coachNote }: { id: string; units: Units; coachNote: string }) {
  const today = todayIso();
  const day = useApi<{ days: CalendarDay[] }>(`/api/runners/${id}/calendar?from=${today}&to=${today}`);
  return (
    <>
      <TodayCard
        day={day.data?.days.find((d) => d.date === today)}
        loading={day.loading}
        units={units}
        restNote={coachNote}
      />
      <RecoveryCard runnerId={id} self={false} />
    </>
  );
}

export function RunnerDetail({ id, tab }: { id: string; tab: RunnerTab }) {
  const overview = useApi<RunnerOverview>(`/api/runners/${id}`);
  const insights = useApi<Insights>(`/api/runners/${id}/insights`);
  const [key, setKey] = useState(0);
  const [headerKey, setHeaderKey] = useState(0);
  const [removeError, setRemoveError] = useState<string>();

  if (overview.loading && !overview.data) return <Page><Loading large /></Page>;
  if (!overview.data)
    return (
      <Page>
        <ErrorNote message={overview.error} onRetry={overview.reload} />
        <a href={href.home} className={btn.ghost}>
          <Icon name="arrow_back" className="text-base" /> {t('Back to roster')}
        </a>
      </Page>
    );

  const { runner, canEditPlan } = overview.data;
  const pred = insights.data?.prediction;
  const connected = [runner.connections.garmin && 'Garmin', runner.connections.suunto && 'Suunto', runner.connections.whoop && 'WHOOP', runner.connections.oura && 'Oura'].filter(Boolean).join(' & ');

  const remove = async () => {
    if (!window.confirm(t('Remove {name} from your roster? Their data stays with them.', { name: runner.name }))) return;
    try {
      await api(`/api/runners/${id}/coach`, { method: 'DELETE' });
      window.location.hash = href.home;
    } catch (err) {
      setRemoveError(errorText(err));
    }
  };

  const facts = [
    runner.isDemo ? t('Demo data') : connected ? t('Data from {sources}', { sources: connected }) : t('No data source connected'),
    insights.data?.goal && pred ? `${insights.data.goal.raceName} · ${OUTLOOK[pred.outlook].label}${pred.probability != null ? ` ${Math.round(pred.probability * 100)}%` : ''}` : null,
    runner.profile?.daysOptions?.length ? t('{n} days a week',{n:runner.profile.daysOptions.map(n=>n===5?'5+':n).join(' / ')})
      : runner.profile?.days ? t('{n} days a week', { n: runner.profile.days === 5 ? '5+' : runner.profile.days }) : null,
    runner.profile?.weekdayTime ? t('weekdays up to {n} min', { n: runner.profile.weekdayTime }) : null,
    runner.profile?.race?.surface === 'trail' ? t('Trail') : null,
    runner.profile?.injury && runner.profile.injury !== 'no' ? (runner.profile.injury === 'now' ? t('Hurts now') : t('Recent injury')) : null,
  ].filter(Boolean);

  return (
    <Page>
      <PageHeader
        eyebrow={
          <a href={href.home} className="-my-3.5 inline-flex min-h-11 items-center align-top gap-1 hover:text-on-surface">
            <Icon name="arrow_back" className="text-base" /> {t('Roster')}
          </a>
        }
        title={<>{runner.name} {runner.isDemo && <span className="inline-flex h-0 items-center align-middle tracking-normal"><DemoBadge /></span>}</>}
        subtitle={facts.join(' · ')}
        actions={
          <>
            {(runner.connections.garmin || runner.connections.suunto || runner.connections.whoop || runner.connections.oura) && (
              <SyncButton
                runnerId={id}
                lastSyncAt={runner.lastSyncAt}
                onSynced={() => {
                  overview.reload();
                  insights.reload();
                  setKey((k) => k + 1);
                }}
              />
            )}
            <button type="button" className="grid h-11 w-11 place-items-center rounded-full text-on-surface-variant hover:bg-surface-container-high hover:text-error" onClick={() => void remove()} aria-label={t('Remove runner from roster')} title={t('Remove runner from roster')}>
              <Icon name="person_remove" className="text-xl" />
            </button>
          </>
        }
      />
      <ErrorNote message={removeError} />

      <PageTabs label={t('Runner sections')} tabs={TABS.map((x) => ({ key: x.tab, label: x.label(), icon: x.icon, href: href.runner(id, x.tab), active: tab === x.tab }))} />

      <div key={key} className="page-stack">
        {tab === 'today' && <RunnerToday id={id} units={runner.units} coachNote={t('Recover well.')} />}
        {tab === 'calendar' && (
          <>
            <PlanHeader key={headerKey} runnerId={id} self={false} onChanged={() => setKey((k) => k + 1)} />
            <SevenDays runnerId={id} canEditPlan={canEditPlan} onChanged={() => setKey((k) => k + 1)} />
            <CalendarView runnerId={id} canEditPlan={canEditPlan} canEditAvailability={false} onPlanUpdated={() => setHeaderKey((k) => k + 1)} />
          </>
        )}
        {tab === 'progress' && <ProgressView runnerId={id} canEditGoal={canEditPlan} />}
        {tab === 'activities' && <ActivityList runnerId={id} emptyHint={<p>{t('Activities appear once {name} connects a data source.', { name: runner.name.split(' ')[0] })}</p>} />}
      </div>
    </Page>
  );
}
