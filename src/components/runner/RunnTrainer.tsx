// Runn trainer (first 30 days free, then 8.90 € a month): subscription settings, daily recommendation, activity and calendar insights.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { api, errorText, type ActivityInsight, type CalendarInsight, type DailyRecommendation } from '../../lib/api';
import { formatDate, formatDistance, formatPace, metresToUnit, timeAgo } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { num, stored, t } from '../../i18n/i18n';
import { Card, ErrorNote, Icon } from '../ui';
import { btn, btnCompact, hero } from '../styles';
import { RUNN_TRAINER_FEATURES } from './coachMeta';

const price = () => `${num(8.9, 2)} €`;

export function TrainerMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'w-14 h-14 text-3xl rounded-2xl' : size === 'sm' ? 'w-7 h-7 text-base rounded-lg' : 'w-11 h-11 text-2xl rounded-2xl';
  return (
    <span aria-hidden className={`${cls} shrink-0 flex items-center justify-center text-on-primary bg-gradient-to-br from-primary to-tertiary-container shadow-sm`}>
      <Icon name="neurology" />
    </span>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-[11px] font-label font-bold uppercase tracking-widest text-primary">{children}</p>;
}

function Working({ text }: { text: string }) {
  return (
    <div role="status" className="flex items-center gap-3 py-2 text-sm font-label text-on-surface-variant">
      <span className="relative flex h-3 w-3">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/50" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-primary" />
      </span>
      {text}
    </div>
  );
}

/** Starts the subscription: Stripe Checkout, or straight on in test mode. */
function useSubscribe() {
  const { refreshMe } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const subscribe = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ url?: string; activated?: boolean }>('/api/me/subscription/checkout', { method: 'POST' });
      if (r.url) window.location.href = r.url;
      else await refreshMe();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return { subscribe, busy, error };
}

/** Small "get the Runn trainer" card shown where a feature would be. */
export function RunnTrainerTeaser({ text }: { text: string }) {
  const me = useMe();
  return (
    <div className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary-fixed/40 to-surface-container-lowest p-4 flex items-start gap-3">
      <TrainerMark size="sm" />
      <div className="flex-1 min-w-0">
        <p className="font-label font-semibold text-on-surface">{t('Runn trainer')}</p>
        <p className="text-sm font-body text-on-surface-variant">{text}</p>
      </div>
      <a href={href.coach} className={`${btn.ghost} whitespace-nowrap`}>
        {me.runnTrainer?.trialAvailable ? t('30 days free') : t('{price} / month', { price: price() })}
      </a>
    </div>
  );
}

// ---------- Settings ----------

