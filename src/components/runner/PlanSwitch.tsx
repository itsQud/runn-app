// Adding and changing a training plan: the plan header on the calendar, the plan marketplace,
// Activate and Compare (both on the runner's own next weeks in that plan), going back,
// and the requests a runner with a personal trainer sends them (approve, approve with edits, decline,
// or "switch anyway" after 7 days without an answer). Settings → Trainer opens the same catalog.
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, errorText, type AiPlan, type WorkoutKind } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { formatDate, formatDistance, KIND_META, timeAgo } from '../../lib/format';
import { levelLabel, SESSION_TYPES, sessionLabel, type Catalog, type CatalogPlan, type PlanStyle } from '../../lib/plans';
import { href } from '../../router';
import { num, t } from '../../i18n/i18n';
import { planFacts } from '../../lib/planDiff';
import { Card, ErrorNote, Field, Icon, Loading, Modal } from '../ui';
import { btn, inputClass } from '../styles';
import { PlanWeeks } from '../../pages/runner/PlanWeeks';
import { useMe } from '../../auth/AuthContext';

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
  needsApproval: boolean;
  canUndo: boolean;
  trainerName: string | null;
  writing: boolean;
  ranMore: { date: string; plannedM: number; ranM: number } | null;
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
  basis: { level: string; reasons: string[]; goal: { name: string; date: string; distanceM: number; fits: boolean } | null };
  current: PlanShape;
}

/** Who is looking: a runner who decides themselves, a runner who has to ask their trainer, or the trainer. */
type Mode = 'self' | 'ask' | 'trainer';

const shortDate = (d: string) => formatDate(d, { month: 'short', day: 'numeric' });

// ---------- The catalog: a list, then the plan's own page ----------

/** Stands for the runner's current plan until the catalog is loaded. */
const CURRENT = 'current';
type CatalogPick = { id: string | null; plan: CatalogPlan | null; style: PlanStyle; fits: boolean };
const pickName = (p: CatalogPick) => (p.id ? p.style.name : t('Balanced (default)'));
const pickPitch = (p: CatalogPick) => (p.id ? p.style.pitch : t('Runn’s own plan: 3–4 runs a week, mostly easy, with one quality session and a long run.'));

function CurrentBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-label font-semibold text-on-primary">
      <Icon name="check" className="text-sm" /> {t('Current')}
    </span>
  );
}

function FitBadge({ fits }: { fits: boolean }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-label font-semibold ${fits ? 'bg-secondary-container text-on-secondary-container' : 'bg-error-container text-on-error-container'}`}>
      {fits ? t('Fits your goal') : t('Won’t reach your goal')}
    </span>
  );
}

function PlanRow({ pick, current, hasGoal, onOpen }: { pick: CatalogPick; current: boolean; hasGoal: boolean; onOpen: () => void }) {
  const rating = pick.plan?.rating;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={`w-full rounded-2xl border p-4 text-left transition-colors hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${current ? 'border-primary bg-primary-fixed/30' : 'border-outline-variant/40'}`}
      >
        <span className="flex items-center gap-3">
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block font-label font-semibold text-on-surface">{pickName(pick)}</span>
            <span className="block text-sm font-body text-on-surface-variant">{pickPitch(pick)}</span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-label text-on-surface-variant">
              {hasGoal && <FitBadge fits={pick.fits} />}
              {rating && rating.count > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Icon name="star" className="text-sm text-tertiary" filled /> {rating.average?.toFixed(1)} ({rating.count})
                </span>
              )}
              {pick.plan?.authorName && <span>{t('by {name}', { name: pick.plan.authorName })}</span>}
            </span>
          </span>
          {current && <CurrentBadge />}
          <Icon name="chevron_right" className="shrink-0 text-xl text-on-surface-variant" />
        </span>
      </button>
    </li>
  );
}

const PROGRESSION: Record<PlanStyle['progression'], () => string> = {
  steady: () => t('Build a little every week'),
  step: () => t('Build, then hold'),
  flat: () => t('Keep volume flat'),
};

function RatePlan({ planId, value, onRated }: { planId: string; value: number | null; onRated: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const rate = async (stars: number) => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/plans/${planId}/rating`, { method: 'POST', json: { stars } });
      onRated();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm font-label text-on-surface-variant">
      {t('Rate this plan')}
      <span className="inline-flex items-center">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" disabled={busy} aria-label={t('{n} of 5 stars', { n })} onClick={() => void rate(n)} className="p-0.5 text-tertiary disabled:opacity-50">
            <Icon name="star" className="text-lg" filled={value != null && n <= value} />
          </button>
        ))}
      </span>
      <ErrorNote message={error} />
    </div>
  );
}

