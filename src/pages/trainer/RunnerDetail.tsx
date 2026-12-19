import { useState } from 'react';
import { api, errorText, type CalendarDay, type DailyRecommendation, type Insights, type RunnerOverview, type Units } from '../../lib/api';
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
import { DemoBadge, ErrorNote, Icon, Loading, Page } from '../../components/ui';
import { btn } from '../../components/styles';
import { t } from '../../i18n/i18n';

// The same four sections, names and icons the runner has in their own menu.
const TABS: { tab: RunnerTab; label: () => string; icon: string }[] = [
  { tab: 'today', label: () => t('Today'), icon: 'today' },
  { tab: 'calendar', label: () => t('Calendar'), icon: 'calendar_month' },
  { tab: 'activities', label: () => t('Activities'), icon: 'directions_run' },
  { tab: 'progress', label: () => t('Goal'), icon: 'flag' },
];

/** The runner's Today, as they see it: today's session (with the Runn trainer's change) and recovery. */
function RunnerToday({ id, units, coachNote }: { id: string; units: Units; coachNote: string }) {
  const today = todayIso();
  const day = useApi<{ days: CalendarDay[] }>(`/api/runners/${id}/calendar?from=${today}&to=${today}`);
  const daily = useApi<{ active: boolean; recommendation: DailyRecommendation | null }>(`/api/runners/${id}/daily`);
  return (
    <>
      <TodayCard
        runnerId={id}
        self={false}
        day={day.data?.days.find((d) => d.date === today)}
        loading={day.loading}
        units={units}
        rec={daily.data?.recommendation ?? null}
        restNote={coachNote}
        onChanged={() => {
          day.reload();
          daily.reload();
        }}
      />
      <RecoveryCard runnerId={id} self={false} />
    </>
  );
}

export function RunnerDetail({ id, tab }: { id: string; tab: RunnerTab }) {
  const overview = useApi<RunnerOverview>(`/api/runners/${id}`);
  const insights = useApi<Insights>(`/api/runners/${id}/insights`);
  const [key, setKey] = useState(0);
  const [removeError, setRemoveError] = useState<string>();

  if (overview.loading && !overview.data) return <Page><Loading /></Page>;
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
  const connected = [runner.connections.garmin && 'Garmin', runner.connections.suunto && 'Suunto', runner.connections.strava && 'Strava', runner.connections.whoop && 'WHOOP', runner.connections.oura && 'Oura'].filter(Boolean).join(' & ');

  const remove = async () => {
    if (!window.confirm(t('Remove {name} from your roster? Their data stays with them.', { name: runner.name }))) return;
    try {
      await api(`/api/runners/${id}/coach`, { method: 'DELETE' });
      window.location.hash = href.home;
    } catch (err) {
      setRemoveError(errorText(err));
    }
  };

  const initials = runner.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('');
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
    <Page wide>
      {/* Header: back to the roster, who this is, sync. Kept quiet: the section's main card is the accent. */}
      <div className="space-y-2 md:space-y-3">
        <a href={href.home} className="inline-flex items-center gap-1 text-xs md:text-sm font-label text-on-surface-variant hover:text-on-surface">
          <Icon name="arrow_back" className="!text-[16px]" /> {t('Roster')}
        </a>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 md:w-12 md:h-12 shrink-0 rounded-[9999px] bg-surface-container-high text-on-surface-variant flex items-center justify-center font-headline text-sm md:text-base">{initials}</span>
            <div className="min-w-0">
              <h1 className="font-headline text-xl md:text-3xl text-on-surface tracking-tight flex items-center gap-2">
                <span className="truncate">{runner.name}</span> {runner.isDemo && <DemoBadge />}
              </h1>
              <p className="text-[11px] md:text-xs font-label text-on-surface-variant">{facts.join(' · ')}</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {(runner.connections.garmin || runner.connections.strava || runner.connections.suunto || runner.connections.whoop || runner.connections.oura) && (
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
            <button type="button" className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-lg sm:rounded-xl text-on-surface-variant hover:bg-surface-container-high" onClick={() => void remove()} aria-label={t('Remove runner from roster')} title={t('Remove runner from roster')}>
              <Icon name="person_remove" className="!text-[18px] sm:!text-xl" />
            </button>
          </div>
        </div>
        <ErrorNote message={removeError} />
      </div>

      <nav aria-label={t('Runner sections')} className="flex sm:gap-1 border-b border-outline-variant/20">
        {TABS.map((item) => (
          <a
            key={item.tab}
            href={href.runner(id, item.tab)}
            aria-current={tab === item.tab ? 'page' : undefined}
            className={`flex flex-1 sm:flex-none flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 px-1 sm:px-4 py-2 md:py-3 text-[11px] sm:text-sm font-label whitespace-nowrap border-b-2 -mb-px transition-colors ${
              tab === item.tab ? 'border-primary text-primary font-semibold' : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Icon name={item.icon} className="!text-[18px] md:!text-xl" filled={tab === item.tab} />
            {item.label()}
          </a>
        ))}
      </nav>

      <div key={key} className="space-y-4 md:space-y-8">
        {tab === 'today' && <RunnerToday id={id} units={runner.units} coachNote={t('Recover well.')} />}
        {tab === 'calendar' && (
          <>
            <PlanHeader runnerId={id} self={false} hasTrainer onChanged={() => setKey((k) => k + 1)} />
            <SevenDays runnerId={id} canEditPlan={canEditPlan} onChanged={() => setKey((k) => k + 1)} />
            <CalendarView runnerId={id} canEditPlan={canEditPlan} canEditAvailability={false} goal={insights.data?.goal} />
          </>
        )}
        {tab === 'progress' && <ProgressView runnerId={id} canEditGoal={canEditPlan} />}
        {tab === 'activities' && <ActivityList runnerId={id} emptyHint={<p>{t('Activities appear once {name} connects Garmin or Strava.', { name: runner.name.split(' ')[0] })}</p>} />}
      </div>
    </Page>
  );
}
