import { useEffect, useState } from 'react';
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
import { Card, Icon, Page } from '../../components/ui';
import { btn } from '../../components/styles';
import { t } from '../../i18n/i18n';

import { useSection } from '../../lib/sections';
import { CenterHeader } from './ProgressCenter';
import { FiveAssessments } from '../../components/runner/FiveAssessments';
import { CoachPreferences } from '../../components/runner/CoachPreferences';
import { getLang } from '../../i18n/i18n';
import { SevenDays } from '../../components/runner/SevenDays';

/** One line asking to connect Garmin (sync then sends the plan to the watch by itself). */
function GarminConnectLine() {
  return (
    <Card className="p-3 pl-4 flex items-center gap-3">
      <Icon name="watch" className="text-xl text-primary" />
      <a href={href.dataSources} className={`${btn.secondary} shrink-0`}>
        {t('Connect Garmin')}
      </a>
    </Card>
  );
}

function useOverview() {
  const me = useMe();
  return useApi<RunnerOverview>(`/api/runners/${me.id}`);
}

export function RunnerCalendarPage() {
  const me = useMe();
  const overview = useOverview();
  const showGarmin = useSection('calendar.garmin');
  const insights = useApi<Insights>(`/api/runners/${me.id}/insights`);
  const [preferences,setPreferences]=useState(false);
  const canEditPlan = overview.data?.canEditPlan ?? false;
  const [calendarKey, setCalendarKey] = useState(0);
  const [planEdits, setPlanEdits] = useState(0);
  useEffect(()=>{const applied=()=>setCalendarKey(k=>k+1);window.addEventListener('runn-plan-applied',applied);return()=>window.removeEventListener('runn-plan-applied',applied)},[]);
  return (
    <Page wide>
      <CenterHeader title={getLang()==='lt'?'Treniruočių planas':'Training plan'} onSettings={defaultsToRunnCoach(me)?()=>setPreferences(true):undefined}/>
      {defaultsToRunnCoach(me)&&<AdaptiveCoachCard key={planEdits} initiallyOpen/>}
      {preferences&&<CoachPreferences onClose={()=>setPreferences(false)} onSaved={()=>setPlanEdits(n=>n+1)}/>}
      {/* Every self-coached runner can open the catalog, including those on Igno planas. */}
      {<PlanHeader runnerId={me.id} self hasTrainer={Boolean(me.coachId)} onChanged={() => setCalendarKey((k) => k + 1)} />}
      {!defaultsToRunnCoach(me) && overview.data && <SevenDays runnerId={me.id} canEditPlan={canEditPlan} version={calendarKey + planEdits} onChanged={() => setCalendarKey((k) => k + 1)} />}
      {!defaultsToRunnCoach(me) && <AiCoachCard key={planEdits} compact onPlanChanged={() => setCalendarKey((k) => k + 1)} />}
      {!defaultsToRunnCoach(me) && showGarmin && overview.data && !overview.data.runner.connections.garmin && <GarminConnectLine />}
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
