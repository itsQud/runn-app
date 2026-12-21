// Adding and changing a training plan: the plan header on the calendar, the plan marketplace,
// "try it on" (the runner's own next weeks in the new plan, next to what they have now), switching,
// and the requests a runner with a personal trainer sends them (approve, approve with edits, decline,
// or "switch anyway" after 7 days without an answer). Settings → Trainer opens the same marketplace.
import { useMemo, useState } from 'react';
import { api, errorText, type AiPlan, type WorkoutKind } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { formatDate, KIND_META, timeAgo } from '../../lib/format';
import { levelLabel, type Catalog, type CatalogPlan } from '../../lib/plans';
import { href } from '../../router';
import { num, t } from '../../i18n/i18n';
import { firstSentence, planFacts } from '../../lib/planDiff';
import { Card, ErrorNote, Field, Icon, Loading, Modal } from '../ui';
import { btn, inputClass } from '../styles';
import { PlanWeeks } from '../../pages/runner/PlanWeeks';
import { TrainerMark } from './RunnTrainer';
import { useAuth, useMe } from '../../auth/AuthContext';
import { ADAPTIVE_PLAN_ID } from '../../lib/adaptiveCoachEntry';

// ---------- Types (mirror server/planSwitch.ts) ----------

export type RequestStatus = 'pending' | 'approved' | 'edited' | 'declined' | 'cancelled' | 'enforced';

export interface PlanRequest {
  id: string;
  runnerId: string;
  runnerName: string;
  coachId: string;
  coachName: string;
  planId: string | null;
  planName: string;
  draftId: string;
  startDate: string;
  note: string | null;
  status: RequestStatus;
  declineReason: string | null;
  createdAt: string;
  resolvedAt: string | null;
  enforceFrom: string | null;
  canEnforce: boolean;
}

export interface PlanStatus {
  plan: { id: string | null; name: string; authorName: string | null; version: number | null };
  block: { from: string; to: string; week: number; weeks: number; appliedVia: 'runner' | 'trainer' | 'request' | 'enforced'; appliedByName: string } | null;
  pending: PlanRequest | null;
  lastAnswer: PlanRequest | null;
  updateAvailable: boolean;
  retired: boolean;
  hasTrainer: boolean;
  trainerName: string | null;
  writing: boolean;
}

type PlanShape = Pick<AiPlan, 'weeks' | 'workouts' | 'from' | 'to'>;
export interface SwitchPreview extends PlanShape {
  id: string;
  status: 'draft' | 'applied' | 'discarded';
  planId: string | null;
  message: string;
  assessment: string;
  adjustments: string[];
  replacesCount: number;
  current: PlanShape;
}

/** Who is looking: the runner on their own, a runner who asks their trainer, or the trainer. */
type Mode = 'self' | 'ask' | 'trainer';

const shortDate = (d: string) => formatDate(d, { month: 'short', day: 'numeric' });

// ---------- Marketplace ----------

