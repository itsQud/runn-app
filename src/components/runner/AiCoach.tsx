import { useEffect, useState } from 'react';
import { PlanBuildScreen } from '../../pages/runner/PlanBuild';
import { useIntegrationsOptional } from '../../integrations/IntegrationsContext';
import { useMe } from '../../auth/AuthContext';
import { api, errorText, type AiCoachState, type AiPlan, type AiPlanRequest, type Quality } from '../../lib/api';
import { daysBetween, formatDate, formatDistance, formatPace, KIND_META, startOfWeek, timeAgo, todayIso } from '../../lib/format';
import { chooseScheduleCount, PLAN_COUNTS, toggleChoice } from '../../lib/schedulePreferences';
import { useApi } from '../../lib/useApi';
import { defaultsToAdaptiveCoach } from '../../lib/adaptiveCoachEntry';
import { href } from '../../router';
import { Card, ErrorNote, Field, Icon, Loading, Modal } from '../ui';
import { btn, inputClass } from '../styles';
import { TrainerMark } from './RunnTrainer';
import { stored, t, tn } from '../../i18n/i18n';

// Full weekday names in the current language, Monday first (2024-01-01 was a Monday).
const weekdays = () => Array.from({ length: 7 }, (_, i) => formatDate(`2024-01-0${i + 1}`, { weekday: 'long' }));
const DEFAULT_REQUEST: AiPlanRequest = { engine: 'ai', quality: 'mixed', weeks: 4, daysPerWeek: 4, longRunDay: 6, notes: '' };
const qualityOptions = (): { value: Quality; label: string }[] => [
  { value: 'mixed', label: t('Mix it up') },
  { value: 'intervals', label: t('Intervals') },
  { value: 'sprints', label: t('Sprints') },
  { value: 'hills', label: t('Hills') },
  { value: 'tempo', label: t('Tempo') },
];


// ---------- Ask for a plan ----------

const THINKING_STEPS = [
  'Reading your last six weeks of runs…',
  'Checking how closely you followed the plan…',
  'Working out your training paces…',
  'Fitting sessions around the days you marked…',
  'Writing the plan…',
];

function Thinking() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => Math.min(s + 1, THINKING_STEPS.length - 1)), 7000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="py-8 flex flex-col items-center text-center gap-4" role="status" aria-live="polite">
      <div className="relative">
        <TrainerMark size="lg" />
        <span className="absolute -inset-2 rounded-3xl border-2 border-primary/30 animate-ping" />
      </div>
      <p className="font-headline text-lg text-on-surface">{t(THINKING_STEPS[step])}</p>
      <p className="text-sm font-body text-on-surface-variant max-w-sm">{t('This usually takes under a minute. You can keep this window open.')}</p>
    </div>
  );
}

