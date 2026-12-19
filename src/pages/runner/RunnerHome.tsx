import { useState } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import type { CalendarDay, DailyRecommendation, Insights, LabeledActivity, RunnerOverview } from '../../lib/api';
import { addDays, formatDate, formatDistance, KIND_META, metresToUnit, percent, startOfWeek, todayIso, unitLabel } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { defaultsToAdaptiveCoach } from '../../lib/adaptiveCoachEntry';
import { href } from '../../router';
import { Ring } from '../../components/charts';
import '../../components/runner/ritmas-today.css';
import { ActivityCard } from '../../components/runner/ActivityList';
import { AiCoachCard } from '../../components/runner/AiCoach';
import { DayModal } from '../../components/runner/DayModal';
import { GoalCard } from '../../components/runner/GoalCard';
import { StatusIcon } from '../../components/runner/status';
import { SyncButton } from '../../components/runner/SyncButton';
import { ErrorNote, Icon, Loading, Page } from '../../components/ui';
import { useSection } from '../../lib/sections';
import { PromoBanner } from '../../components/PromoBanner';
import { NoticeCard } from '../../components/NoticeCard';
import { btn } from '../../components/styles';
import { getLang, num, stored, t, tn } from '../../i18n/i18n';
import { ActivityDrawer } from '../../components/runner/ActivityDrawer';
import { RecoveryCard } from '../../components/runner/RecoveryCard';
import { TodayCard } from '../../components/runner/TodayCard';
import { NutritionCard } from '../../components/runner/NutritionCard';

type AdaptivePreview = {
  profile: object | null;
  plan?: { status: string; sessions: Array<{ date: string; kind: string; minutes: number }> };
};
const adaptiveKinds: Record<string, [string, string]> = {
  easy: ['Lengvas bėgimas', 'Easy run'],
  long: ['Ilgasis bėgimas', 'Long run'],
  tempo: ['Bėgimas tempu', 'Tempo run'],
  intervals: ['Intervalai', 'Intervals'],
  run_walk: ['Bėgimas ir ėjimas', 'Run and walk'],
};

function AdaptiveToday({ data, loading, error, today, retry }: {
  data?: AdaptivePreview; loading: boolean; error?: string; today: string; retry: () => void;
}) {
  const lt=getLang()==='lt';
  const next = data?.profile && data.plan && data.plan.status!=='hold' ? data.plan.sessions.find(
    s=>s.date>=today&&Number.isFinite(s.minutes)&&s.minutes>0&&Object.hasOwn(adaptiveKinds,s.kind),
  ) : undefined;
  return <section className="ritmas-today-hero">
    <p className="ritmas-today-hero-label">{lt?'Adaptyvaus trenerio pasiūlymas':'Adaptive coach suggestion'}</p>
    <div className="ritmas-today-hero-body">
      <span className="ritmas-today-hero-icon"><Icon name="auto_awesome" /></span>
      <div className="min-w-0">
        {error ? <ErrorNote message={error} onRetry={retry} /> : loading&&!data ? <Loading /> : <>
          <h2 className="ritmas-today-hero-title">{next
            ? adaptiveKinds[next.kind][lt?0:1]
            : !data?.profile ? (lt?'Nustatyk trenerį':'Set up your coach')
            : (lt?'Naujas bėgimas kol kas nesiūlomas':'No new run suggested yet')}</h2>
          {next && <div className="ritmas-today-hero-facts"><span>{formatDate(next.date,{weekday:'short',month:'short',day:'numeric'})}</span><span>{next.minutes} min.</span></div>}
          <p className="ritmas-today-hero-notes">{next
            ? (lt?'Tai pasiūlymas, ne į kalendorių įrašyta treniruotė.':'This is a suggestion, not a saved calendar workout.')
            : (lt?'Atverk trenerį ir pamatyk, kokių duomenų trūksta arba kodėl pasiūlymas pristabdytas.':'Open the coach to see what is missing or why it has paused suggestions.')}</p>
        </>}
        <a className="ritmas-today-hero-action mt-3" href={href.adaptiveCoach}>
          {lt?'Atverti adaptyvų trenerį':'Open adaptive coach'} <Icon name="arrow_outward" className="text-base" />
        </a>
      </div>
    </div>
  </section>;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? t('Good morning') : h < 18 ? t('Good afternoon') : t('Good evening');
}