/** What the plan is: its style in words and shares. The runner's own weeks come after Activate or Compare. */
function PlanDetail({ pick, hasGoal }: { pick: CatalogPick; hasGoal: boolean }) {
  const s = pick.style;
  const rating = pick.plan?.rating;
  const top = rating?.byLevel.slice().sort((a, b) => b.average - a.average)[0];
  const parts = SESSION_TYPES.filter((k) => s.mix[k] > 0).sort((a, b) => s.mix[b] - s.mix[a]);
  const facts: [string, string][] = [
    [t('Intensity'), t('{n} of 5', { n: s.intensity })],
    [t('Time in easy zones'), `${s.easySharePct} %`],
    [t('Longest run in this plan'), `${s.longRun.maxKm} km`],
    [t('Largest share of the week for the long run'), `${s.longRun.sharePct} %`],
    [t('Longer than the longest recent run, at most'), `${s.longRun.overLongestPct} %`],
    [t('Pace'), s.pace.source === 'goal' ? t('From the goal time') : t('From the runner’s current form')],
    [t('Easy runs slower than marathon pace'), `${s.pace.easySlowerS} s/km`],
    [t('Long runs slower than marathon pace'), `${s.pace.longSlowerS} s/km`],
    [t('Progression'), PROGRESSION[s.progression]()],
    ...(s.recoveryEvery > 0 ? ([[t('Lighter week'), t('every {n} weeks', { n: s.recoveryEvery })]] as [string, string][]) : []),
    ...(s.taperWeeks > 0 ? ([[t('Lighter before a race'), t('{n} wk', { n: s.taperWeeks })]] as [string, string][]) : []),
  ];
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="font-body text-on-surface">{pickPitch(pick)}</p>
        {pick.id && s.description && <p className="text-sm font-body text-on-surface-variant whitespace-pre-line">{s.description}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-label text-on-surface-variant">
          {hasGoal && <FitBadge fits={pick.fits} />}
          {rating && rating.count > 0 && (
            <span className="inline-flex items-center gap-1">
              <Icon name="star" className="text-sm text-tertiary" filled /> {rating.average?.toFixed(1)} ({rating.count})
            </span>
          )}
          {top && <span>{t('{avg} from runners at the {level} level', { avg: top.average.toFixed(1), level: levelLabel(top.level) })}</span>}
          {pick.id &&
            s.tags.filter(Boolean).map((tag) => (
              <span key={tag} className="rounded-full bg-surface-container px-2 py-0.5 text-on-surface">
                {tag}
              </span>
            ))}
        </div>
      </div>
      <section className="space-y-2">
        <h3 className="text-sm font-label font-semibold text-on-surface">{t('Session mix')}</h3>
        <ul className="space-y-2">
          {parts.map((k) => (
            <li key={k} className="text-sm font-label">
              <span className="flex justify-between gap-3">
                <span className="text-on-surface">{sessionLabel(k)}</span>
                <span className="text-on-surface-variant tabular-nums">
                  {s.lengths[k][0]}–{s.lengths[k][1]} {t('min')} · {s.mix[k]} %
                </span>
              </span>
              <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-surface-container">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${s.mix[k]}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </section>
      <dl className="text-sm font-label">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 border-t border-outline-variant/40 py-2">
            <dt className="text-on-surface-variant">{label}</dt>
            <dd className="text-right text-on-surface">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * The plan catalog: the list, a plan's page with Activate and Compare, and what each of them shows.
 * Both need the runner's own weeks in that plan; they are written once and shared between the two.
 * With `update` it opens on the runner's current plan and starts adapting it right away.
 */
export function Marketplace({ runnerId, mode, update = false, onClose, onChanged }: { runnerId: string; mode: Mode; update?: boolean; onClose: () => void; onChanged: () => void }) {
  const { data, error, reload } = useApi<Catalog>(mode === 'trainer' ? `/api/plans?runner=${encodeURIComponent(runnerId)}` : '/api/plans');
  const status = useApi<PlanStatus>(`/api/runners/${runnerId}/plan`);
  const me = useMe();
  const [fitsOnly, setFitsOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null | undefined>(update ? CURRENT : undefined); // undefined = the list, null = the default plan
  const [view, setView] = useState<'detail' | 'result' | 'compare'>('detail');
  const [start, setStart] = useState<'tomorrow' | 'monday'>('tomorrow');
  const [written, setWritten] = useState<{ start: string; preview: SwitchPreview } | null>(null);
  const [writing, setWriting] = useState(update);
  const [note, setNote] = useState('');
  const [confirmMisfit, setConfirmMisfit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const trainer = status.data?.trainerName ?? t('your trainer');

  const picks = useMemo<CatalogPick[]>(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.plans
      .filter((p) => !fitsOnly || p.fitsGoal)
      .filter((p) => !q || [p.style.name, p.style.pitch, p.authorName ?? '', ...p.style.tags].join(' ').toLowerCase().includes(q))
      .sort((a, b) => Number(b.fitsGoal) - Number(a.fitsGoal) || (b.rating.average ?? 0) - (a.rating.average ?? 0))
      .map((p) => ({ id: p.id, plan: p, style: p.style, fits: p.fitsGoal }));
  }, [data, fitsOnly, query]);
  const balanced: CatalogPick | null = data ? { id: null, plan: null, style: data.balanced, fits: true } : null;
  // A current plan that left the catalog can't be adapted again: the list opens instead.
  const wantedId = openId === CURRENT ? data?.currentPlanId : openId;
  const opened = data?.plans.find((p) => p.id === wantedId);
  const pick: CatalogPick | null = wantedId === undefined ? null : wantedId === null ? balanced : opened ? { id: opened.id, plan: opened, style: opened.style, fits: opened.fitsGoal } : null;

  const open = (id: string | null) => {
    setOpenId(id);
    setWriting(false);
    setView('detail');
    setFailed(undefined);
    setConfirmMisfit(false);
  };

  /** Has the weeks written and shows them. */
  const request = async (planId: string | null, next: 'result' | 'compare') => {
    try {
      const r = await api<{ preview: SwitchPreview }>(`/api/runners/${runnerId}/plan/preview`, { method: 'POST', json: { planId, start } });
      setWritten({ start, preview: r.preview });
      setView(next);
    } catch (err) {
      setFailed(errorText(err));
    } finally {
      setWriting(false);
    }
  };

  /** Shows the weeks for Activate or Compare, writing them first unless they were just written. */
  const show = async (next: 'result' | 'compare') => {
    if (!pick) return;
    setFailed(undefined);
    setConfirmMisfit(false);
    if (written && written.start === start && written.preview.planId === pick.id) return setView(next);
    setWriting(true);
    await request(pick.id, next);
  };

  // "Update": the current plan's weeks are asked for once, as soon as the catalog says which plan that is.
  const asked = useRef(false);
  useEffect(() => {
    if (openId !== CURRENT || !pick || asked.current) return;
    asked.current = true;
    void request(pick.id, 'result');
  });

  const commit = async () => {
    if (!written || !pick) return;
    if (!pick.fits && !confirmMisfit) return setConfirmMisfit(true);
    setBusy(true);
    setFailed(undefined);
    try {
      if (mode === 'ask') await api('/api/plan-requests', { method: 'POST', json: { draftId: written.preview.id, note } });
      else await api(`/api/runners/${runnerId}/plan/apply`, { method: 'POST', json: { draftId: written.preview.id } });
      onChanged();
      onClose();
    } catch (err) {
      setFailed(errorText(err));
      setBusy(false);
    }
  };

  if (!pick || !data) {
    // Only trainers (and admins) write plans; runners pick from the catalog.
    const canAuthor = me.role === 'trainer' || Boolean(me.isAdmin);
    return (
      <Modal key="list" size="lg" variant="drawer" title={t('Training plans')} subtitle={t('Open a plan to see what it is like.')} onClose={onClose}>
        {!data || !balanced ? (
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
              {[...(query.trim() ? [] : [balanced]), ...picks].map((p) => (
                <PlanRow key={p.id ?? 'default'} pick={p} current={p.id === data.currentPlanId} hasGoal={data.hasGoal && p.id != null} onOpen={() => open(p.id)} />
              ))}
            </ul>
            {picks.length === 0 && data.plans.length > 0 && <p className="text-sm font-body text-on-surface-variant">{t('No plan matches.')}</p>}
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

  const name = pickName(pick);
  const current = pick.id === data.currentPlanId;
  const preview = view === 'detail' ? null : (written?.preview ?? null);
  const range = preview ? `${formatDate(preview.from, { month: 'long', day: 'numeric' })} – ${formatDate(preview.to, { month: 'long', day: 'numeric' })}` : '';
  const back = () => {
    setFailed(undefined);
    setConfirmMisfit(false);
    if (view === 'detail') setOpenId(undefined);
    else setView('detail');
  };
  const commitLabel = mode === 'ask' ? t('Ask {name}', { name: trainer }) : mode === 'trainer' ? t('Apply plan') : t('Start this plan');

  return (
    <Modal
      key="plan"
      size="lg"
      variant="drawer"
      title={view === 'result' ? (mode === 'trainer' ? t('Plan adapted to the runner') : t('Plan adapted to you')) : view === 'compare' ? t('Comparison') : name}
      subtitle={preview ? `${name} · ${range}` : pick.plan?.authorName ? t('by {name}', { name: pick.plan.authorName }) : undefined}
      onClose={onClose}
      footer={
        writing ? null : (
          <>
            <button type="button" className={btn.ghost} disabled={busy} onClick={back}>
              <Icon name="arrow_back" className="text-base" /> {t('Back')}
            </button>
            {view === 'detail' && (
              <button type="button" className={btn.secondary} onClick={() => void show('compare')}>
                {t('Compare')}
              </button>
            )}
            {view === 'result' ? (
              <button type="button" className={btn.primary} disabled={busy} onClick={() => void commit()}>
                <Icon name={mode === 'ask' ? 'send' : 'event_available'} className="text-base" />
                {busy ? t('Saving…') : confirmMisfit ? t('Yes, continue') : commitLabel}
              </button>
            ) : (
              <button type="button" className={btn.primary} onClick={() => void show('result')}>
                {t('Activate')}
              </button>
            )}
          </>
        )
      }
    >
      <div className="space-y-5">
        {writing ? (
          <Adapting trainer={mode === 'trainer'} />
        ) : preview && view === 'result' ? (
          <>
            <Basis preview={preview} />
            {preview.assessment && <p className="font-body text-on-surface">{preview.assessment}</p>}
            {preview.adjustments.length > 0 && (
              <ul className="rounded-xl bg-warning-container p-4 space-y-1 text-xs font-body text-on-warning-container">
                {preview.adjustments.map((a) => (
                  <li key={a} className="flex gap-2">
                    <Icon name="rule" className="text-sm" /> {a}
                  </li>
                ))}
              </ul>
            )}
            <PlanWeeks plan={preview} />
            {preview.replacesCount > 0 && <p className="text-sm font-body text-on-surface-variant">{t('This replaces all planned sessions from the first day on: {n}. Finished runs and races stay.', { n: preview.replacesCount })}</p>}
            {mode === 'ask' && (
              <Field label={t('Note to {name}', { name: trainer })} hint={t('(optional)')}>
                <textarea className={inputClass} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Why you want to switch')} />
              </Field>
            )}
            {mode === 'ask' && <p className="text-sm font-body text-on-surface-variant">{t('{name} approves, edits or declines it. Nothing changes in your calendar until then.', { name: trainer })}</p>}
            {confirmMisfit && <p className="text-sm font-label font-semibold text-error">{t('This plan won’t get you to your goal race. Switch anyway?')}</p>}
          </>
        ) : preview ? (
          <>
            <FactsTable preview={preview} newLabel={name} />
            <GoalLine goal={preview.basis.goal} />
          </>
        ) : (
          <>
            {current && <CurrentBadge />}
            <PlanDetail pick={pick} hasGoal={data.hasGoal && pick.id != null} />
            {current && data.canRate && pick.id && <RatePlan planId={pick.id} value={pick.plan?.myRating ?? null} onRated={reload} />}
            <fieldset>
              <legend className="text-sm font-label font-semibold text-on-surface mb-2">{t('Plan start')}</legend>
              <div className="flex flex-wrap gap-2">
                {(['tomorrow', 'monday'] as const).map((s) => (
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
          </>
        )}
        <ErrorNote message={failed} />
      </div>
    </Modal>
  );
}

/** "Update" in the calendar: the runner's current plan adapted to them again, the same way as Activate. */
export function UpdatePlan({ runnerId, self, onClose, onChanged }: { runnerId: string; self: boolean; onClose: () => void; onChanged: () => void }) {
  const status = useApi<PlanStatus>(`/api/runners/${runnerId}/plan`);
  if (!status.data)
    return (
      <Modal size="lg" variant="drawer" title={t('Training plans')} onClose={onClose}>
        {status.error ? <ErrorNote message={status.error} onRetry={status.reload} /> : <Loading />}
      </Modal>
    );
  return <Marketplace runnerId={runnerId} mode={self ? (status.data.needsApproval ? 'ask' : 'self') : 'trainer'} update onClose={onClose} onChanged={onChanged} />;
}

// ---------- The runner's weeks in a plan ----------

function Adapting({ trainer }: { trainer: boolean }) {
  return (
    <div className="py-8 flex flex-col items-center text-center gap-4" role="status" aria-live="polite">
      <div className="relative">
        <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-tertiary-container text-3xl text-on-primary shadow-sm">
          <Icon name="route" />
        </span>
        <span className="absolute -inset-2 rounded-3xl border-2 border-primary/30 animate-ping" />
      </div>
      <p className="font-headline text-lg text-on-surface">{trainer ? t('Adapting the plan to the runner’s level and recent runs…') : t('Adapting the plan to your level and recent runs…')}</p>
      <p className="text-sm font-body text-on-surface-variant max-w-sm">{t('This usually takes under a minute. You can keep this window open.')}</p>
    </div>
  );
}

/** What the plan was fitted to: the level and the last 12 weeks. */
function Basis({ preview }: { preview: SwitchPreview }) {
  const { level, reasons, goal } = preview.basis;
  return (
    <section className="rounded-xl bg-surface-container-low p-4 space-y-2">
      <p className="text-sm font-label font-semibold text-on-surface">{t('Running level: {level}', { level: levelLabel(level) })}</p>
      <ul className="space-y-1 text-sm font-body text-on-surface-variant">
        {reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {goal && <GoalLine goal={goal} />}
    </section>
  );
}

function GoalLine({ goal }: { goal: SwitchPreview['basis']['goal'] }) {
  const me = useMe();
  if (!goal) return <p className="text-sm font-body text-on-surface-variant">{t('No goal race is set, so only the plans are compared.')}</p>;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm font-label text-on-surface">
      <span>
        {t('Goal')}: {goal.name}, {formatDistance(goal.distanceM, me.units)}, {formatDate(goal.date, { month: 'long', day: 'numeric' })}
      </span>
      <FitBadge fits={goal.fits} />
    </p>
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

/** What changes, in a few numbers: the calendar as it is now next to the new plan. */
function FactsTable({ preview, newLabel, replacesCount = 0 }: { preview: SwitchPreview; newLabel: string; replacesCount?: number }) {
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
  return (
    <table className="w-full text-sm font-label">
      <thead>
        <tr className="text-on-surface-variant">
          <th className="py-1 text-left font-normal" />
          {hasCurrent && <th className="py-1 pl-4 text-right font-normal">{t('Now')}</th>}
          <th className="py-1 pl-4 text-right font-semibold text-primary">{newLabel}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, a, b]) => (
          <tr key={label} className="border-t border-outline-variant/40">
            <td className="py-2 text-on-surface">{label}</td>
            {hasCurrent && <td className="py-2 pl-4 whitespace-nowrap text-right text-on-surface-variant">{a}</td>}
            <td className={`py-2 pl-4 whitespace-nowrap text-right ${hasCurrent && a !== b ? 'font-semibold text-primary' : 'text-on-surface'}`}>{b}</td>
          </tr>
        ))}
        {replacesCount > 0 && (
          <tr className="border-t border-outline-variant/40">
            <td className="py-2 text-on-surface">{t('Planned sessions replaced')}</td>
            {hasCurrent && <td />}
            <td className="py-2 pl-4 whitespace-nowrap text-right text-on-surface">{count(replacesCount)}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** The numbers, then one full-width calendar: the new plan, or what is planned now. */
export function SideBySide({ preview, newLabel, replacesCount = 0 }: { preview: SwitchPreview; newLabel: string; replacesCount?: number }) {
  const [show, setShow] = useState<'new' | 'now'>('new');
  const hasCurrent = preview.current.workouts.some((w) => w.kind !== 'rest');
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
      <FactsTable preview={preview} newLabel={newLabel} replacesCount={replacesCount} />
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

export function PlanHeader({ runnerId, self, onChanged }: { runnerId: string; self: boolean; onChanged?: () => void }) {
  const status = useApi<PlanStatus>(`/api/runners/${runnerId}/plan`);
  const [exploring, setExploring] = useState(false);
  const [reviewing, setReviewing] = useState<PlanRequest | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [updating, setUpdating] = useState(false);
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const s = status.data;
  if (!s) return status.error ? <ErrorNote message={status.error} onRetry={status.reload} /> : null;

  const mode: Mode = self ? (s.needsApproval ? 'ask' : 'self') : 'trainer';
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
            <button type="button" className={btn.secondary} onClick={() => setExploring(true)} disabled={Boolean(s.needsApproval && self && p)}>
              <Icon name="storefront" className="text-base" /> {self ? t('Explore plans') : t('Apply a plan')}
            </button>
          )}
        </div>

        {self && !s.block && <p className="text-sm font-label text-on-surface-variant">{t('This plan has no weeks in your calendar yet. Open it in the plan list and activate it.')}</p>}
        {self && s.ranMore && !p && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-secondary-container p-3 text-on-secondary-container">
            <p className="min-w-0 flex-1 basis-60 text-sm font-label">
              {t('On {day} you ran {ran} instead of {planned}. Your coming workouts don’t take that into account yet.', {
                day: shortDate(s.ranMore.date),
                ran: formatDistance(s.ranMore.ranM, me.units),
                planned: formatDistance(s.ranMore.plannedM, me.units),
              })}
            </p>
            <button type="button" className={btn.primary} onClick={() => setUpdating(true)}>
              <Icon name="refresh" className="text-base" /> {t('Update plan')}
            </button>
          </div>
        )}
        {s.canUndo &&
          (undoing ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-label text-on-surface">{t('The coming sessions go back to what they were before this plan.')}</p>
              <button
                type="button"
                className={btn.secondary}
                disabled={busy}
                onClick={() => {
                  setUndoing(false);
                  void act(`/api/runners/${runnerId}/plan/undo`);
                }}
              >
                {t('Yes, go back')}
              </button>
              <button type="button" className={btn.ghost} disabled={busy} onClick={() => setUndoing(false)}>
                {t('Cancel')}
              </button>
            </div>
          ) : (
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => setUndoing(true)}>
              <Icon name="undo" className="text-base" /> {t('Go back to the previous plan')}
            </button>
          ))}
        {s.updateAvailable && <p className="text-sm font-label text-on-surface-variant">{t('A newer version of this plan is out.')}</p>}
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
      {updating && <UpdatePlan runnerId={runnerId} self={self} onClose={() => setUpdating(false)} onChanged={changed} />}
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