function Chips<T extends string | number>({ label, value, values, note, options, onChange }: {
  label: string; value?: T; values?: readonly T[]; note?: string; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-label font-semibold text-on-surface mb-2">{label}</legend>
      {note && <p className="mb-2 text-sm text-on-surface-variant">{note}</p>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const selected=values ? values.includes(o.value) : value===o.value;
          return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(o.value)}
            className={`px-4 py-1.5 rounded-full text-sm font-label border transition-colors ${
              selected ? 'bg-primary text-on-primary border-primary font-semibold' : 'border-outline-variant/60 text-on-surface hover:bg-surface-container-low'
            }`}
          >
            {o.label}
          </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function AiPlanRequestModal({
  initial,
  state,
  onClose,
  onDraft,
}: {
  initial?: AiPlanRequest;
  state: AiCoachState;
  onClose: () => void;
  onDraft: (draft: AiPlan) => void;
}) {
  const me = useMe();
  const [req, setReq] = useState<AiPlanRequest>({ ...DEFAULT_REQUEST, ...initial, engine: 'ai' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const set = (patch: Partial<AiPlanRequest>) => setReq((r) => ({ ...r, ...patch }));
  const counts=req.daysPerWeekOptions??[req.daysPerWeek];
  const longDays=req.longRunDays??(req.longRunDay===null?[]:[req.longRunDay]);

  const submit = async () => {
    if(counts.length===0)return;
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ draft: AiPlan }>(`/api/runners/${me.id}/ai-coach/plans`, { method: 'POST', json: req });
      onDraft(r.draft);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t('Get a new plan')}
      subtitle={t('Built from your recent runs, fitness, plan adherence and the days you marked.')}
      onClose={busy ? () => undefined : onClose}
      footer={
        !busy && (
          <>
            <button type="button" className={btn.secondary} onClick={onClose}>
              {t('Cancel')}
            </button>
            <button type="button" className={btn.primary} disabled={counts.length===0} onClick={() => void submit()}>
              <Icon name="auto_awesome" className="text-base" /> {t('Write my plan')}
            </button>
          </>
        )
      }
    >
      {busy ? (
        <Thinking />
      ) : (
        <>
          {!state.hasGoal && (
            <div className="rounded-xl bg-surface-container-low p-4 text-sm font-body text-on-surface-variant flex gap-3">
              <Icon name="flag" className="text-primary" />
              <span>
                {t('No goal race set, so the plan builds general fitness.')}{' '}
                <a className="text-primary font-semibold" href={href.progress}>
                  {t('Set a goal to train toward a race.')}
                </a>
              </span>
            </div>
          )}
          <Chips label={t('How far ahead')} value={req.weeks} onChange={(weeks) => set({ weeks })} options={[2, 4, 8, 12].map((w) => ({ value: w, label: tn(w, '{n} week', '{n} weeks') }))} />
          <Chips label={t('Training days per week')} note={t('Select all options that work for you.')} values={counts}
            onChange={(d: number) => {
              const next=toggleChoice(counts,d);
              set({ daysPerWeekOptions:next, daysPerWeek:chooseScheduleCount(next,initial?.daysPerWeek??DEFAULT_REQUEST.daysPerWeek,7) });
            }} options={PLAN_COUNTS.map(value => ({ value, label: String(value) }))} />
          <Chips label={t('Favourite speed work')} value={req.quality} onChange={(quality) => set({ quality })} options={qualityOptions()} />
          <Chips label={t('Which days work for a long run?')} values={longDays.length?longDays:[-1]}
            onChange={(d: number) => {
              const next=d===-1?[]:toggleChoice(longDays,d);
              set({ longRunDays:next, longRunDay:next.length===1?next[0]:null });
            }} options={[{ value:-1,label:t('Coach decides') },...weekdays().map((label,value)=>({label,value}))]} />
          <Field label={t('Anything your coach should know?')} hint={t('(optional)')}>
            <textarea
              className={`${inputClass} min-h-20`}
              maxLength={500}
              value={req.notes}
              placeholder={t('e.g. Left calf is a bit tight. I can only run before work on weekdays.')}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </Field>
          <p className="text-xs font-body text-on-surface-variant flex gap-2">
            <Icon name="info" className="text-sm" />
            {t('Nothing changes in your calendar until you approve the plan. Days marked “can’t train” always stay free.')}
          </p>
        </>
      )}
      <ErrorNote message={error} />
    </Modal>
  );
}

// ---------- Review a plan ----------

function PlanWeeks({ plan }: { plan: AiPlan }) {
  const me = useMe();
  const byWeek = new Map<string, AiPlan['workouts']>();
  for (const w of plan.workouts) {
    const key = startOfWeek(w.date);
    byWeek.set(key, [...(byWeek.get(key) ?? []), w]);
  }
  const weekKeys = [...new Set([...plan.weeks.map((w) => w.weekStart), ...byWeek.keys()])].sort();
  return (
    <ol className="space-y-4">
      {weekKeys.map((key, i) => {
        const meta = plan.weeks.find((w) => w.weekStart === key);
        const items = byWeek.get(key) ?? [];
        const total = items.reduce((s, w) => s + (w.distanceM ?? 0), 0);
        return (
          <li key={key} className="rounded-xl border border-outline-variant/30 overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2.5 bg-surface-container-low">
              <p className="font-label text-sm text-on-surface">
                <span className="font-semibold">{t('Week {n}', { n: i + 1 })}</span>
                {meta?.focus && <span className="text-on-surface-variant"> · {meta.focus}</span>}
              </p>
              <p className="text-xs font-label text-on-surface-variant">
                {formatDate(key, { month: 'short', day: 'numeric' })} · {tn(items.length, '{n} run', '{n} runs')} · {formatDistance(total, me.units, 0)}
              </p>
            </div>
            <ul className="divide-y divide-outline-variant/20">
              {items.map((w) => (
                <li key={w.date} className="px-4 py-3 flex gap-3">
                  <span className="w-12 shrink-0 text-xs font-label text-on-surface-variant pt-0.5">{formatDate(w.date, { weekday: 'short', day: 'numeric' })}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-label font-semibold ${KIND_META[w.kind].chip}`}>{KIND_META[w.kind].label}</span>
                      <span className="font-label font-semibold text-sm text-on-surface">{stored(w.title)}</span>
                      <span className="text-xs font-label text-on-surface-variant">
                        {w.distanceM != null && formatDistance(w.distanceM, me.units)}
                        {w.paceSPerKm != null && ` · ${formatPace(w.paceSPerKm, me.units)}`}
                      </span>
                    </div>
                    {w.notes && <p className="mt-1 text-xs font-body text-on-surface-variant leading-relaxed">{stored(w.notes)}</p>}
                  </div>
                </li>
              ))}
              {!items.length && <li className="px-4 py-3 text-xs font-body text-on-surface-variant">{t('Rest week')}</li>}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

export function AiPlanPreviewModal({ plan, onClose, onChanged, onRetry }: { plan: AiPlan; onClose: () => void; onChanged: (msg: string) => void; onRetry: () => void }) {
  const me = useMe();
  const [busy, setBusy] = useState<'apply' | 'discard' | null>(null);
  const [error, setError] = useState<string>();
  const act = async (kind: 'apply' | 'discard') => {
    setBusy(kind);
    setError(undefined);
    try {
      if (kind === 'apply') {
        const r = await api<{ applied: number }>(`/api/runners/${me.id}/ai-coach/plans/${plan.id}/apply`, { method: 'POST' });
        onChanged(tn(r.applied, 'Your new plan is in your calendar: {n} session.', 'Your new plan is in your calendar: {n} sessions.'));
      } else {
        await api(`/api/runners/${me.id}/ai-coach/plans/${plan.id}`, { method: 'DELETE' });
        onChanged(t('Plan discarded. Your calendar is unchanged.'));
      }
    } catch (err) {
      setError(errorText(err));
      setBusy(null);
    }
  };
  const draft = plan.status === 'draft';

  return (
    <Modal
      size="lg"
      title={draft ? t('Your new plan') : t('Current plan')}
      subtitle={`${formatDate(plan.from, { month: 'long', day: 'numeric' })} – ${formatDate(plan.to, { month: 'long', day: 'numeric' })} · ${t('by {name}', { name: t('Runn trainer') })}`}
      onClose={onClose}
      footer={
        draft ? (
          <>
            <button type="button" className={btn.danger} disabled={busy !== null} onClick={() => void act('discard')}>
              {t('Discard')}
            </button>
            <button type="button" className={btn.secondary} disabled={busy !== null} onClick={onRetry}>
              <Icon name="tune" className="text-base" /> {t('Change & retry')}
            </button>
            <button type="button" className={btn.primary} disabled={busy !== null} onClick={() => void act('apply')}>
              <Icon name="event_available" className="text-base" />
              {busy === 'apply' ? t('Adding…') : t('Add to my calendar')}
            </button>
          </>
        ) : (
          <button type="button" className={btn.secondary} onClick={onClose}>
            {t('Close')}
          </button>
        )
      }
    >
      <div className="flex gap-4 items-start">
        <TrainerMark />
        <div className="space-y-2 min-w-0">
          <p className="font-body text-on-surface leading-relaxed">{plan.message}</p>
          <p className="text-sm font-body text-on-surface-variant leading-relaxed">
            <span className="font-label font-semibold text-on-surface">{t('Your recent running:')} </span>
            {plan.assessment}
          </p>
        </div>
      </div>
      {plan.adjustments.length > 0 && (
        <ul className="rounded-xl bg-warning-container p-4 space-y-1 text-xs font-body text-on-warning-container">
          {plan.adjustments.map((a) => (
            <li key={a} className="flex gap-2">
              <Icon name="rule" className="text-sm" /> {a}
            </li>
          ))}
        </ul>
      )}
      {draft && plan.replacesCount > 0 && (
        <p className="text-sm font-label text-on-surface-variant flex gap-2 items-center">
          <Icon name="swap_horiz" className="text-base text-primary" />
          {tn(plan.replacesCount, 'Replaces {n} session already planned for these dates.', 'Replaces {n} sessions already planned for these dates.')}
        </p>
      )}
      <PlanWeeks plan={plan} />
      <p className="text-xs font-body text-on-surface-variant">
        {plan.engine === 'simple' ? t('Built by the Simple Runn program from your data.') : t('Written by the Runn trainer from your data.')}{' '}
        {t('It can’t feel how your body is doing, so listen to it and mark low days when you need them. You can edit any day after adding the plan.')}
      </p>
      <ErrorNote message={error} />
    </Modal>
  );
}

// ---------- Entry point on Today / Calendar ----------

type Open = { kind: 'request'; initial?: AiPlanRequest } | { kind: 'preview'; plan: AiPlan } | null;

export function AiCoachCard({ onPlanChanged, compact }: { onPlanChanged?: () => void; compact?: boolean }) {
  const me = useMe();
  const legacy=me.aiCoach&&!defaultsToAdaptiveCoach(me);
  const state = useApi<AiCoachState>(legacy ? `/api/runners/${me.id}/ai-coach` : null);
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<string>();
  const [building, setBuilding] = useState(false);
  const { garmin } = useIntegrationsOptional();

  if (!legacy) return null;
  const s = state.data;
  if (!s)
    return state.error ? (
      <ErrorNote message={state.error} onRetry={state.reload} />
    ) : (
      <Card className="p-6">
        <Loading />
      </Card>
    );

  const lastRequest = s.draft?.request ?? s.current?.request;
  const daysLeft = s.current ? daysBetween(todayIso(), s.current.to) : null;

  let body;
  if (s.draft) {
    body = (
      <>
        <p className="font-headline text-on-surface">{t('A new plan is ready for you to review')}</p>
        <p className="mt-1 text-sm font-body text-on-surface-variant line-clamp-2">{s.draft.message}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={btn.primary} onClick={() => setOpen({ kind: 'preview', plan: s.draft! })}>
            {t('Review plan')}
          </button>
        </div>
      </>
    );
  } else if (s.current) {
    body = (
      <>
        <p className="text-xs font-label text-on-surface-variant">
          {t('Runn trainer')} · {t('written {ago}', { ago: timeAgo(s.current.appliedAt ?? s.current.createdAt) })} · {t('runs until {date}', { date: formatDate(s.current.to, { month: 'short', day: 'numeric' }) })}
        </p>
        <p className={`mt-1 font-body text-on-surface leading-relaxed ${compact ? 'line-clamp-3' : ''}`}>{s.current.message}</p>
        {daysLeft != null && daysLeft <= 7 && (
          <p className="mt-2 text-sm font-label text-warning flex items-center gap-1.5">
            <Icon name="schedule" className="text-base" /> {daysLeft <= 0 ? t('Your plan has ended.') : tn(daysLeft, 'Your plan ends in {n} day.', 'Your plan ends in {n} days.')} {t('Ask for the next block.')}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={btn.primary} onClick={() => setOpen({ kind: 'request', initial: lastRequest })}>
            <Icon name="autorenew" className="text-base" /> {t('Re-plan from my latest runs')}
          </button>
          <button type="button" className={btn.ghost} onClick={() => setOpen({ kind: 'preview', plan: s.current! })}>
            {t('See the plan')}
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <p className="font-headline text-on-surface">{t('Get a plan built around your recent running')}</p>
        <p className="mt-1 text-sm font-body text-on-surface-variant">
          {s.hasGoal
            ? t('The Runn trainer looks at your past performance, sleep and recovery, fitness and goal race, then writes the next weeks. You approve the plan before anything changes.')
            : t('The Runn trainer looks at your past performance, sleep and recovery and fitness, then writes the next weeks. You approve the plan before anything changes.')}
        </p>
        <div className="mt-4">
          <button type="button" className={btn.primary} onClick={() => setOpen({ kind: 'request' })}>
            <Icon name="auto_awesome" className="text-base" /> {t('Get my plan')}
          </button>
        </div>
      </>
    );
  }

  // A new plan from the wizard answers (as at the end of the wizard); no answers yet → the wizard.
  const buildFromAnswers = () => {
    if (me.profile?.completed) setBuilding(true);
    else window.location.hash = href.welcome;
  };

  // Calendar (compact): a short prompt only when there's no plan, a new one to review, or it ends soon.
  const compactLine: { text: string; button: string; onClick: () => void } | null = s.draft
    ? { text: t('A new plan is ready.'), button: t('Review'), onClick: () => setOpen({ kind: 'preview', plan: s.draft! }) }
    : !s.current
      ? { text: t('A plan built from your recent runs.'), button: t('Get a plan'), onClick: buildFromAnswers }
      : daysLeft != null && daysLeft <= 7
        ? { text: daysLeft <= 0 ? t('Your plan has ended.') : tn(daysLeft, 'Your plan ends in {n} day.', 'Your plan ends in {n} days.'), button: t('New plan'), onClick: buildFromAnswers }
        : null;

  return (
    <>
      {compact ? (
        // Calendar: one short line, only when there is something to do.
        compactLine && (
          <Card className="p-3 pl-4 flex items-center gap-3 bg-primary-fixed/30 border-primary/15">
            <TrainerMark size="sm" />
            <p className="flex-1 min-w-0 text-sm font-label text-on-surface">
              <span className="font-semibold">{t('Runn trainer')}.</span> {compactLine.text}
            </p>
            <button type="button" className={`${btn.primary} shrink-0`} onClick={compactLine.onClick}>
              {compactLine.button}
            </button>
          </Card>
        )
      ) : (
        <Card className="p-6 bg-gradient-to-br from-primary-fixed/40 to-surface-container-lowest border-primary/15">
      <div className="flex gap-4 items-start">
        <span className="hidden sm:block">
          <TrainerMark />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-label font-bold uppercase tracking-widest text-primary mb-1">{t('Runn trainer · plan')}</p>
          {body}
          {notice && (
            <p role="status" className="mt-3 text-sm font-label text-secondary flex items-center gap-1.5">
              <Icon name="check_circle" className="text-base" filled /> {notice}
            </p>
          )}
        </div>
      </div>
        </Card>
      )}
      {building && (
        <PlanBuildScreen
          garminOn={Boolean(garmin?.connected)}
          onClose={() => {
            setBuilding(false);
            state.reload();
            onPlanChanged?.();
          }}
        />
      )}
      {open?.kind === 'request' && (
        <AiPlanRequestModal
          initial={open.initial}
          state={s}
          onClose={() => setOpen(null)}
          onDraft={(plan) => {
            state.reload();
            setNotice(undefined);
            setOpen({ kind: 'preview', plan });
          }}
        />
      )}
      {open?.kind === 'preview' && (
        <AiPlanPreviewModal
          plan={open.plan}
          onClose={() => setOpen(null)}
          onRetry={() => setOpen({ kind: 'request', initial: open.plan.request })}
          onChanged={(msg) => {
            setOpen(null);
            setNotice(msg);
            state.reload();
            onPlanChanged?.();
          }}
        />
      )}
    </>
  );
}