function PlanRow({ plan, current, onPick }: { plan: CatalogPlan; current: boolean; onPick: () => void }) {
  const s = plan.style;
  const top = plan.rating.byLevel.slice().sort((a, b) => b.average - a.average)[0];
  return (
    <li className={`rounded-2xl border p-4 space-y-2 ${current ? 'border-primary bg-primary-fixed/30' : 'border-outline-variant/40'}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-label font-semibold text-on-surface">{s.name}</p>
          <p className="text-sm font-body text-on-surface-variant">{s.pitch}</p>
        </div>
        {current ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-label font-semibold text-on-primary">
            <Icon name="check" className="text-sm" /> {t('Current')}
          </span>
        ) : (
          <button type="button" className={btn.secondary} onClick={onPick}>
            <Icon name="visibility" className="text-base" /> {t('Try it on')}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-label text-on-surface-variant">
        <span className={`rounded-full px-2 py-0.5 font-semibold ${plan.fitsGoal ? 'bg-secondary-container text-on-secondary-container' : 'bg-error-container text-on-error-container'}`}>
          {plan.fitsGoal ? t('Fits your goal') : t('Won’t reach your goal')}
        </span>
        {plan.rating.count > 0 && (
          <span className="inline-flex items-center gap-1">
            <Icon name="star" className="text-sm text-tertiary" filled /> {plan.rating.average?.toFixed(1)} ({plan.rating.count})
          </span>
        )}
        {top && <span>{t('{avg} from runners at the {level} level', { avg: top.average.toFixed(1), level: levelLabel(top.level) })}</span>}
        {s.tags.filter(Boolean).map((tag) => (
          <span key={tag} className="rounded-full bg-surface-container px-2 py-0.5 text-on-surface">
            {tag}
          </span>
        ))}
        {plan.authorName && <span>{t('by {name}', { name: plan.authorName })}</span>}
      </div>
    </li>
  );
}

/** Every approved plan, plans that fit the goal first, then by rating. */
export function Marketplace({ runnerId, mode, onClose, onChanged }: { runnerId: string; mode: Mode; onClose: () => void; onChanged: () => void }) {
  const { data, error } = useApi<Catalog>(mode === 'trainer' ? `/api/plans?runner=${encodeURIComponent(runnerId)}` : '/api/plans');
  const [fitsOnly, setFitsOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [trying, setTrying] = useState<{ id: string | null; name: string; fits: boolean } | null>(null);
  const me = useMe();
  // Only trainers (and admins) write plans; runners pick from the catalog.
  const canAuthor = me.role === 'trainer' || Boolean(me.isAdmin);

  const plans = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.plans ?? [])
      .filter((p) => !fitsOnly || p.fitsGoal)
      .filter((p) => !q || [p.style.name, p.style.pitch, p.authorName ?? '', ...p.style.tags].join(' ').toLowerCase().includes(q))
      .sort((a, b) => Number(b.fitsGoal) - Number(a.fitsGoal) || (b.rating.average ?? 0) - (a.rating.average ?? 0));
  }, [data, fitsOnly, query]);

  if (trying)
    return (
      <TryOnModal
        runnerId={runnerId}
        mode={mode}
        planId={trying.id}
        planName={trying.name}
        fitsGoal={trying.fits}
        drawer
        onBack={() => setTrying(null)}
        onClose={onClose}
        onDone={() => {
          onChanged();
          onClose();
        }}
      />
    );

  return (
    <Modal size="lg" variant="drawer" title={t('Explore plans')} subtitle={mode === 'trainer' ? t('Pick a plan, see the runner’s next weeks in it, then apply it.') : t('Pick a plan and see your own next weeks in it before you switch.')} onClose={onClose}>
      {!data ? (
        error ? <ErrorNote message={error} /> : <Loading />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <input className={`${inputClass} max-w-xs`} placeholder={t('Search plans')} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('Search plans')} />
            {data.hasGoal && (
              <label className="inline-flex items-center gap-2 text-sm font-label text-on-surface">
                <input type="checkbox" checked={fitsOnly} onChange={(e) => setFitsOnly(e.target.checked)} /> {t('Only plans that fit the goal')}
              </label>
            )}
          </div>
          <ul className="space-y-2">
            <li className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${data.currentPlanId == null ? 'border-primary bg-primary-fixed/30' : 'border-outline-variant/40'}`}>
              <div className="min-w-0 flex-1">
                <p className="font-label font-semibold text-on-surface">{t('Balanced (default)')}</p>
                <p className="text-sm font-body text-on-surface-variant">{t('Runn’s own plan: 3–4 runs a week, mostly easy, with one quality session and a long run.')}</p>
              </div>
              {data.currentPlanId == null ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-label font-semibold text-on-primary">
                  <Icon name="check" className="text-sm" /> {t('Current')}
                </span>
              ) : (
                <button type="button" className={btn.secondary} onClick={() => setTrying({ id: null, name: t('Balanced (default)'), fits: true })}>
                  <Icon name="visibility" className="text-base" /> {t('Try it on')}
                </button>
              )}
            </li>
            {plans.map((p) => (
              <PlanRow key={p.id} plan={p} current={p.id === data.currentPlanId} onPick={() => setTrying({ id: p.id, name: p.style.name, fits: p.fitsGoal })} />
            ))}
          </ul>
          {plans.length === 0 && data.plans.length > 0 && <p className="text-sm font-body text-on-surface-variant">{t('No plan matches.')}</p>}
          {canAuthor && (
            <a href={href.plans} className={btn.ghost}>
              <Icon name="edit_note" className="text-base" /> {t('Create a plan')}
            </a>
          )}
        </div>
      )}
    </Modal>
  );
}

// ---------- Try it on ----------

