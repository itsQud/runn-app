import { useState } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import type { Insights, RunnerOverview } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { ActivityList } from '../../components/runner/ActivityList';
import { AiCoachCard } from '../../components/runner/AiCoach';
import { CalendarView } from '../../components/runner/CalendarView';
import { ProgressView } from '../../components/runner/ProgressView';
import { SyncButton } from '../../components/runner/SyncButton';
import { Page, PageHeader } from '../../components/ui';
import { btn } from '../../components/styles';
import { t } from '../../i18n/i18n';
import { GarminSyncCard } from '../../components/runner/GarminSync';
import { useSection } from '../../lib/sections';

function useOverview() {
  const me = useMe();
  return useApi<RunnerOverview>(`/api/runners/${me.id}`);
}

export function RunnerCalendarPage() {
  const me = useMe();
  const { coach } = useAuth();
  const overview = useOverview();
  const showGarmin = useSection('calendar.garmin');
  const insights = useApi<Insights>(`/api/runners/${me.id}/insights`);
  const canEditPlan = overview.data?.canEditPlan ?? false;
  const [calendarKey, setCalendarKey] = useState(0);
  const [planEdits, setPlanEdits] = useState(0);
  return (
    <Page wide>
      <PageHeader
        eyebrow={t('Your training')}
        title={t('Calendar')}
        subtitle={
          coach
            ? t('Plan by {name}. Mark days you can’t train or want to take easy.', { name: coach.name })
            : me.aiCoach
              ? t('Plan by your Runn trainer. Mark days you can’t train or want to take easy, then re-plan.')
              : t('You’re self-coached: build your own plan and edit any day.')
        }
      />
      <AiCoachCard compact onPlanChanged={() => setCalendarKey((k) => k + 1)} />
      {showGarmin && overview.data && !overview.data.runner.isDemo && <GarminSyncCard planVersion={calendarKey + planEdits} />}
      {overview.data && (
        <CalendarView key={calendarKey} runnerId={me.id} canEditPlan={canEditPlan} canEditAvailability goal={insights.data?.goal} onChanged={() => setPlanEdits((n) => n + 1)} />
      )}
    </Page>
  );
}

export function RunnerActivitiesPage() {
  const me = useMe();
  const overview = useOverview();
  const [key, setKey] = useState(0);
  const connected = overview.data?.runner.connections;
  return (
    <Page>
      <PageHeader
        eyebrow={t('Imported from Garmin & Strava')}
        title={t('Activities')}
        actions={
          overview.data && (connected?.garmin || connected?.strava) ? (
            <SyncButton
              runnerId={me.id}
              lastSyncAt={overview.data.runner.lastSyncAt}
              onSynced={() => {
                overview.reload();
                setKey((k) => k + 1);
              }}
            />
          ) : undefined
        }
      />
      <ActivityList
        key={key}
        runnerId={me.id}
        emptyHint={
          <>
            <p>{t('Connect Garmin or Strava and your runs will show up here.')}</p>
            <a className={btn.primary} href={href.dataSources}>
              {t('Connect a data source')}
            </a>
          </>
        }
      />
    </Page>
  );
}

export function RunnerProgressPage() {
  const me = useMe();
  const overview = useOverview();
  return (
    <Page wide>
      <PageHeader eyebrow={t('How it’s going')} title={t('Progress')} />
      {overview.data && <ProgressView runnerId={me.id} canEditGoal={overview.data.canEditPlan} />}
    </Page>
  );
}
