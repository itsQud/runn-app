import { useState } from 'react';
import { api, errorText, type Insights, type RunnerOverview } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { href, type RunnerTab } from '../../router';
import { ActivityList } from '../../components/runner/ActivityList';
import { CalendarView } from '../../components/runner/CalendarView';
import { ProgressView } from '../../components/runner/ProgressView';
import { OutlookPill } from '../../components/runner/status';
import { SyncButton } from '../../components/runner/SyncButton';
import { RecoveryCard } from '../../components/runner/RecoveryCard';
import { DailyRecommendationCard } from '../../components/runner/RunnTrainer';
import { DemoBadge, ErrorNote, Icon, Loading, Page } from '../../components/ui';
import { btn } from '../../components/styles';
import { t } from '../../i18n/i18n';

const TABS: { tab: RunnerTab; label: () => string; icon: string }[] = [
  { tab: 'calendar', label: () => t('Plan & calendar'), icon: 'calendar_month' },
  { tab: 'progress', label: () => t('Progress & goal'), icon: 'monitoring' },
  { tab: 'activities', label: () => t('Activities'), icon: 'directions_run' },
];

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
  const connected = [runner.connections.garmin && 'Garmin', runner.connections.strava && 'Strava'].filter(Boolean).join(' & ');

  const remove = async () => {
    if (!window.confirm(t('Remove {name} from your roster? Their data stays with them.', { name: runner.name }))) return;
    try {
      await api(`/api/runners/${id}/coach`, { method: 'DELETE' });
      window.location.hash = href.home;
    } catch (err) {
      setRemoveError(errorText(err));
    }
  };

  return (
    <Page wide>
      <div className="space-y-4">
        <a href={href.home} className="inline-flex items-center gap-1 text-sm font-label text-on-surface-variant hover:text-primary">
          <Icon name="arrow_back" className="text-base" /> {t('Roster')}
        </a>
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <span className="w-14 h-14 rounded-2xl bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center font-headline text-xl">
              {runner.name
                .split(/\s+/)
                .map((p) => p[0])
                .slice(0, 2)
                .join('')}
            </span>
            <div className="min-w-0">
              <h1 className="font-headline text-3xl font-light text-on-surface tracking-tight flex items-center gap-2">
                {runner.name} {runner.isDemo && <DemoBadge />}
              </h1>
              <div className="flex flex-wrap items-center gap-2 mt-1 text-sm font-label text-on-surface-variant">
                <span>{runner.isDemo ? t('Demo data') : connected ? t('Data from {sources}', { sources: connected }) : t('No data source connected')}</span>
                {runner.profile && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {runner.profile.days && <span className="rounded-md bg-surface-container px-1.5 py-0.5 text-xs">{t('{n} days a week', { n: runner.profile.days === 5 ? '5+' : runner.profile.days })}</span>}
                      {runner.profile.weekdayTime && <span className="rounded-md bg-surface-container px-1.5 py-0.5 text-xs">{t('weekdays up to {n} min', { n: runner.profile.weekdayTime })}</span>}
                      {runner.profile.race?.surface === 'trail' && <span className="rounded-md bg-surface-container px-1.5 py-0.5 text-xs">{t('Trail')}</span>}
                      {runner.profile.injury && runner.profile.injury !== 'no' && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-[#ffefd1] px-1.5 py-0.5 text-xs text-[#6b3d00]">
                          <Icon name="healing" className="text-sm" /> {runner.profile.injury === 'now' ? t('Hurts now') : t('Recent injury')}
                        </span>
                      )}
                    </span>
                  </>
                )}
                {insights.data?.goal && pred && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{insights.data.goal.raceName}</span>
                    <OutlookPill outlook={pred.outlook} probability={pred.probability} />
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2">
            {(runner.connections.garmin || runner.connections.strava) && (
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
            <button type="button" className={btn.secondary} onClick={() => void remove()} aria-label={t('Remove runner from roster')}>
              <Icon name="person_remove" className="text-base" />
            </button>
          </div>
        </div>
        <ErrorNote message={removeError} />
      </div>

      <DailyRecommendationCard runnerId={id} self={false} />
      <RecoveryCard runnerId={id} self={false} />

      <nav aria-label={t('Runner sections')} className="flex gap-1 border-b border-outline-variant/20 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        {TABS.map((item) => (
          <a
            key={item.tab}
            href={href.runner(id, item.tab)}
            aria-current={tab === item.tab ? 'page' : undefined}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-label whitespace-nowrap border-b-2 -mb-px transition-colors ${
              tab === item.tab ? 'border-primary text-primary font-semibold' : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Icon name={item.icon} className="text-lg" filled={tab === item.tab} />
            {item.label()}
          </a>
        ))}
      </nav>

      <div key={key}>
        {tab === 'calendar' && <CalendarView runnerId={id} canEditPlan={canEditPlan} canEditAvailability={false} goal={insights.data?.goal} />}
        {tab === 'progress' && <ProgressView runnerId={id} canEditGoal={canEditPlan} />}
        {tab === 'activities' && <ActivityList runnerId={id} emptyHint={<p>Activities appear once {runner.name.split(' ')[0]} connects Garmin or Strava.</p>} />}
      </div>
    </Page>
  );
}