function Writing() {
  return (
    <div className="py-8 flex flex-col items-center text-center gap-4" role="status" aria-live="polite">
      <div className="relative">
        <TrainerMark size="lg" />
        <span className="absolute -inset-2 rounded-3xl border-2 border-primary/30 animate-ping" />
      </div>
      <p className="font-headline text-lg text-on-surface">{t('Writing the next weeks in this plan…')}</p>
      <p className="text-sm font-body text-on-surface-variant max-w-sm">{t('This usually takes under a minute. You can keep this window open.')}</p>
    </div>
  );
}

/** The calendar as it is and the new plan, side by side (stacked on a phone). */
const dash = '–';
const count = (n: number) => num(n, Number.isInteger(n) ? 0 : 1);
function duration(min: number | null) {
  if (min == null) return dash;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? t('{h} h {m} min', { h, m }) : t('{m} min', { m });
}

/** What changes, in a few numbers, then one full-width calendar: the new plan, or what is planned now. */
export function SideBySide({ preview, newLabel, replacesCount = 0 }: { preview: SwitchPreview; newLabel: string; replacesCount?: number }) {
  const [show, setShow] = useState<'new' | 'now'>('new');
  const hasCurrent = preview.current.workouts.some((w) => w.kind !== 'rest');
  const now = planFacts(preview.current.workouts, preview.from, preview.to);
  const next = planFacts(preview.workouts, preview.from, preview.to);
  const rows: [string, string, string][] = (
    [
      [t('Runs a week'), count(now.runsPerWeek), count(next.runsPerWeek)],
      [t('Running time a week'), duration(now.minutesPerWeek), duration(next.minutesPerWeek)],
      [t('Longest run'), duration(now.longestMinutes), duration(next.longestMinutes)],
      [t('Quality sessions a week'), count(now.qualityPerWeek), count(next.qualityPerWeek)],
    ] as [string, string, string][]
  ).filter(([, a, b]) => a !== dash || b !== dash);
  const tab = (key: 'new' | 'now', label: string) => (
    <button
      type="button"
      aria-pressed={show === key}
      onClick={() => setShow(key)}
      className={`px-4 py-1.5 rounded-full text-sm font-label border transition-colors ${show === key ? 'bg-primary text-on-primary border-primary font-semibold' : 'border-outline-variant/60 text-on-surface hover:bg-surface-container-low'}`}
    >
      {label}
    </button>
  );
  return (
    <div className="space-y-4">
      <table className="w-full text-sm font-label">
        <thead>
          <tr className="text-on-surface-variant">
            <th className="py-1 text-left font-normal" />
            {hasCurrent && <th className="py-1 text-right font-normal">{t('Now')}</th>}
            <th className="py-1 text-right font-semibold text-primary">{newLabel}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, a, b]) => (
            <tr key={label} className="border-t border-outline-variant/40">
              <td className="py-2 text-on-surface">{label}</td>
              {hasCurrent && <td className="py-2 text-right text-on-surface-variant">{a}</td>}
              <td className={`py-2 text-right ${hasCurrent && a !== b ? 'font-semibold text-primary' : 'text-on-surface'}`}>{b}</td>
            </tr>
          ))}
          {replacesCount > 0 && (
            <tr className="border-t border-outline-variant/40">
              <td className="py-2 text-on-surface">{t('Planned sessions replaced')}</td>
              {hasCurrent && <td />}
              <td className="py-2 text-right text-on-surface">{count(replacesCount)}</td>
            </tr>
          )}
        </tbody>
      </table>
      {hasCurrent && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Calendar')}>
          {tab('new', t('New plan'))}
          {tab('now', t('Now'))}
        </div>
      )}
      <PlanWeeks key={show} plan={show === 'new' || !hasCurrent ? preview : preview.current} />
    </div>
  );
}

type TryOnProps = {
  runnerId: string;
  mode: Mode;
  planId: string | null;
  planName: string;
  fitsGoal: boolean;
  drawer?: boolean;
  onBack: () => void;
  onClose: () => void;
  onDone: () => void;
};

/** Igno planas has no weeks to try on: the RUNN coach plans each week, so the runner switches directly. */
export function TryOnModal(props: TryOnProps) {
  return props.planId === ADAPTIVE_PLAN_ID ? <AdaptiveSwitchModal {...props} /> : <WrittenTryOnModal {...props} />;
}

