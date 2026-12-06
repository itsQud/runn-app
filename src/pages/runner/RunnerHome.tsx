import { useState } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import type { CalendarDay, Insights, LabeledActivity, RunnerOverview } from '../../lib/api';
import { addDays, formatDate, formatDistance, formatDuration, formatPace, KIND_META, metresToUnit, percent, startOfWeek, todayIso, unitLabel } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { Ring } from '../../components/charts';
import { ActivityCard } from '../../components/runner/ActivityList';
import { AiCoachCard } from '../../components/runner/AiCoach';
import { DayModal } from '../../components/runner/DayModal';
import { GoalCard } from '../../components/runner/GoalCard';
import { StatusIcon } from '../../components/runner/status';
import { SyncButton } from '../../components/runner/SyncButton';
import { Card, CardTitle, ErrorNote, Icon, Loading, Page, PageHeader } from '../../components/ui';
import { useSection } from '../../lib/sections';
import { PromoBanner } from '../../components/PromoBanner';
import { btn } from '../../components/styles';
import { num, stored, t } from '../../i18n/i18n';
import { ActivityDrawer } from '../../components/runner/ActivityDrawer';
import { RecoveryCard } from '../../components/runner/RecoveryCard';
import { DailyRecommendationCard } from '../../components/runner/RunnTrainer';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? t('Good morning') : h < 18 ? t('Good afternoon') : t('Good evening');
}

