import { useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import type { Insights, RunnerOverview } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { canOpenRunnCoach, defaultsToRunnCoach } from '../../lib/adaptiveCoachEntry';
import { href } from '../../router';
import { ActivityList } from '../../components/runner/ActivityList';
import { AiCoachCard } from '../../components/runner/AiCoach';
import { AdaptiveCoachCard } from '../../components/runner/AdaptiveCoach';
import { CalendarView } from '../../components/runner/CalendarView';
import { PlanHeader } from '../../components/runner/PlanSwitch';
import { ProgressView } from '../../components/runner/ProgressView';
import { SyncButton } from '../../components/runner/SyncButton';
import { Icon, Page } from '../../components/ui';
import { btn } from '../../components/styles';
import { t } from '../../i18n/i18n';

import { CenterHeader } from './ProgressCenter';
import { FiveAssessments } from '../../components/runner/FiveAssessments';
import { CoachPreferences } from '../../components/runner/CoachPreferences';
import { getLang } from '../../i18n/i18n';

function useOverview() {
  const me = useMe();
  return useApi<RunnerOverview>(`/api/runners/${me.id}`);
}

export function RunnerCalendarPage() {
  const me = useMe();
  const overview = useOverview();
  const insights = useApi<Insights>(`/api/runners/${me.id}/insights`);
  const [preferences,setPreferences]=useState(false);
  const canEditPlan = overview.data?.canEditPlan ?? false;
  const [calendarKey, setCalendarKey] = useState(0);
  const [planEdits, setPlanEdits] = useState(0);
  return (
    <Page wide>
      <CenterHeader title={getLang()==='lt'?'Treniruočių planas':'Training plan'} onSettings={defaultsToRunnCoach(me)?()=>setPreferences(true):undefined}/>
      {preferences&&<CoachPreferences onClose={()=>setPreferences(false)} onSaved={()=>setCalendarKey(k=>k+1)}/>}
      {/* Every self-coached runner can open the catalog, including those on Igno planas. */}
      {<PlanHeader runnerId={me.id} self hasTrainer={Boolean(me.coachId)} onChanged={() => setCalendarKey((k) => k + 1)} />}
      {/* One line, only while a written plan waits for the runner's approval: this is the only place to review it. */}
      {!defaultsToRunnCoach(me) && <AiCoachCard key={planEdits} compact onPlanChanged={() => setCalendarKey((k) => k + 1)} />}
      {overview.data && (
        <CalendarView key={calendarKey} runnerId={me.id} canEditPlan={canEditPlan} canEditAvailability goal={insights.data?.goal} onChanged={() => setPlanEdits((n) => n + 1)} />
      )}
    </Page>
  );
}

export function RunnerAdaptiveCoachPage() {
  const me=useMe();
  return <Page>
    <a className={btn.ghost} href={href.calendar}><Icon name="arrow_back" /> {t('Calendar')}</a>
    {canOpenRunnCoach(me) ? <AdaptiveCoachCard initiallyOpen /> : <p>{t('This page doesn’t exist')}</p>}
  </Page>;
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
      <FiveAssessments/>
      {overview.data && <ProgressView runnerId={me.id} canEditGoal={overview.data.canEditPlan} focused />}
    </Page>
  );
}
