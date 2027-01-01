import { AuthProvider, useAuth, useMe } from './auth/AuthContext';
import { IntegrationsProvider } from './integrations/IntegrationsContext';
import { AppShell } from './components/layout/AppShell';
import { EmptyState, Icon, Loading, Page } from './components/ui';
import { btn } from './components/styles';
import { AuthPage } from './pages/AuthPage';
import { Landing } from './pages/landing/Landing';
import { ProgressCenterHome, RunnerCenterPage } from './pages/runner/ProgressCenter';
import { RunnerActivitiesPage, RunnerCalendarPage, RunnerProgressPage } from './pages/runner/RunnerPages';
import { DataSources } from './pages/settings/DataSources';
import { CoachPage, LevelPage, ProfileSettings } from './pages/settings/ProfileSettings';
import { Roster } from './pages/trainer/Roster';
import { RunnerDetail } from './pages/trainer/RunnerDetail';
import { href, useRoute, type Route } from './router';
import { t, useLang } from './i18n/i18n';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Onboarding } from './pages/runner/Onboarding';
import { AdminPage } from './pages/admin/AdminPage';
import { api } from './lib/api';
import { isNativeRecordingPlatform, NativeRecordingSync } from './lib/nativeRecording';
import { offlineNativeRunner } from './lib/offlineNativeRunner';
import { MyPlansPage } from './pages/plans/MyPlans';
import { PlanEditor } from './pages/plans/PlanEditor';

// Recording runs only in the phone app: a browser stops GPS when the screen locks.
const NativeRecording = lazy(() => import('./pages/runner/NativeRecordActivity').then(m=>({default:m.NativeRecordActivity})));

function NotFound() {
  return (
    <Page>
      <EmptyState main icon="explore_off" title={t('This page doesn’t exist')}>
        <a href={href.home} className={btn.primary}>
          {t('Go home')}
        </a>
      </EmptyState>
    </Page>
  );
}

function RunnerRoutes({ route, isAdmin }: { route: Route; isAdmin: boolean }) {
  switch (route.name) {
    case 'home':
    case 'login':
    case 'signup':
      return <ProgressCenterHome />;
    case 'goal':
    case 'recovery':
    case 'forecast':
    case 'races':
      return <RunnerCenterPage key={route.name} section={route.name} />;
    case 'calendar':
      return <RunnerCalendarPage />;
    case 'activities':
      return <RunnerActivitiesPage />;
    case 'progress':
      return <RunnerProgressPage />;
    case 'data-sources':
      return <DataSources />;
    case 'coach':
      return <CoachPage />;
    case 'level':
      return <LevelPage />;
    case 'profile':
      return <ProfileSettings />;
    // Runners don't write plans (admins can); old links to "My plans" land on the calendar's plans.
    case 'plans':
      return isAdmin ? <MyPlansPage /> : <RunnerCalendarPage />;
    case 'plan-edit':
      return isAdmin ? <PlanEditor key={route.id ?? 'new'} id={route.id} /> : <NotFound />;
    default:
      return <NotFound />;
  }
}

function RunnerContent({ route, isAdmin }: { route: Route; isAdmin: boolean }) {
  const me = useMe();
  const active = route.name === 'record';
  const [opened, setOpened] = useState(active);
  useEffect(() => { if (active) setOpened(true); }, [active]);
  return (
    <>
      {!active && <RunnerRoutes route={route} isAdmin={isAdmin} />}
      {(active || opened) && (
        <div hidden={!active}>
          <Suspense fallback={<Page><Loading large /></Page>}>
            <NativeRecording key={me.id} ownerId={me.id} lt={me.language === 'lt'} visible={active} />
          </Suspense>
        </div>
      )}
    </>
  );
}

function TrainerRoutes({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
    case 'login':
    case 'signup':
      return <Roster />;
    case 'runner':
      return <RunnerDetail key={route.id} id={route.id} tab={route.tab} />;
    case 'profile':
      return <ProfileSettings />;
    case 'plans':
      return <MyPlansPage />;
    case 'plan-edit':
      return <PlanEditor key={route.id ?? 'new'} id={route.id} />;
    default:
      return <NotFound />;
  }
}

function SignedIn() {
  const me = useMe();
  const requested = useRoute();
  // Old links to the browser recorder open the activities.
  const route: Route = requested.name === 'record' && !isNativeRecordingPlatform() ? { name: 'activities' } : requested;
  // The new-runner wizard is a full screen of its own, without the app's menus.
  if (route.name === 'welcome' && me.role === 'runner') return <Onboarding />;
  return (
    <AppShell route={route}>
      {route.name === 'admin' && me.isAdmin ? (
        <AdminPage tab={route.tab} />
      ) : me.role === 'runner' ? (
        <IntegrationsProvider>
          <NativeRecordingSync key={me.id} ownerId={me.id} />
          <RunnerContent route={route} isAdmin={Boolean(me.isAdmin)} />
        </IntegrationsProvider>
      ) : (
        <TrainerRoutes route={route} />
      )}
    </AppShell>
  );
}

/** Counts this browser as a visitor once per day (the server stores no personal data). */
function useVisit(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const day = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem('runn-visit') === day) return;
    localStorage.setItem('runn-visit', day);
    void api('/api/visit', { method: 'POST' }).catch(() => undefined);
  }, [ready]);
}

function Gate() {
  const { status, error, retry } = useAuth();
  const route = useRoute();
  useVisit(status !== 'loading' && status !== 'offline');
  const nativeOwner=status==='offline'?offlineNativeRunner():null;
  useEffect(()=>{
    if(!nativeOwner?.id)return;
    const online=()=>retry();
    window.addEventListener('online',online);
    return ()=>window.removeEventListener('online',online);
  },[nativeOwner?.id,retry]);
  if(nativeOwner) return (
    <div className="min-h-screen bg-surface px-4 pb-8" style={{paddingTop:'max(1rem,env(safe-area-inset-top))'}}>
      <Suspense fallback={<Page><Loading large /></Page>}>
        <NativeRecording key={nativeOwner.id} ownerId={nativeOwner.id} lt={nativeOwner.language==='lt'} visible />
      </Suspense>
      <button type="button" className={btn.secondary} onClick={retry}>{t('Try again')}</button>
    </div>
  );
  if (status === 'loading')
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface">
        <Loading large label={t('Starting Runn…')} />
      </div>
    );
  if (status === 'offline')
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface p-6">
        <div className="max-w-md text-center space-y-4">
          <Icon name="cloud_off" className="text-5xl text-on-surface-variant" />
          <p className="font-headline text-xl text-on-surface">{t('Can’t reach the app server')}</p>
          <p className="text-sm font-body text-on-surface-variant">{error}</p>
          <button type="button" className={btn.primary} onClick={retry}>
            {t('Try again')}
          </button>
        </div>
      </div>
    );
  if (status === 'signed_out') {
    if (route.name === 'login' || route.name === 'signup') return <AuthPage key={route.name} mode={route.name} />;
    return <Landing />;
  }
  return <SignedIn />;
}

export default function App() {
  // Switching language remounts the pages so everything (including server text) reloads in it.
  const lang = useLang();
  useEffect(() => {
    document.title = t('Runn · training plans that know if they work');
  }, [lang]);
  return (
    <AuthProvider>
      <Gate key={lang} />
    </AuthProvider>
  );
}