export function RunnerHome() {
  const me = useMe();
  const { coach } = useAuth();
  const u = me.units;
  const today = todayIso();
  const weekStart = startOfWeek(today);
  const overview = useApi<RunnerOverview>(`/api/runners/${me.id}`);
  // This week, stretched to cover yesterday and tomorrow for "Coming up".
  const from = addDays(today, -1) < weekStart ? addDays(today, -1) : weekStart;
  const to = addDays(today, 1) > addDays(weekStart, 6) ? addDays(today, 1) : addDays(weekStart, 6);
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
    goal: useSection('today.goal'),
  };
  // The main card on top: the Runn trainer's advice for today, or (without it) sleep and recovery.
  const daily = useApi<{ active: boolean; recommendation: unknown }>(me.runnTrainer?.active ? `/api/runners/${me.id}/daily` : null);
  const heroIsDaily = Boolean(me.runnTrainer?.active && show.daily && (daily.loading || !daily.data || (daily.data.active && daily.data.recommendation)));
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [openActivity, setOpenActivity] = useState<string | null>(null);

  const reloadAll = () => {
    overview.reload();
    week.reload();
    insights.reload();
    recent.reload();
  };

  const days = week.data?.days ?? [];
  const todayDay = days.find((d) => d.date === today);
  const openDay = days.find((d) => d.date === openDate);
  const connected = overview.data?.runner.connections;
  const noConnections = connected && !connected.garmin && !connected.strava && !overview.data?.runner.isDemo;
  const thisWeek = insights.data?.weeks.at(-1);

  return (
    <Page wide>
      <PageHeader
        eyebrow={formatDate(today, { weekday: 'long', month: 'long', day: 'numeric' })}
        title={
          <>
            {greeting()}, <span className="font-semibold text-primary">{me.name.split(' ')[0]}</span>
          </>
        }
        actions={overview.data && !noConnections ? <SyncButton runnerId={me.id} lastSyncAt={overview.data.runner.lastSyncAt} onSynced={reloadAll} /> : undefined}
      />

      {heroIsDaily ? <DailyRecommendationCard runnerId={me.id} self isHero onChanged={reloadAll} /> : null}
      {!heroIsDaily && show.recovery && week.data && (
        <RecoveryCard
          isHero
          runnerId={me.id}
          self
          hardToday={!me.runnTrainer?.active && todayDay?.workout && ['tempo', 'intervals', 'long', 'race'].includes(todayDay.workout.kind) ? stored(todayDay.workout.title) : null}
          todayFlagged={Boolean(todayDay?.availability)}
          onChanged={reloadAll}
        />
      )}

      {me.profile && !me.profile.completed && (
        <Card className="p-3 pl-4 flex items-center gap-3">
          <Icon name="person_check" className="text-xl text-primary" />
          <p className="flex-1 min-w-0 text-sm font-label text-on-surface">{t('Finish your profile to get a plan made for you.')}</p>
          <a href={href.welcome} className={`${btn.primary} shrink-0`}>
            {t('Continue')}
          </a>
        </Card>
      )}

      {me.runnTrainer?.trialAvailable && !coach && <PromoBanner compact cta={{ href: href.coach, label: t('Try 30 days free') }} />}

      {show.connect && noConnections && (
        <Card className="p-5 flex flex-col sm:flex-row sm:items-center gap-4 bg-primary-fixed/30 border-primary/20">
          <Icon name="link" className="text-primary text-3xl" />
          <div className="flex-1">
            <p className="font-headline text-on-surface">{t('Connect Garmin or Strava')}</p>
            <p className="text-sm font-body text-on-surface-variant">{t('Your runs will appear here automatically and be matched to your plan.')}</p>
          </div>
          <a href={href.dataSources} className={btn.primary}>
            {t('Connect')}
          </a>
        </Card>
      )}

      {show.aiPlan && <AiCoachCard onPlanChanged={reloadAll} />}

      {heroIsDaily && show.recovery && week.data && (
        <RecoveryCard
          runnerId={me.id}
          self
          hardToday={!me.runnTrainer?.active && todayDay?.workout && ['tempo', 'intervals', 'long', 'race'].includes(todayDay.workout.kind) ? stored(todayDay.workout.title) : null}
          todayFlagged={Boolean(todayDay?.availability)}
          onChanged={reloadAll}
        />
      )}



      <div className="grid lg:grid-cols-[1.3fr_1fr] gap-6">
        {/* Today */}
        {show.today && (
        <Card className="p-6 flex flex-col">
          <CardTitle action={todayDay?.status && <StatusIcon status={todayDay.status} />}>{t('Today')}</CardTitle>
          {week.loading && !week.data ? (
            <Loading />
          ) : todayDay?.workout && todayDay.workout.kind !== 'rest' ? (
            <div className="flex-1 flex flex-col">
              <div className="flex items-start gap-4">
                <span className={`w-14 h-14 rounded-2xl flex items-center justify-center ${KIND_META[todayDay.workout.kind].chip}`}>
                  <Icon name={KIND_META[todayDay.workout.kind].icon} className="text-2xl" />
                </span>
                <div className="min-w-0">
                  <p className="font-headline text-2xl text-on-surface">{stored(todayDay.workout.title)}</p>
                  <p className="text-sm font-label text-on-surface-variant mt-0.5">
                    {[
                      todayDay.workout.distanceM && formatDistance(todayDay.workout.distanceM, u),
                      todayDay.workout.durationS && formatDuration(todayDay.workout.durationS),
                      todayDay.workout.paceSPerKm && t('at {pace}', { pace: formatPace(todayDay.workout.paceSPerKm, u) }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              </div>
              {todayDay.workout.notes && <p className="text-sm font-body text-on-surface-variant mt-4 leading-relaxed">{stored(todayDay.workout.notes)}</p>}
              {todayDay.activities.some((a) => a.isRun) && (
                <p className="text-sm font-label text-secondary mt-4 flex items-center gap-1.5">
                  <Icon name="check_circle" className="text-base" filled /> {t('Done:')}{' '}
                  {formatDistance(todayDay.activities.filter((a) => a.isRun).reduce((s, a) => s + (a.distanceM ?? 0), 0), u)}
                </p>
              )}
              <div className="mt-auto pt-5 flex flex-wrap gap-2">
                <button type="button" className={btn.secondary} onClick={() => setOpenDate(today)}>
                  <Icon name="battery_3_bar" className="text-base" /> {t('Not feeling it?')}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col">
              <div className="flex items-center gap-4">
                <span className="w-14 h-14 rounded-2xl bg-surface-container-high flex items-center justify-center text-on-surface-variant">
                  <Icon name="bedtime" className="text-2xl" />
                </span>
                <div>
                  <p className="font-headline text-2xl text-on-surface">{todayDay?.workout ? t('Rest day') : t('Nothing planned')}</p>
                  <p className="text-sm font-label text-on-surface-variant">
                    {stored(todayDay?.workout?.notes) ?? (coach ? t('Enjoy it, or check with your trainer.') : t('Recover well.'))}
                  </p>
                </div>
              </div>
            </div>
          )}
          {todayDay?.availability && (
            <p className="mt-4 text-xs font-label rounded-lg bg-surface-container-low p-2.5 text-on-surface-variant">
              {todayDay.availability.status === 'unavailable' ? t('You marked today as “can’t train”') : t('You marked today as “low intensity”')}
              {todayDay.availability.note ? `: ${stored(todayDay.availability.note)}` : ''}.
            </p>
          )}
        </Card>
        )}

        {/* This week summary */}
        {show.week && (
        <Card className="p-6">
          <CardTitle action={<a className={btn.ghost} href={href.progress}>{t('Progress')}</a>}>{t('This week')}</CardTitle>
          <div className="flex items-center gap-5">
            <Ring value={thisWeek?.adherence.rate ?? null} label={t('This week’s adherence {pct}', { pct: percent(thisWeek?.adherence.rate) })} />
            <dl className="space-y-2">
              <div>
                <dt className="text-xs font-label text-on-surface-variant">{t('Ran')}</dt>
                <dd className="font-headline text-2xl text-on-surface">
                  {thisWeek ? num(metresToUnit(thisWeek.actualDistanceM, u), 1) : '–'}{' '}
                  <span className="text-sm text-on-surface-variant">
                    {t('of {planned} {unit} planned', { planned: thisWeek ? num(metresToUnit(thisWeek.plannedDistanceM, u), 0) : '–', unit: unitLabel(u) })}
                  </span>
                </dd>
              </div>
              <div className="text-xs font-label text-on-surface-variant">
                {thisWeek ? t('{done} done · {missed} missed so far', { done: thisWeek.adherence.completed, missed: thisWeek.adherence.missed }) : ''}
              </div>
            </dl>
          </div>
        </Card>
        )}
      </div>

      {/* Coming up: yesterday, today, tomorrow */}
      {show.weekStrip && (
      <section aria-label={t('Coming up')} className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-lg text-on-surface">{t('Coming up')}</h2>
          <a href={href.calendar} className={btn.ghost} aria-label={t('Full calendar')}>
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
                className={`relative rounded-2xl p-3 text-left border transition-colors flex flex-col gap-1 min-h-28 ${
                  isToday ? 'border-primary bg-surface-container-lowest ring-1 ring-primary' : i === 0 ? 'border-outline-variant/20 bg-surface-container' : 'border-outline-variant/20 bg-surface-container-lowest hover:bg-surface-container-low'
                } ${d?.availability?.status === 'unavailable' ? 'bg-error-container/50' : d?.availability?.status === 'low' ? 'bg-[#fff3df]' : ''}`}
              >
                <span className={`text-[11px] font-label uppercase ${isToday ? 'text-primary font-bold' : 'text-on-surface-variant'}`}>
                  {[t('Yesterday'), t('Today'), t('Tomorrow')][i]}
                </span>
                <span className={`flex h-9 w-9 items-center justify-center rounded-full ${session ? KIND_META[w.kind].chip : 'bg-surface-container-high text-on-surface-variant'}`}>
                  <Icon name={session ? KIND_META[w.kind].icon : 'bedtime'} className="text-lg" />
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

      <div className="grid lg:grid-cols-[1.3fr_1fr] gap-6 items-start">
        {show.recent ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-lg text-on-surface">{t('Latest activity')}</h2>
            <a href={href.activities} className={btn.ghost}>
              {t('All activities')} <Icon name="arrow_forward" className="text-base" />
            </a>
          </div>
          {recent.data?.activities.length ? (
            <ul className="space-y-3">
              {recent.data.activities.map((a) => (
                <ActivityCard key={a.id} a={a} onOpen={() => setOpenActivity(a.id)} />
              ))}
            </ul>
          ) : recent.loading ? (
            <Loading />
          ) : (
            <p className="text-sm font-body text-on-surface-variant">{t('No activities yet.')}</p>
          )}
        </section>
        ) : (
          <div />
        )}
        <div className="space-y-6">
          {show.goal && insights.data && <GoalCard insights={insights.data} canEdit={false} compact />}
        </div>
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