/** Leaving the Runn trainer: what stops, what stays, and (without a personal trainer) whether to clear its plan. */
function LeaveRunnTrainer({ onDone }: { onDone: () => void }) {
  const { refreshMe, coach } = useAuth();
  const [open, setOpen] = useState(false);
  const [clearPlan, setClearPlan] = useState(true);
  const [working, setWorking] = useState(false);
  const [err, setErr] = useState<string>();
  const leave = async () => {
    setWorking(true);
    setErr(undefined);
    try {
      const r = await api<{ cancelPaymentUrl: string | null }>('/api/me/runn-trainer/leave', { method: 'POST', json: { clearPlan: !coach && clearPlan } });
      // A paid subscription: go on to cancel the payment too.
      if (r.cancelPaymentUrl) {
        const portal = await api<{ url?: string }>(r.cancelPaymentUrl, { method: 'POST' });
        if (portal.url) window.location.href = portal.url;
      }
      await refreshMe();
      onDone();
    } catch (e) {
      setErr(errorText(e));
      setWorking(false);
    }
  };
  if (!open)
    return (
      <button type="button" className="text-xs font-label text-on-surface-variant underline-offset-2 hover:underline" onClick={() => setOpen(true)}>
        {t('Leave the Runn trainer')}
      </button>
    );
  return (
    <div className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-4 space-y-3">
      <p className="font-label font-semibold text-on-surface">{t('Leave the Runn trainer?')}</p>
      <ul className="space-y-1 text-sm font-body text-on-surface-variant">
        <li>{t('From now on: no insights, no assessments, no daily advice and no Auto mode.')}</li>
        <li>{coach ? t('Your personal trainer’s plan stays.') : t('Your calendar keeps what you have done so far.')}</li>
        <li>{t('Your Garmin or Strava data keeps coming in, if connected.')}</li>
      </ul>
      {!coach && (
        <label className="flex items-start gap-2 text-sm font-body text-on-surface cursor-pointer">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--color-primary)]" checked={clearPlan} onChange={(e) => setClearPlan(e.target.checked)} />
          {t('Also remove the Runn trainer’s plan from tomorrow on (and from the watch)')}
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${btn.danger} !bg-error !text-on-error hover:!opacity-90`} disabled={working} onClick={() => void leave()}>
          {working ? t('Saving…') : t('Leave')}
        </button>
        <button type="button" className={btn.secondary} disabled={working} onClick={() => setOpen(false)}>
          {t('Stay')}
        </button>
      </div>
      <ErrorNote message={err} />
    </div>
  );
}

export function RunnTrainerSettings() {
  const me = useMe();
  const { updateMe, refreshMe, coach } = useAuth();
  const info = me.runnTrainer;
  const { subscribe, busy, error } = useSubscribe();
  const [working, setWorking] = useState(false);
  const [err, setErr] = useState<string>();
  if (!info) return null;

  const rejoin = async () => {
    setWorking(true);
    setErr(undefined);
    try {
      await api('/api/me/runn-trainer/rejoin', { method: 'POST' });
      await refreshMe();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setWorking(false);
    }
  };

  if (info.left) {
    return (
      <div className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 space-y-3">
        <div className="flex items-center gap-3">
          <TrainerMark />
          <div className="flex-1">
            <p className="font-label font-semibold text-on-surface">{t('Runn trainer is off')}</p>
            <p className="text-sm font-body text-on-surface-variant">
              {coach ? t('You train with your personal trainer’s plan and your own data.') : t('No insights or automatic changes. Your calendar and your Garmin or Strava data stay.')}
            </p>
          </div>
        </div>
        <button type="button" className={btn.secondary} disabled={working} onClick={() => void rejoin()}>
          <Icon name="undo" className="text-base" /> {t('Come back to the Runn trainer')}
        </button>
        <ErrorNote message={err} />
      </div>
    );
  }

  const cancel = async () => {
    if (info.provider !== 'stripe' && !window.confirm(t('Cancel the Runn trainer? Insights, daily advice and Auto mode stop; your calendar stays as it is.'))) return;
    setWorking(true);
    setErr(undefined);
    try {
      const r = await api<{ url?: string }>('/api/me/subscription/cancel', { method: 'POST' });
      if (r.url) window.location.href = r.url;
      else await refreshMe();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setWorking(false);
    }
  };

  if (!info.active) {
    return (
      <div className="rounded-2xl border border-primary/30 bg-gradient-to-br from-primary-fixed/30 to-surface-container-lowest p-5 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <TrainerMark />
          <div className="flex-1">
            <p className="font-label font-semibold text-on-surface">{t('Runn trainer')}</p>
            <p className="text-sm font-body text-on-surface-variant">{coach ? t('Works next to your personal trainer: an extra pair of eyes on every run and every morning.') : t('Your AI running coach, every day.')}</p>
          </div>
          <p className="text-right">
            {info.trialAvailable ? (
              <>
                <span className="font-headline text-2xl text-on-surface">{t('30 days free')}</span>
                <span className="block text-xs font-label text-on-surface-variant">{t('then {price} a month', { price: price() })}</span>
              </>
            ) : (
              <>
                <span className="font-headline text-2xl text-on-surface">{price()}</span>
                <span className="block text-xs font-label text-on-surface-variant">{t('per month')}</span>
              </>
            )}
          </p>
        </div>
        <ul className="space-y-2">
          {RUNN_TRAINER_FEATURES().map((f) => (
            <li key={f.icon} className="flex gap-2.5 text-sm font-body text-on-surface">
              <Icon name={f.icon} className="text-primary text-lg" /> {f.text}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btn.primary} disabled={busy || info.billing === 'off'} onClick={() => void subscribe()}>
            <Icon name="auto_awesome" className="text-base" /> {busy ? t('Opening…') : info.trialAvailable ? t('Try 30 days free') : t('Get the Runn trainer')}
          </button>
          <span className="text-xs font-label text-on-surface-variant">
            {info.trialAvailable ? t('No card needed. After 30 days you decide whether to continue.') : info.billing === 'test' ? t('Test mode: no payment is taken on this development server.') : info.billing === 'off' ? t('Payments are not set up on this server yet.') : t('Cancel any time. Secure payment by Stripe.')}
          </span>
        </div>
        <ErrorNote message={error} />
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-primary/30 bg-primary-fixed/20 p-5 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <TrainerMark />
        <div className="flex-1 min-w-0">
          <p className="font-label font-semibold text-on-surface flex items-center gap-2">
            {t('Runn trainer')}
            <span className="rounded-full bg-secondary-container px-2 py-0.5 text-[11px] text-on-secondary-container">{t('Active')}</span>
          </p>
          <p className="text-sm font-body text-on-surface-variant">
            {info.provider === 'demo'
              ? t('Included in the demo account.')
              : info.provider === 'beta'
                ? t('Free while Runn is being tested.')
                : info.provider === 'trial' && info.endsOn
                  ? t('Free until {date}, then {price} a month.', { date: formatDate(info.endsOn.slice(0, 10), { month: 'long', day: 'numeric' }), price: price() })
              : info.endsOn
                ? t('Ends on {date}.', { date: formatDate(info.endsOn.slice(0, 10), { month: 'long', day: 'numeric' }) })
                : info.renewsOn
                  ? t('{price} a month · renews on {date}', { price: price(), date: formatDate(info.renewsOn.slice(0, 10), { month: 'long', day: 'numeric' }) })
                  : t('{price} a month', { price: price() })}
          </p>
        </div>
        {info.provider === 'stripe' && !info.endsOn && (
          <button type="button" className={btn.ghost} disabled={working} onClick={() => void cancel()}>
            {t('Manage or cancel')}
          </button>
        )}
      </div>
      <label className="flex items-start gap-3 rounded-xl bg-surface-container-lowest p-4 cursor-pointer">
        <input
          type="checkbox"
          className="mt-1 h-5 w-5 accent-[var(--color-primary)]"
          checked={info.autoMode}
          onChange={(e) => void updateMe({ autoMode: e.target.checked }).catch((x: unknown) => setErr(errorText(x)))}
        />
        <span>
          <span className="block font-label font-semibold text-on-surface">{t('Auto mode')}</span>
          <span className="block text-sm font-body text-on-surface-variant">
            {t('Every morning the Runn trainer reads your sleep and recovery and, if needed, changes today’s session by itself (easier, shorter, rest or moved to a better day). You get a note and can undo it.')}
            {coach ? ` ${t('{name} sees every change and can undo it too.', { name: coach.name })}` : ''}
          </span>
        </span>
      </label>
      <ErrorNote message={err} />
      <LeaveRunnTrainer onDone={() => undefined} />
    </div>
  );
}

// ---------- Daily recommendation ----------

export function DailyRecommendationCard({ runnerId, self, onChanged, isHero }: { runnerId: string; self: boolean; onChanged?: () => void; isHero?: boolean }) {
  const me = useMe();
  const { data, reload } = useApi<{ active: boolean; autoMode: boolean; recommendation: DailyRecommendation | null; error?: string | null }>(`/api/runners/${runnerId}/daily`);
  const [why, setWhy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!data) return self ? <Card className="p-5"><Working text={t('The Runn trainer is reading last night’s sleep and recovery…')} /></Card> : null;
  if (!data.active) return null;
  const rec = data.recommendation;
  if (!rec) return data.error && self ? <ErrorNote message={data.error} onRetry={reload} /> : null;

  const act = async (action: 'apply' | 'dismiss' | 'undo' | 'refresh') => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/runners/${runnerId}/daily/${action}`, { method: 'POST' });
      reload();
      onChanged?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const changed = rec.status === 'applied' || rec.status === 'auto_applied';
  const w = rec.todayWorkout;

  // Home screen: one short line ("Today: 4 km run"), nothing else. The reasoning and the undo stay one
  // tap away under "Why?"; a suggestion still shows its two choices, since it waits for the runner.
  if (isHero) {
    const km = (m: number) => formatDistance(m, me.units, Number.isInteger(metresToUnit(m, me.units)) ? 0 : 1);
    const todayRun = rec.decision === 'keep' || rec.status === 'dismissed' || rec.status === 'undone' ? rec.planned : w ? { title: w.title, distanceM: w.distanceKm ? w.distanceKm * 1000 : undefined } : null;
    const message =
      rec.decision === 'rest' && rec.status !== 'dismissed' && rec.status !== 'undone'
        ? t('Today: rest')
        : todayRun?.distanceM
          ? t('Today: {distance} run', { distance: km(todayRun.distanceM) })
          : todayRun
            ? t('Today: {title}', { title: stored(todayRun.title) })
            : t('Today: rest');
    return (
      <Card className={`px-4 py-3.5 md:px-6 md:py-5 ${hero}`}>
        <p className="font-headline text-lg md:text-2xl text-on-surface">{message}</p>
        {rec.status === 'suggested' && rec.decision !== 'keep' && self && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" className={`${btn.primary} ${btnCompact}`} disabled={busy} onClick={() => void act('apply')}>
              {t('Change today’s session')}
            </button>
            <button type="button" className={`${btn.secondary} ${btnCompact}`} disabled={busy} onClick={() => void act('dismiss')}>
              {t('Keep my plan')}
            </button>
          </div>
        )}
        <button type="button" className="mt-1.5 inline-flex items-center gap-0.5 text-xs font-label text-on-surface-variant" onClick={() => setWhy((x) => !x)} aria-expanded={why}>
          {why ? t('Less') : t('Why?')} <Icon name={why ? 'expand_less' : 'expand_more'} className="!text-[16px]" />
        </button>
        {why && (
          <div className="mt-1 space-y-2 text-xs md:text-sm font-body text-on-surface-variant leading-relaxed">
            <p>{rec.headline}</p>
            <p>{rec.reason}</p>
            {changed && (
              <button type="button" className={`${btn.secondary} ${btnCompact}`} disabled={busy} onClick={() => void act('undo')}>
                <Icon name="undo" className="!text-[16px]" /> {t('Undo, keep the original')}
              </button>
            )}
          </div>
        )}
        <ErrorNote message={error} />
      </Card>
    );
  }

  return (
    <Card className={isHero ? `p-4 md:p-7 ${hero}` : 'p-4 md:p-6 bg-gradient-to-br from-primary-fixed/30 to-surface-container-lowest border-primary/15'}>
      <div className="flex gap-4 items-start">
        <span className="hidden sm:block">
          <TrainerMark />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Eyebrow>{t('Runn trainer')}</Eyebrow>
            {rec.status === 'auto_applied' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 md:px-2.5 py-0.5 text-[11px] md:text-xs font-label font-semibold text-on-primary">
                <Icon name="bolt" className="!text-[13px] md:!text-sm" filled /> {t('Auto mode changed it')}
              </span>
            )}
          </div>
          <p className="mt-1.5 md:mt-2 font-headline text-base md:text-xl leading-snug text-on-surface">{rec.headline}</p>

          {rec.decision !== 'keep' && rec.planned && (
            <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-label text-on-surface-variant">
              <span className={changed ? 'line-through' : ''}>
                {stored(rec.planned.title)}
                {rec.planned.distanceM ? ` ${formatDistance(rec.planned.distanceM, me.units)}` : ''}
              </span>
              <Icon name="arrow_forward" className="text-sm" />
              <span className="font-semibold text-on-surface">
                {w ? `${w.title}${w.distanceKm ? ` · ${formatDistance(w.distanceKm * 1000, me.units)}` : ''}${w.paceSPerKm ? ` ${formatPace(w.paceSPerKm, me.units)}` : ''}` : t('Rest')}
              </span>
              {rec.moveTo && <span>· {t('{title} moves to {date}', { title: stored(rec.planned.title), date: formatDate(rec.moveTo, { weekday: 'short', month: 'numeric', day: 'numeric' }) })}</span>}
            </p>
          )}

          <div className="mt-3 md:mt-4 flex flex-wrap items-center gap-2 empty:hidden">
            {rec.status === 'suggested' && rec.decision !== 'keep' && self && (
              <>
                <button type="button" className={`${btn.primary} ${btnCompact}`} disabled={busy} onClick={() => void act('apply')}>
                  <Icon name="check" className="text-base" /> {t('Change today’s session')}
                </button>
                <button type="button" className={`${btn.secondary} ${btnCompact}`} disabled={busy} onClick={() => void act('dismiss')}>
                  {t('Keep my plan')}
                </button>
              </>
            )}
            {changed && (
              <button type="button" className={`${btn.secondary} ${btnCompact}`} disabled={busy} onClick={() => void act('undo')}>
                <Icon name="undo" className="text-base" /> {t('Undo, keep the original')}
              </button>
            )}
            {rec.status === 'undone' && <span className="text-xs font-label text-on-surface-variant">{t('The original session is back.')}</span>}
            {self && rec.status === 'suggested' && !data.autoMode && rec.decision !== 'keep' && (
              <a href={href.coach} className="text-xs font-label text-primary font-semibold">
                {t('Let it do this automatically (Auto mode)')}
              </a>
            )}
          </div>

          {/* The reasoning is long: one tap away, at the bottom. */}
          <button type="button" className="mt-2 md:mt-3 inline-flex items-center gap-0.5 text-xs font-label font-semibold text-primary" onClick={() => setWhy((x) => !x)} aria-expanded={why}>
            {why ? t('Less') : t('Why?')} <Icon name={why ? 'expand_less' : 'expand_more'} className="text-base" />
          </button>
          {why && <p className="mt-1 text-xs md:text-sm font-body text-on-surface-variant leading-relaxed">{rec.reason}</p>}
          <ErrorNote message={error} />
        </div>
      </div>
    </Card>
  );
}

