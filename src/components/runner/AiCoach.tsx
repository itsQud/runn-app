import { useEffect, useState, type FormEvent } from 'react';
import { useMe } from '../../auth/AuthContext';
import { api, ApiError, errorText, type AiCoachState, type AiPlan, type AiPlanRequest, type CoachEngine, type Quality } from '../../lib/api';
import { daysBetween, formatDate, formatDistance, formatPace, KIND_META, startOfWeek, timeAgo, todayIso } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { Card, ErrorNote, Field, Icon, Loading, Modal } from '../ui';
import { btn, inputClass } from '../styles';
import { ENGINE_META, priceRange, usd } from './coachMeta';
import { stored, t, tn } from '../../i18n/i18n';

// Full weekday names in the current language, Monday first (2024-01-01 was a Monday).
const weekdays = () => Array.from({ length: 7 }, (_, i) => formatDate(`2024-01-0${i + 1}`, { weekday: 'long' }));
const DEFAULT_REQUEST: AiPlanRequest = { engine: 'simple', quality: 'mixed', weeks: 4, daysPerWeek: 4, longRunDay: 6, notes: '' };
const qualityOptions = (): { value: Quality; label: string }[] => [
  { value: 'mixed', label: t('Mix it up') },
  { value: 'intervals', label: t('Intervals') },
  { value: 'sprints', label: t('Sprints') },
  { value: 'hills', label: t('Hills') },
  { value: 'tempo', label: t('Tempo') },
];


function CoachAvatar({ engine = 'simple', size = 'md' }: { engine?: CoachEngine; size?: 'md' | 'lg' }) {
  return (
    <span
      className={`${size === 'lg' ? 'w-14 h-14 text-3xl' : 'w-11 h-11 text-2xl'} shrink-0 rounded-2xl text-on-primary flex items-center justify-center shadow-sm ${
        engine === 'ai' ? 'bg-gradient-to-br from-primary to-tertiary-container' : 'bg-gradient-to-br from-primary to-primary-container'
      }`}
      aria-hidden
    >
      <Icon name={ENGINE_META[engine].icon} />
    </span>
  );
}

// ---------- API key (AI coach only) ----------

export function AiKeyForm({ onSaved, price }: { onSaved: () => void; price?: { low: number; high: number } }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api('/api/ai-coach/key', { method: 'PUT', json: { apiKey: key.trim() } });
      setKey('');
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm font-body text-on-surface-variant">
        {t('The AI coach runs on Claude by Anthropic and needs an Anthropic account with billing set up. Create a key at')}{' '}
        <a className="text-primary font-semibold underline" href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">
          console.anthropic.com
        </a>{' '}
        {t('and add some credit under Plans & Billing. Each plan costs about {price}. The key stays on this app’s server and is never shown again.', { price: priceRange(price ?? { low: 0.1, high: 0.3 }) })}
      </p>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          className={`${inputClass} font-mono`}
          aria-label={t('Anthropic API key')}
          type="password"
          autoComplete="off"
          placeholder="sk-ant-…"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <button type="submit" className={btn.primary} disabled={busy || key.trim().length < 20}>
          {busy ? t('Checking…') : t('Save key')}
        </button>
      </div>
      <ErrorNote message={error} />
    </form>
  );
}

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
        <CoachAvatar engine="ai" size="lg" />
        <span className="absolute -inset-2 rounded-3xl border-2 border-primary/30 animate-ping" />
      </div>
      <p className="font-headline text-lg text-on-surface">{t(THINKING_STEPS[step])}</p>
      <p className="text-sm font-body text-on-surface-variant max-w-sm">{t('This usually takes under a minute. You can keep this window open.')}</p>
    </div>
  );
}