function AdaptiveSwitchModal({ mode, planName, drawer = false, onBack, onClose, onDone }: TryOnProps) {
  const { refreshMe } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const allowed = mode === 'self';
  const choose = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api('/api/me/plan', { method: 'PUT', json: { planId: ADAPTIVE_PLAN_ID } });
      await refreshMe();
      onDone();
      window.location.hash = href.adaptiveCoach;
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <Modal
      size="lg"
      variant={drawer ? 'drawer' : 'center'}
      title={planName}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn.ghost} disabled={busy} onClick={onBack}>
            <Icon name="arrow_back" className="text-base" /> {t('Back to plans')}
          </button>
          {allowed && (
            <button type="button" className={btn.primary} disabled={busy} onClick={() => void choose()}>
              <Icon name="auto_awesome" className="text-base" /> {busy ? t('Saving…') : t('Switch plan')}
            </button>
          )}
        </>
      }
    >
      <div className="space-y-3 font-body text-on-surface">
        <p>{t('This plan adapts to you. The RUNN coach plans one week at a time from your goal, your days, your recent runs and how you feel, and adjusts it after every run or check-in.')}</p>
        <p className="text-sm text-on-surface-variant">
          {allowed
            ? t('Workouts already in your calendar stay where they are. In the RUNN coach you add each new week to the calendar yourself.')
            : t('Igno planas is for runners who train without a trainer.')}
        </p>
        {error && <ErrorNote message={error} />}
      </div>
    </Modal>
  );
}