// ---------- Activity insights ----------

const VERDICT: Record<ActivityInsight['verdict'], { label: () => string; tone: string; icon: string }> = {
  great: { label: () => t('Great session'), tone: 'bg-secondary-container text-on-secondary-container', icon: 'emoji_events' },
  good: { label: () => t('Good session'), tone: 'bg-secondary-container text-on-secondary-container', icon: 'thumb_up' },
  ok: { label: () => t('OK session'), tone: 'bg-surface-container-high text-on-surface', icon: 'radio_button_checked' },
  tough: { label: () => t('Tough day'), tone: 'bg-[#ffefd1] text-[#6b3d00]', icon: 'trending_down' },
  concern: { label: () => t('Worth a look'), tone: 'bg-error-container text-on-error-container', icon: 'warning' },
};
const TONE: Record<ActivityInsight['insights'][number]['tone'], { icon: string; color: string }> = {
  positive: { icon: 'arrow_upward', color: 'text-secondary' },
  neutral: { icon: 'info', color: 'text-primary' },
  watch: { icon: 'visibility', color: 'text-[#8a4b00]' },
};
const effortLabel = (e: ActivityInsight['effort']) => ({ easy: t('Easy effort'), moderate: t('Moderate effort'), hard: t('Hard effort'), very_hard: t('Very hard effort') })[e];