function Chips<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-label font-semibold text-on-surface mb-2">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`px-4 py-1.5 rounded-full text-sm font-label border transition-colors ${
              value === o.value ? 'bg-primary text-on-primary border-primary font-semibold' : 'border-outline-variant/60 text-on-surface hover:bg-surface-container-low'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function EngineOption({ engine, selected, disabled, detail, onSelect }: { engine: CoachEngine; selected: boolean; disabled?: boolean; detail: string; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={`text-left rounded-2xl border p-4 flex gap-3 transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
        selected ? 'border-primary ring-2 ring-primary/30 bg-primary-fixed/30' : 'border-outline-variant/50 hover:bg-surface-container-low'
      }`}
    >
      <CoachAvatar engine={engine} />
      <span className="min-w-0">
        <span className="block font-label font-semibold text-on-surface">{ENGINE_META[engine].name}</span>
        <span className="block text-xs font-body text-on-surface-variant mt-0.5">{detail}</span>
      </span>
    </button>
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
  const start = { ...DEFAULT_REQUEST, ...initial };
  if (start.engine === 'ai' && !state.configured) start.engine = 'simple';
  const [req, setReq] = useState<AiPlanRequest>(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; noCredit: boolean }>();
  const set = (patch: Partial<AiPlanRequest>) => setReq((r) => ({ ...r, ...patch }));
  const ai = req.engine === 'ai';

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ draft: AiPlan }>(`/api/runners/${me.id}/ai-coach/plans`, { method: 'POST', json: req });
      onDraft(r.draft);
    } catch (err) {
      setError({ text: errorText(err), noCredit: err instanceof ApiError && err.status === 402 });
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
            <button type="button" className={btn.primary} onClick={() => void submit()}>
              <Icon name="auto_awesome" className="text-base" /> {t('Write my plan')}
            </button>
          </>
        )
      }
    >
      {busy && ai ? (
        <Thinking />
      ) : (
        <>
          <div role="radiogroup" aria-label={t('Who writes the plan')} className="grid sm:grid-cols-2 gap-3">
            <EngineOption
              engine="simple"
              selected={!ai}
              onSelect={() => set({ engine: 'simple' })}
              detail={t('Free. Runs inside Runn, no account or key needed. Rule-based, ready instantly.')}
            />
            <EngineOption
              engine="ai"
              selected={ai}
              disabled={!state.configured}
              onSelect={() => set({ engine: 'ai' })}
              detail={
                state.configured
                  ? t('Reads your notes too. About {price} per plan, billed to your Anthropic account.', { price: priceRange(state.aiPrice) })
                  : t('Needs an Anthropic API key with billing. Add one in Settings → Coach.')
              }
            />
          </div>
          {!state.configured && (
            <p className="-mt-1 text-xs font-label">
              <a className="text-primary font-semibold" href={href.profile}>
                {t('Set up the AI coach')}
              </a>
            </p>
          )}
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
          <Chips label={t('Training days per week')} value={req.daysPerWeek} onChange={(daysPerWeek) => set({ daysPerWeek })} options={[3, 4, 5, 6].map((d) => ({ value: d, label: String(d) }))} />
          <Chips label={t('Favourite speed work')} value={req.quality} onChange={(quality) => set({ quality })} options={qualityOptions()} />
          <Field label={t('Long run on')}>
            <select className={inputClass} value={req.longRunDay ?? ''} onChange={(e) => set({ longRunDay: e.target.value === '' ? null : Number(e.target.value) })}>
              <option value="">{ai ? t('Coach decides') : t('Sunday (default)')}</option>
              {weekdays().map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
          {ai && (
            <Field label={t('Anything your coach should know?')} hint={t('(optional)')}>
              <textarea
                className={`${inputClass} min-h-20`}
                maxLength={500}
                value={req.notes}
                placeholder={t('e.g. Left calf is a bit tight. I can only run before work on weekdays.')}
                onChange={(e) => set({ notes: e.target.value })}
              />
            </Field>
          )}
          <p className="text-xs font-body text-on-surface-variant flex gap-2">
            <Icon name="info" className="text-sm" />
            {t('Nothing changes in your calendar until you approve the plan. Days marked “can’t train” always stay free.')}
          </p>
        </>
      )}
      {error && (
        <div className="space-y-2">
          <ErrorNote message={error.text} />
          {error.noCredit && (
            <div className="flex flex-wrap gap-2">
              <a className={btn.secondary} href="https://console.anthropic.com/settings/billing" target="_blank" rel="noreferrer">
                <Icon name="open_in_new" className="text-base" /> {t('Open Anthropic billing')}
              </a>
              <button
                type="button"
                className={btn.ghost}
                onClick={() => {
                  set({ engine: 'simple' });
                  setError(undefined);
                }}
              >
                {t('Use the free Simple Runn program')}
              </button>
            </div>
          )}
        </div>
      )}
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
  const meta = ENGINE_META[plan.engine];

  return (
    <Modal
      size="lg"
      title={draft ? t('Your new plan') : t('Current plan')}
      subtitle={`${formatDate(plan.from, { month: 'long', day: 'numeric' })} – ${formatDate(plan.to, { month: 'long', day: 'numeric' })} · ${t('by {name}', { name: meta.name })}`}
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
        <CoachAvatar engine={plan.engine} />
        <div className="space-y-2 min-w-0">
          <p className="font-body text-on-surface leading-relaxed">{plan.message}</p>
          <p className="text-sm font-body text-on-surface-variant leading-relaxed">
            <span className="font-label font-semibold text-on-surface">{t('Your recent running:')} </span>
            {plan.assessment}
          </p>
        </div>
      </div>
      {plan.adjustments.length > 0 && (
        <ul className="rounded-xl bg-[#fff3df] p-4 space-y-1 text-xs font-body text-[#5c3a00]">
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
        {plan.engine === 'ai'
          ? plan.costUsd != null
            ? t('Written by AI from your data; this plan cost about {cost} on your Anthropic account.', { cost: usd(plan.costUsd) })
            : t('Written by AI from your data.')
          : t('Built by the Simple Runn program from your data: free, and it never leaves this app.')}{' '}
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
  const state = useApi<AiCoachState>(me.aiCoach ? `/api/runners/${me.id}/ai-coach` : null);
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<string>();

  if (!me.aiCoach) return null;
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
  const engine = s.draft?.engine ?? s.current?.engine ?? 'simple';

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
          {ENGINE_META[s.current.engine].name} · {t('written {ago}', { ago: timeAgo(s.current.appliedAt ?? s.current.createdAt) })} · {t('runs until {date}', { date: formatDate(s.current.to, { month: 'short', day: 'numeric' }) })}
        </p>
        <p className={`mt-1 font-body text-on-surface leading-relaxed ${compact ? 'line-clamp-3' : ''}`}>{s.current.message}</p>
        {daysLeft != null && daysLeft <= 7 && (
          <p className="mt-2 text-sm font-label text-[#7a4b00] flex items-center gap-1.5">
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
            ? t('Your coach looks at your last six weeks, your fitness and your goal race, then writes the next weeks. The Simple Runn program is free and built in; the AI coach is optional. You approve the plan before anything changes.')
            : t('Your coach looks at your last six weeks, your fitness and how you’ve been training, then writes the next weeks. The Simple Runn program is free and built in; the AI coach is optional. You approve the plan before anything changes.')}
        </p>
        <div className="mt-4">
          <button type="button" className={btn.primary} onClick={() => setOpen({ kind: 'request' })}>
            <Icon name="auto_awesome" className="text-base" /> {t('Get my plan')}
          </button>
        </div>
      </>
    );
  }

  return (
    <Card className="p-6 bg-gradient-to-br from-primary-fixed/40 to-surface-container-lowest border-primary/15">
      <div className="flex gap-4 items-start">
        <span className="hidden sm:block">
          <CoachAvatar engine={engine} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-label font-bold uppercase tracking-widest text-primary mb-1">{t('Runn coach')}</p>
          {body}
          {notice && (
            <p role="status" className="mt-3 text-sm font-label text-secondary flex items-center gap-1.5">
              <Icon name="check_circle" className="text-base" filled /> {notice}
            </p>
          )}
        </div>
      </div>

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
    </Card>
  );
}