function WrittenTryOnModal({
  runnerId,
  mode,
  planId,
  planName,
  fitsGoal,
  onBack,
  onClose,
  onDone,
  drawer = false,
}: TryOnProps) {
  const [start, setStart] = useState<'monday' | 'tomorrow'>('monday');
  const [preview, setPreview] = useState<SwitchPreview | null>(null);
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState('');
  const [confirmMisfit, setConfirmMisfit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const status = useApi<PlanStatus>(`/api/runners/${runnerId}/plan`);
  const trainer = status.data?.trainerName ?? t('your trainer');

  const write = async () => {
    setWriting(true);
    setError(undefined);
    try {
      const r = await api<{ preview: SwitchPreview }>(`/api/runners/${runnerId}/plan/preview`, { method: 'POST', json: { planId, start } });
      setPreview(r.preview);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setWriting(false);
    }
  };

  const commit = async () => {
    if (!preview) return;
    if (!fitsGoal && !confirmMisfit) {
      setConfirmMisfit(true);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      if (mode === 'ask') await api('/api/plan-requests', { method: 'POST', json: { draftId: preview.id, note } });
      else await api(`/api/runners/${runnerId}/plan/apply`, { method: 'POST', json: { draftId: preview.id } });
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const back = async () => {
    if (preview) await api(`/api/runners/${runnerId}/plan/preview/${preview.id}`, { method: 'DELETE' }).catch(() => undefined);
    onBack();
  };

  const action = mode === 'ask' ? t('Ask {name}', { name: trainer }) : mode === 'trainer' ? t('Apply plan') : t('Switch plan');

  return (
    <Modal
      size="lg"
      variant={drawer ? 'drawer' : 'center'}
      title={t('New plan: {name}', { name: planName })}
      subtitle={preview ? `${formatDate(preview.from, { month: 'long', day: 'numeric' })} – ${formatDate(preview.to, { month: 'long', day: 'numeric' })}` : undefined}
      onClose={onClose}
      footer={
        writing ? null : (
          <>
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => void back()}>
              <Icon name="arrow_back" className="text-base" /> {t('Back to plans')}
            </button>
            {preview ? (
              <button type="button" className={btn.primary} disabled={busy} onClick={() => void commit()}>
                <Icon name={mode === 'ask' ? 'send' : 'event_available'} className="text-base" />
                {busy ? t('Saving…') : confirmMisfit ? t('Yes, continue') : action}
              </button>
            ) : (
              <button type="button" className={btn.primary} onClick={() => void write()}>
                <Icon name="auto_awesome" className="text-base" /> {t('Show the next weeks')}
              </button>
            )}
          </>
        )
      }
    >
      {writing ? (
        <Writing />
      ) : !preview ? (
        <div className="space-y-4">
          <p className="font-body text-on-surface">
            {mode === 'trainer'
              ? t('See the runner’s next weeks in this plan before anything changes.')
              : t('See your next weeks in this plan before anything changes.')}
          </p>
          <fieldset>
            <legend className="text-sm font-label font-semibold text-on-surface mb-2">{t('Start')}</legend>
            <div className="flex flex-wrap gap-2">
              {(['monday', 'tomorrow'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={start === s}
                  onClick={() => setStart(s)}
                  className={`px-4 py-1.5 rounded-full text-sm font-label border transition-colors ${start === s ? 'bg-primary text-on-primary border-primary font-semibold' : 'border-outline-variant/60 text-on-surface hover:bg-surface-container-low'}`}
                >
                  {s === 'monday' ? t('Next Monday') : t('Tomorrow')}
                </button>
              ))}
            </div>
          </fieldset>
          {!fitsGoal && <p className="text-sm font-label font-semibold text-error">{t('This plan doesn’t fit your goal.')}</p>}
        </div>
      ) : (
        <div className="space-y-4">
          {preview.message && <p className="font-body text-on-surface">{firstSentence(preview.message)}</p>}
          <SideBySide preview={preview} newLabel={planName} replacesCount={preview.replacesCount} />
          {preview.adjustments.length > 0 && (
            <ul className="rounded-xl bg-warning-container p-4 space-y-1 text-xs font-body text-on-warning-container">
              {preview.adjustments.map((a) => (
                <li key={a} className="flex gap-2">
                  <Icon name="rule" className="text-sm" /> {a}
                </li>
              ))}
            </ul>
          )}
          {mode === 'ask' && (
            <Field label={t('Note to {name}', { name: trainer })} hint={t('(optional)')}>
              <textarea className={inputClass} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Why you want to switch')} />
            </Field>
          )}
          {mode === 'ask' && <p className="text-sm font-body text-on-surface-variant">{t('{name} approves, edits or declines it. Nothing changes in your calendar until then.', { name: trainer })}</p>}
          {confirmMisfit && <p className="text-sm font-label font-semibold text-error">{t('This plan won’t get you to your goal race. Switch anyway?')}</p>}
        </div>
      )}
      <ErrorNote message={error} />
    </Modal>
  );
}

// ---------- The trainer's review ----------

const EDIT_KINDS: WorkoutKind[] = ['easy', 'long', 'tempo', 'intervals', 'recovery', 'race'];

export function RequestReview({ request, onClose, onDone }: { request: PlanRequest; onClose: () => void; onDone: () => void }) {
  const { data, error: loadError } = useApi<{ preview: SwitchPreview }>(`/api/runners/${request.runnerId}/plan/preview/${request.draftId}`);
  const [editing, setEditing] = useState(false);
  // The trainer's edited days; null until they change something.
  const [editedDays, setEditedDays] = useState<AiPlan['workouts'] | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const preview = data?.preview;
  const days = editedDays ?? preview?.workouts ?? null;
  const setDays = (fn: (d: AiPlan['workouts']) => AiPlan['workouts']) => setEditedDays(fn(days ?? []));
  const edited = useMemo(() => Boolean(preview && editedDays && JSON.stringify(editedDays) !== JSON.stringify(preview.workouts)), [preview, editedDays]);

  const send = async (path: 'approve' | 'decline') => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/plan-requests/${request.id}/${path}`, { method: 'POST', json: path === 'decline' ? { reason } : edited ? { workouts: days } : {} });
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const setDay = (i: number, patch: Partial<AiPlan['workouts'][number]>) => setDays((d) => d.map((w, j) => (j === i ? { ...w, ...patch } : w)));

  return (
    <Modal
      size="lg"
      title={t('{name} asks to switch to “{plan}”', { name: request.runnerName, plan: request.planName })}
      subtitle={t('Asked {ago}', { ago: timeAgo(request.createdAt) })}
      onClose={onClose}
      footer={
        declining ? (
          <>
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => setDeclining(false)}>
              {t('Back')}
            </button>
            <button type="button" className={btn.danger} disabled={busy || !reason.trim()} onClick={() => void send('decline')}>
              {t('Decline')}
            </button>
          </>
        ) : (
          <>
            <button type="button" className={btn.danger} disabled={busy || !preview} onClick={() => setDeclining(true)}>
              {t('Decline')}
            </button>
            <button type="button" className={btn.secondary} disabled={busy || !preview} onClick={() => setEditing((e) => !e)}>
              <Icon name="edit" className="text-base" /> {editing ? t('Done editing') : t('Edit days')}
            </button>
            <button type="button" className={btn.primary} disabled={busy || !preview} onClick={() => void send('approve')}>
              <Icon name="check" className="text-base" /> {busy ? t('Saving…') : edited ? t('Approve with edits') : t('Approve')}
            </button>
          </>
        )
      }
    >
      {!preview ? (
        loadError ? <ErrorNote message={loadError} /> : <Loading />
      ) : declining ? (
        <Field label={t('Why? {name} sees this.', { name: request.runnerName.split(' ')[0] })}>
          <textarea className={inputClass} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} data-autofocus />
        </Field>
      ) : (
        <div className="space-y-4">
          {request.note && (
            <p className="rounded-xl bg-surface-container-low p-3 font-body text-on-surface">
              <Icon name="format_quote" className="text-base text-primary" /> {request.note}
            </p>
          )}
          <p className="text-sm font-body text-on-surface-variant">
            {t('Starts {date}.', { date: formatDate(preview.from, { weekday: 'long', month: 'long', day: 'numeric' }) })}{' '}
            {request.enforceFrom && t('If you don’t answer by {date}, {name} can switch anyway.', { date: shortDate(request.enforceFrom.slice(0, 10)), name: request.runnerName.split(' ')[0] })}
          </p>
          {editing && days ? (
            <ul className="space-y-2">
              {days.map((w, i) => (
                <li key={w.date} className="grid grid-cols-[5.5rem_7rem_1fr_5rem_2rem] items-center gap-2 text-sm">
                  <span className="font-label text-on-surface-variant">{shortDate(w.date)}</span>
                  <select className={inputClass} value={w.kind} onChange={(e) => setDay(i, { kind: e.target.value as WorkoutKind })} aria-label={t('Type')}>
                    {EDIT_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {KIND_META[k].label}
                      </option>
                    ))}
                  </select>
                  <input className={inputClass} value={w.title} onChange={(e) => setDay(i, { title: e.target.value })} aria-label={t('Title')} />
                  <input
                    className={inputClass}
                    type="number"
                    min={0}
                    step={0.5}
                    value={w.distanceM != null ? Math.round(w.distanceM / 100) / 10 : ''}
                    onChange={(e) => setDay(i, { distanceM: e.target.value === '' ? undefined : Math.round(Number(e.target.value) * 1000) })}
                    aria-label={t('Distance (km)')}
                  />
                  <button type="button" className="text-on-surface-variant hover:text-error" aria-label={t('Remove day')} onClick={() => setDays((d) => d.filter((_, j) => j !== i))}>
                    <Icon name="delete" className="text-base" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <SideBySide preview={{ ...preview, workouts: days ?? preview.workouts }} newLabel={request.planName} />
          )}
        </div>
      )}
      <ErrorNote message={error} />
    </Modal>
  );
}

// ---------- The plan header on the calendar ----------

export function PlanHeader({ runnerId, self, hasTrainer, onChanged }: { runnerId: string; self: boolean; hasTrainer: boolean; onChanged?: () => void }) {
  const status = useApi<PlanStatus>(`/api/runners/${runnerId}/plan`);
  const [exploring, setExploring] = useState(false);
  const [reviewing, setReviewing] = useState<PlanRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const s = status.data;
  if (!s) return status.error ? <ErrorNote message={status.error} onRetry={status.reload} /> : null;

  const mode: Mode = self ? (hasTrainer ? 'ask' : 'self') : 'trainer';
  const changed = () => {
    status.reload();
    onChanged?.();
  };
  const act = async (path: string) => {
    setBusy(true);
    setError(undefined);
    try {
      await api(path, { method: 'POST' });
      changed();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const facts = [
    s.plan.authorName ? t('by {name}', { name: s.plan.authorName }) : null,
    s.block ? t('week {n} of {m}', { n: s.block.week, m: s.block.weeks }) : null,
    s.block ? t('until {date}', { date: shortDate(s.block.to) }) : null,
  ].filter(Boolean);
  const p = s.pending;
  const a = s.lastAnswer;

  return (
    <>
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Icon name="route" className="text-2xl text-primary" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-label font-bold uppercase tracking-widest text-primary">{self ? t('Your plan') : t('Plan')}</p>
            <p className="font-headline text-on-surface truncate">{s.plan.name}</p>
            {facts.length > 0 && <p className="text-xs font-label text-on-surface-variant">{facts.join(' · ')}</p>}
          </div>
          {(self || !p) && (
            <button type="button" className={btn.secondary} onClick={() => setExploring(true)} disabled={Boolean(self && p)}>
              <Icon name="storefront" className="text-base" /> {self ? t('Explore plans') : t('Apply a plan')}
            </button>
          )}
        </div>

        {s.updateAvailable && <p className="text-sm font-label text-on-surface-variant">{t('A newer version of this plan is out. Try it on from Explore plans.')}</p>}
        {s.retired && <p className="text-sm font-label text-on-surface-variant">{t('This plan is no longer in the marketplace. Your sessions stay as they are.')}</p>}

        {p && self && (
          <div className="rounded-xl bg-surface-container-low p-3 space-y-2">
            <p className="text-sm font-label text-on-surface">
              <Icon name="hourglass_top" className="text-base text-primary" /> {t('Waiting for {name} to answer about “{plan}” (asked {ago}).', { name: p.coachName, plan: p.planName, ago: timeAgo(p.createdAt) })}
            </p>
            {!p.canEnforce && p.enforceFrom && <p className="text-xs font-body text-on-surface-variant">{t('From {date} you can switch without an answer.', { date: shortDate(p.enforceFrom.slice(0, 10)) })}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn.ghost} disabled={busy} onClick={() => void act(`/api/plan-requests/${p.id}/cancel`)}>
                {t('Cancel request')}
              </button>
              {p.canEnforce && (
                <button type="button" className={btn.primary} disabled={busy} onClick={() => void act(`/api/plan-requests/${p.id}/enforce`)}>
                  {t('Switch anyway')}
                </button>
              )}
            </div>
          </div>
        )}

        {p && !self && (
          <div className="rounded-xl bg-primary-fixed/40 p-3 flex flex-wrap items-center gap-3">
            <p className="flex-1 min-w-0 text-sm font-label text-on-surface">
              <span className="font-semibold">{t('Plan request')}:</span> {t('{name} would like to train with “{plan}”.', { name: p.runnerName.split(' ')[0], plan: p.planName })}
            </p>
            <button type="button" className={btn.primary} onClick={() => setReviewing(p)}>
              {t('Review')}
            </button>
          </div>
        )}

        {a && self && (
          <p className={`text-sm font-label ${a.status === 'declined' ? 'text-on-surface' : 'text-secondary'}`}>
            {a.status === 'declined'
              ? t('{name} kept your current plan instead of “{plan}”: {reason}', { name: a.coachName, plan: a.planName, reason: a.declineReason ?? '' })
              : a.status === 'edited'
                ? t('{name} approved “{plan}” with a few changes.', { name: a.coachName, plan: a.planName })
                : t('{name} approved “{plan}”.', { name: a.coachName, plan: a.planName })}
          </p>
        )}
        <ErrorNote message={error} />
      </Card>
      {exploring && <Marketplace runnerId={runnerId} mode={mode} onClose={() => setExploring(false)} onChanged={changed} />}
      {reviewing && (
        <RequestReview
          request={reviewing}
          onClose={() => setReviewing(null)}
          onDone={() => {
            setReviewing(null);
            changed();
          }}
        />
      )}
    </>
  );
}

// ---------- The trainer's roster ----------

/** Open requests from the trainer's runners, at the top of the roster. Hidden when there are none. */
export function TrainerRequestsCard() {
  const { data, reload } = useApi<{ requests: PlanRequest[] }>('/api/coach/plan-requests');
  const [reviewing, setReviewing] = useState<PlanRequest | null>(null);
  if (!data?.requests.length) return null;
  return (
    <>
      <Card className="p-4 space-y-2">
        <p className="text-[11px] font-label font-bold uppercase tracking-widest text-primary">{t('Plan requests')}</p>
        <ul className="divide-y divide-outline-variant/20">
          {data.requests.map((r) => (
            <li key={r.id} className="py-2 flex flex-wrap items-center gap-3">
              <p className="flex-1 min-w-0 text-sm font-label text-on-surface">
                <span className="font-semibold">{r.runnerName}</span> · {r.planName} · <span className="text-on-surface-variant">{timeAgo(r.createdAt)}</span>
              </p>
              <button type="button" className={btn.primary} onClick={() => setReviewing(r)}>
                {t('Review')}
              </button>
            </li>
          ))}
        </ul>
      </Card>
      {reviewing && (
        <RequestReview
          request={reviewing}
          onClose={() => setReviewing(null)}
          onDone={() => {
            setReviewing(null);
            reload();
          }}
        />
      )}
    </>
  );
}