export function ActivityInsightPanel({ runnerId, activityId }: { runnerId: string; activityId: string }) {
  const me = useMe();
  const self = me.id === runnerId;
  const base = `/api/runners/${runnerId}/activities/${encodeURIComponent(activityId)}/insight`;
  const { data } = useApi<{ active: boolean; insight: ActivityInsight | null }>(base);
  const [insight, setInsight] = useState<ActivityInsight | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState(false);
  const started = useRef(false);

  const generate = async (refresh = false) => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ insight: ActivityInsight }>(base, { method: 'POST', json: { refresh } });
      setInsight(r.insight);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    // First open of a run: the Runn trainer reads it straight away.
    if (data?.active && !data.insight && !started.current) {
      started.current = true;
      void generate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!data) return null;
  if (!data.active) return self ? <RunnTrainerTeaser text={t('Get a coach’s read of every run: pacing, heart-rate drift, zones, cadence and what to do next.')} /> : null;
  const ins = insight ?? data.insight;

  return (
    <section aria-label={t('Runn trainer insights')} className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary-fixed/30 to-surface-container-lowest p-4 md:p-5">
      <div className="flex items-center gap-3">
        <TrainerMark size="sm" />
        <Eyebrow>{t('Runn trainer insights')}</Eyebrow>
        {ins && (
          <button type="button" className={`${btn.ghost} ml-auto`} disabled={busy} onClick={() => void generate(true)} aria-label={t('Analyse again')}>
            <Icon name="refresh" className="text-base" />
          </button>
        )}
      </div>
      {!ins && busy && <Working text={t('Reading every data point of this run…')} />}
      {!ins && error && <ErrorNote message={error} onRetry={() => void generate()} />}
      {ins && (
        <div className="mt-3">
          {/* Collapsed: verdict, effort and one line. The rest opens on tap. */}
          <button type="button" className="w-full text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <span className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-label font-semibold ${VERDICT[ins.verdict].tone}`}>
                <Icon name={VERDICT[ins.verdict].icon} className="text-sm" /> {VERDICT[ins.verdict].label()}
              </span>
              <span className="rounded-full bg-surface-container-high px-2.5 py-0.5 text-xs font-label text-on-surface">{effortLabel(ins.effort)}</span>
              <span className="ml-auto inline-flex items-center gap-0.5 text-xs font-label font-semibold text-primary">
                {open ? t('Less') : t('More')} <Icon name={open ? 'expand_less' : 'expand_more'} className="text-base" />
              </span>
            </span>
            <span className="mt-2 block font-headline text-lg text-on-surface">{ins.headline}</span>
          </button>
          {open && (
            <div className="mt-3 space-y-3">
              <p className="text-sm font-body text-on-surface-variant">{ins.summary}</p>
              <ul className="divide-y divide-outline-variant/30 rounded-xl bg-surface-container-lowest border border-outline-variant/20">
                {ins.insights.map((i) => (
                  <li key={i.title} className="flex items-start gap-2 px-3 py-2.5 text-sm">
                    <Icon name={TONE[i.tone].icon} className={`mt-0.5 text-base ${TONE[i.tone].color}`} />
                    <span className="min-w-0">
                      <span className="font-label font-semibold text-on-surface">{i.title}.</span> <span className="font-body text-on-surface-variant">{i.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <ul className="space-y-1">
                {ins.recommendations.map((r) => (
                  <li key={r} className="flex gap-2 text-sm font-body text-on-surface">
                    <Icon name="arrow_right" className="text-base text-primary" /> {r}
                  </li>
                ))}
                <li className="flex gap-2 text-sm font-body text-on-surface-variant">
                  <Icon name="battery_charging_full" className="text-base" /> {ins.recovery}
                </li>
              </ul>
              <p className="text-[11px] font-label text-on-surface-variant">{t('Analysed {ago}', { ago: timeAgo(ins.createdAt) })}</p>
            </div>
          )}
          <ErrorNote message={error} />
        </div>
      )}
    </section>
  );
}

// ---------- Calendar insights ----------

export function CalendarInsightPanel({ runnerId }: { runnerId: string }) {
  const me = useMe();
  const self = me.id === runnerId;
  const { data, reload } = useApi<{ active: boolean; insight: CalendarInsight | null; error?: string | null }>(`/api/runners/${runnerId}/calendar-insight`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState(false); // collapsed: only the headline until the runner opens it

  if (!data) return <Card className="p-5"><Working text={t('The Runn trainer is reading your calendar…')} /></Card>;
  if (!data.active) return self ? <RunnTrainerTeaser text={t('A coach’s read of your calendar: past months, last week, recent days, sleep and what’s coming up.')} /> : null;
  const ins = data.insight;
  const refresh = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/runners/${runnerId}/calendar-insight`, { method: 'POST' });
      reload();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  if (!ins) return <ErrorNote message={data.error ?? undefined} onRetry={reload} />;
  const sections: [string, string, string][] = [
    ['date_range', t('Past three months'), ins.months],
    ['view_week', t('Last week'), ins.lastWeek],
    ['bedtime', t('Recent days'), ins.recentDays],
    ['event_upcoming', t('Next two weeks'), ins.ahead],
  ];
  return (
    <Card className="p-5 md:p-6 bg-gradient-to-br from-primary-fixed/30 to-surface-container-lowest border-primary/15">
      <div className="flex items-start gap-3">
        <TrainerMark size="sm" />
        <div className="flex-1 min-w-0">
          <Eyebrow>{t('Runn trainer · calendar insights')}</Eyebrow>
          <p className="mt-1 font-headline text-lg md:text-xl text-on-surface">{ins.headline}</p>
        </div>
        <button type="button" className={btn.ghost} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <Icon name={open ? 'expand_less' : 'expand_more'} className="text-base" /> {open ? t('Less') : t('More')}
        </button>
      </div>
      {open && (
        <>
          <div className="mt-4 grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {sections.map(([icon, title, text]) => (
              <div key={title} className="rounded-xl bg-surface-container-lowest p-4 border border-outline-variant/20">
                <p className="flex items-center gap-1.5 text-xs font-label font-semibold uppercase tracking-wide text-on-surface-variant">
                  <Icon name={icon} className="text-sm text-primary" /> {title}
                </p>
                <p className="mt-1.5 text-sm font-body text-on-surface leading-snug">{text}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 grid md:grid-cols-2 gap-3">
            <div>
              <p className="text-xs font-label font-semibold text-on-surface-variant">{t('Focus')}</p>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {ins.focus.map((f) => (
                  <li key={f} className="rounded-full bg-primary-fixed px-3 py-1 text-sm font-label text-on-primary-fixed">
                    {f}
                  </li>
                ))}
              </ul>
            </div>
            {ins.watch.length > 0 && (
              <div>
                <p className="text-xs font-label font-semibold text-on-surface-variant">{t('Days to watch')}</p>
                <ul className="mt-1.5 space-y-1">
                  {ins.watch.map((w) => (
                    <li key={w.date} className="text-sm font-body text-on-surface">
                      <span className="font-label font-semibold">{formatDate(w.date, { weekday: 'short', month: 'short', day: 'numeric' })}:</span> {w.note}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] font-label text-on-surface-variant">
        <span>{t('Written {ago}', { ago: timeAgo(ins.createdAt) })}</span>
        {ins.stale && <span className="text-[#8a4b00]">{t('Your calendar changed since then.')}</span>}
        <button type="button" className="text-primary font-semibold" disabled={busy} onClick={() => void refresh()}>
          {busy ? t('Updating…') : t('Update')}
        </button>
      </div>
      <ErrorNote message={error} />
    </Card>
  );
}
