import { useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import type { Insights, RunnerOverview } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { ActivityList } from '../../components/runner/ActivityList';
import { CalendarView } from '../../components/runner/CalendarView';
import { PlanHeader } from '../../components/runner/PlanSwitch';
import { ProgressView } from '../../components/runner/ProgressView';
import { SyncButton } from '../../components/runner/SyncButton';
import { Page } from '../../components/ui';
import { btn } from '../../components/styles';
import { t } from '../../i18n/i18n';

import { CenterHeader } from './ProgressCenter';
import { getLang } from '../../i18n/i18n';

function useOverview() {
  const me = useMe();
  return useApi<RunnerOverview>(`/api/runners/${me.id}`);
}

export function RunnerCalendarPage() {
  const me = useMe();
  const overview = useOverview();
  const insights = useApi<Insights>(`/api/runners/${me.id}/insights`);
  const canEditPlan = overview.data?.canEditPlan ?? false;
  const [calendarKey, setCalendarKey] = useState(0);
  return (
    <Page wide>
      <CenterHeader title={getLang()==='lt'?'Treniruočių planas':'Training plan'}/>
      <PlanHeader runnerId={me.id} self hasTrainer={Boolean(me.coachId)} onChanged={() => setCalendarKey((k) => k + 1)} />
      {overview.data && (
        <CalendarView key={calendarKey} runnerId={me.id} canEditPlan={canEditPlan} canEditAvailability goal={insights.data?.goal} />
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
      {overview.data && (connected?.garmin || connected?.strava || connected?.suunto) && (
        <div className="flex justify-end">
          <SyncButton
            runnerId={me.id}
            lastSyncAt={overview.data.runner.lastSyncAt}
            onSynced={() => {
              overview.reload();
              setKey((k) => k + 1);
            }}
          />
        </div>
      )}
      <ActivityList
        key={key}
        runnerId={me.id}
        emptyHint={
          <>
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
      {overview.data && <ProgressView runnerId={me.id} canEditGoal={overview.data.canEditPlan} focused />}
    </Page>
  );
}