export function RunnerHome() {
  const me = useMe();
  const { coach } = useAuth();
  const adaptiveMode=defaultsToAdaptiveCoach(me);
  const adaptive=useApi<AdaptivePreview>(adaptiveMode?'/api/adaptive-coach':null);
  const u = me.units;
  const today = todayIso();
  const weekStart = startOfWeek(today);
  const overview = useApi<RunnerOverview>(`/api/runners/${me.id}`);
  // Keep yesterday for the agenda and enough future days to find the next real session.
  const from = addDays(today, -1) < weekStart ? addDays(today, -1) : weekStart;
  const to = addDays(today, 14);
  const week = useApi<{ today: string; days: CalendarDay[] }>(`/api/runners/${me.id}/calendar?from=${from}&to=${to}`);
  const insights = useApi<Insights>(`/api/runners/${me.id}/insights`);
  const recent = useApi<{ activities: LabeledActivity[] }>(`/api/runners/${me.id}/activities?limit=1`);
  const show = {
    connect: useSection('today.connect'),
    aiPlan: useSection('today.aiPlan'),
    daily: useSection('today.daily'),
    recovery: useSection('today.recovery'),
    today: useSection('today.today'),
    week: useSection('today.week'),
    weekStrip: useSection('today.weekStrip'),
    recent: useSection('today.recent'),
    nutrition: useSection('today.nutrition'),
    goal: useSection('today.goal'),
  };
  // The main card on top is today's session; the Runn trainer's change (if any) is shown inside it.
  const daily = useApi<{ active: boolean; recommendation: DailyRecommendation | null }>(!adaptiveMode && me.runnTrainer?.active ? `/api/runners/${me.id}/daily` : null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [openActivity, setOpenActivity] = useState<string | null>(null);

  const reloadAll = () => {
    overview.reload();
    week.reload();
    insights.reload();
    recent.reload();
    if(adaptiveMode)adaptive.reload();
  };

  const days = week.data?.days ?? [];
  const todayDay = days.find((d) => d.date === today);
  const openDay = days.find((d) => d.date === openDate);
  const nextDay = days.find((d) => d.date > today && d.workout && d.workout.kind !== 'rest' && d.availability?.status !== 'unavailable');
  const nextWorkout = nextDay?.workout;
  const connected = overview.data?.runner.connections;
  const noConnections = connected && !connected.garmin && !connected.strava && !connected.suunto && !overview.data?.runner.isDemo;
  const thisWeek = insights.data?.weeks.at(-1);
  const target=insights.data?.goal;
  const daysToGoal=target?Math.round((Date.parse(target.raceDate)-Date.parse(today))/86400000):null;
  const done=thisWeek?.actualDistanceM;
  const planned=thisWeek?.plannedDistanceM;
  const weekRatio=done!=null&&planned!=null&&planned>0?Math.min(1,Math.max(0,done/planned)):null;

  return (
    <Page wide>
      <div className="ritmas-today">
      <header className="ritmas-today-heading">
        <div>
          <p className="ritmas-kicker">{formatDate(today, { weekday:'long', month:'long', day:'numeric' })}</p>
          <h1>{greeting()}, <span>{me.name.split(' ')[0]}</span></h1>
        </div>
        {overview.data && !noConnections && <SyncButton runnerId={me.id} lastSyncAt={overview.data.runner.lastSyncAt} onSynced={reloadAll} />}
      </header>

      {show.today && adaptiveMode && <AdaptiveToday data={adaptive.data} loading={adaptive.loading} error={adaptive.error} today={today} retry={adaptive.reload} />}
      {show.today && !adaptiveMode && (
        <TodayCard
          runnerId={me.id}
          day={todayDay}
          loading={week.loading}
          units={u}
          rec={me.runnTrainer?.active && show.daily ? (daily.data?.recommendation ?? null) : null}
          restNote={coach ? t('Enjoy it, or check with your trainer.') : t('Recover well.')}
          presentation="ritmas"
          onOpenWorkout={() => setOpenDate(today)}
          onNotFeelingIt={() => setOpenDate(today)}
          onChanged={() => {
            daily.reload();
            reloadAll();
          }}
        />
      )}

      {show.today && !adaptiveMode && (!todayDay?.workout || todayDay.workout.kind === 'rest') && nextDay && nextWorkout && (
        <section className="ritmas-next-session">
          <div className="min-w-0">
            <p className="ritmas-kicker">{getLang() === 'lt' ? 'Artimiausia treniruotė' : 'Next workout'}</p>
            <h2>{stored(nextWorkout.title)}</h2>
            <p>{formatDate(nextDay.date, {month:'short', day:'numeric', weekday:'short'})}{nextWorkout.distanceM != null && ` · ${formatDistance(nextWorkout.distanceM,u)}`}</p>
          </div>
          <button type="button" className="ritmas-text-action" onClick={() => setOpenDate(nextDay.date)}>{t('View workout')} <Icon name="arrow_outward" /></button>
        </section>
      )}

      {(show.goal || show.week) && <div className="ritmas-overview">
        {show.goal && (
          <section className="ritmas-overview-card">
            <div className="ritmas-overview-top"><p className="ritmas-kicker">{t('Goal')}</p><Icon name="flag" /></div>
            {insights.error && !insights.data ? <ErrorNote message={insights.error} onRetry={insights.reload}/>: !insights.data
            ? <Loading/> : <>
            <h2>{target?.raceName ?? t('No goal race yet')}</h2>
            {target && <p className="ritmas-overview-hint">
              {daysToGoal!=null&&daysToGoal>0 ? tn(daysToGoal,'{n} day to go','{n} days to go') : daysToGoal===0?t('Race day!'):t('Race has passed')}
              {' · '}{formatDistance(target.distanceM,u)}
            </p>}
            {target && insights.data?.planFitsGoal===false && <p className="text-sm font-semibold text-error">{t('This plan doesn’t fit your goal.')}</p>}
            <a className="ritmas-text-action" href={href.progress}>{target?t('View goal'):t('Set goal')} <Icon name="arrow_outward" className="!text-base" /></a>
            {target&&insights.data&&<details className="ritmas-subdetails">
              <summary>{t('Goal details')}</summary>
              <GoalCard insights={insights.data} canEdit={false} compact />
            </details>}
            </>}
          </section>
        )}
        {show.week && (
          <section className="ritmas-overview-card">
            <div className="ritmas-overview-top"><p className="ritmas-kicker">{t('This week')}</p><Icon name="timeline" /></div>
            <h2 className="ritmas-distance">{done!=null?formatDistance(done,u):'–'}</h2>
            {planned!=null&&planned>0&&<p className="ritmas-overview-hint">{t('of {planned} {unit} planned',{planned:num(metresToUnit(planned,u),0),unit:unitLabel(u)})}</p>}
            {weekRatio!=null&&<div className="ritmas-week-meter" role="progressbar" aria-label={t('Weekly distance progress')} aria-valuenow={Math.round(weekRatio*100)}><span style={{width:weekRatio*100+'%'}} /></div>}
            <a className="ritmas-text-action" href={href.progress}>{t('Progress')} <Icon name="arrow_outward" className="!text-base" /></a>
            {thisWeek&&<details className="ritmas-subdetails">
              <summary>{t('Week details')}</summary>
              <div className="flex items-center gap-3">
                <Ring quiet value={thisWeek.adherence.rate??null} label={t('This week’s adherence {pct}',{pct:percent(thisWeek.adherence.rate)})} />
                <p className="text-sm" >{t('{done} done · {missed} missed so far',{done:thisWeek.adherence.completed,missed:thisWeek.adherence.missed})}</p>
              </div>
            </details>}
          </section>
        )}
      </div>}

      {show.aiPlan && !adaptiveMode && <AiCoachCard onPlanChanged={reloadAll} />}

      {me.profile && !me.profile.completed && (
        <NoticeCard icon="person_check" title={t('Finish your profile')} text={t('Answer a few questions and get a plan made for you.')} action={{ href: href.welcome, label: t('Continue') }} />
      )}

      {/* Saved calendar is distinct from adaptive suggestions. */}
      {show.weekStrip && (
      <section aria-label={t('Coming up')} className="ritmas-agenda space-y-3">
        <div className="flex items-center justify-between">
          <h2>{adaptiveMode?(getLang()==='lt'?'Išsaugotas RUNN kalendorius':'Saved RUNN calendar'):t('Coming up')}</h2>
          <a href={href.calendar} className={`${btn.ghost} !text-on-surface-variant`} aria-label={t('Full calendar')}>
            <Icon name="calendar_month" className="text-base" /> <Icon name="arrow_forward" className="text-base" />
          </a>
        </div>
        <ErrorNote message={week.error} onRetry={week.reload} />
        <div className="grid grid-cols-3 gap-2 md:gap-3">
          {[addDays(today, -1), today, addDays(today, 1)].map((date, i) => {
            const d = days.find((x) => x.date === date);
            const w = d?.workout;
            const session = w && w.kind !== 'rest';
            const isToday = date === today;
            return (
              <button
                key={date}
                type="button"
                onClick={() => d && setOpenDate(date)}
                className={`ritmas-agenda-card relative rounded-xl md:rounded-2xl p-2.5 md:p-3 text-left border transition-colors flex flex-col gap-1 min-h-24 md:min-h-28 ${
                  isToday ? 'border-on-surface/30 bg-surface-container-lowest ring-1 ring-on-surface/20' : i === 0 ? 'border-outline-variant/20 bg-surface-container' : 'border-outline-variant/20 bg-surface-container-lowest hover:bg-surface-container-low'
                } ${d?.availability?.status === 'unavailable' ? 'bg-error-container/50' : d?.availability?.status === 'low' ? 'bg-warning-container' : ''}`}
              >
                <span className={`text-[10px] md:text-[11px] font-label uppercase ${isToday ? 'text-on-surface font-bold' : 'text-on-surface-variant'}`}>
                  {[t('Yesterday'), t('Today'), t('Tomorrow')][i]}
                </span>
                <span className="flex h-7 w-7 md:h-9 md:w-9 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant">
                  <Icon name={session ? KIND_META[w.kind].icon : 'bedtime'} className="!text-[16px] md:!text-lg" />
                </span>
                <span className="text-xs font-label font-semibold text-on-surface leading-tight line-clamp-2">{w ? stored(w.title) : t('Nothing planned')}</span>
                {session && w.distanceM != null && <span className="text-[11px] font-label text-on-surface-variant tabular-nums">{formatDistance(w.distanceM, u, 0)}</span>}
                {d?.status && ['completed', 'partial', 'missed'].includes(d.status) && (
                  <span className="absolute right-2 top-2">
                    <StatusIcon status={d.status} className="scale-90" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
      )}

      {(show.recovery || show.nutrition || show.recent || (show.connect && noConnections) || (!adaptiveMode && me.runnTrainer?.trialAvailable && !coach)) && (
        <details className="ritmas-extra">
          <summary><span>{t('More from your training')}</span><Icon name="expand_more" /></summary>
          <div className="ritmas-extra-grid">
            {show.recovery&&week.data&&<RecoveryCard runnerId={me.id} self
              hardToday={!me.runnTrainer?.active&&todayDay?.workout&&['tempo','intervals','long','race'].includes(todayDay.workout.kind)?stored(todayDay.workout.title):null}
              todayFlagged={Boolean(todayDay?.availability)} onChanged={reloadAll}/>}
            {show.nutrition&&<NutritionCard runnerId={me.id}/>}
            {show.recent&&<section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-headline text-lg text-on-surface">{t('Latest activity')}</h2>
                <a href={href.activities} className={btn.ghost}>{t('All activities')} <Icon name="arrow_forward" className="text-base"/></a>
              </div>
              {recent.data?.activities.length?<ul className="space-y-3">{recent.data.activities.map(a=><ActivityCard key={a.id} a={a} onOpen={()=>setOpenActivity(a.id)}/>)}</ul>
                :recent.loading?<Loading/>:<p className="text-sm text-on-surface-variant">{t('No activities yet.')}</p>}
            </section>}
            {show.connect&&noConnections&&<NoticeCard icon="link" title={t('Connect Garmin or Strava')} text={t('Your runs will appear here automatically and be matched to your plan.')} action={{href:href.dataSources,label:t('Connect')}}/>}
            {!adaptiveMode&&me.runnTrainer?.trialAvailable&&!coach&&<PromoBanner compact cta={{href:href.coach,label:t('Try 30 days free')}}/>}
          </div>
        </details>
      )}

      </div>
      {openActivity && <ActivityDrawer runnerId={me.id} activityId={openActivity} onClose={() => setOpenActivity(null)} />}
      {openDay && (
        <DayModal
          runnerId={me.id}
          day={openDay}
          today={week.data?.today ?? today}
          canEditPlan={overview.data?.canEditPlan ?? false}
          canEditAvailability
          onClose={() => setOpenDate(null)}
          onChanged={reloadAll}
        />
      )}
    </Page>
  );
}
