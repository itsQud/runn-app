import { useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import type { RunnerOverview } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { ActivityList } from '../../components/runner/ActivityList';
import { CalendarView } from '../../components/runner/CalendarView';
import { PlanHeader } from '../../components/runner/PlanSwitch';
import { ProgressView } from '../../components/runner/ProgressView';
import { SyncButton } from '../../components/runner/SyncButton';
import { Loading, Page } from '../../components/ui';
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
  const canEditPlan = overview.data?.canEditPlan ?? false;
  const [calendarKey, setCalendarKey] = useState(0);
  const [headerKey, setHeaderKey] = useState(0);
  return (
    <Page>
      <CenterHeader title={getLang()==='lt'?'Treniruočių planas':'Training plan'}/>
      <PlanHeader key={`header-${headerKey}`} runnerId={me.id} self onChanged={() => setCalendarKey((k) => k + 1)} />
      {overview.loading && !overview.data && <Loading label={t('Loading calendar…')} />}
      {overview.data && (
        <CalendarView key={`calendar-${calendarKey}`} runnerId={me.id} canEditPlan={canEditPlan} canEditAvailability onPlanUpdated={() => setHeaderKey((k) => k + 1)} />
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
      <CenterHeader title={t('Activities')} actions={overview.data && (connected?.garmin || connected?.suunto) && (
          <SyncButton
            runnerId={me.id}
            lastSyncAt={overview.data.runner.lastSyncAt}
            onSynced={() => {
              overview.reload();
              setKey((k) => k + 1);
            }}
          />
      )} />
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
    <Page>
      <CenterHeader title={t('Progress')} />
      {overview.loading && !overview.data && <Loading label={t('Crunching the numbers…')} />}
      {overview.data && <ProgressView runnerId={me.id} canEditGoal={overview.data.canEditPlan} focused />}
    </Page>
  );
}
