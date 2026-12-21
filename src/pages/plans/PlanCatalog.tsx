// The runner's plan picker: approved catalog plans (and the Runn trainer's balanced default), with star
// ratings and a one-line warning when a plan doesn't fit the runner's goal.
import { useState } from 'react';
import { api, errorText } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { t } from '../../i18n/i18n';
import { ErrorNote, Icon, Loading } from '../../components/ui';
import { btn } from '../../components/styles';
import { levelLabel, type Catalog, type CatalogPlan } from '../../lib/plans';
import { useMe } from '../../auth/AuthContext';
import { TryOnModal } from '../../components/runner/PlanSwitch';
import { ADAPTIVE_PLAN_ID } from '../../lib/adaptiveCoachEntry';

export const PLAN_MISFIT = () => t('This plan doesn’t fit your goal.');

function Stars({ value, onPick, disabled }: { value: number | null; onPick?: (n: number) => void; disabled?: boolean }) {
  return (
    <span className="inline-flex items-center">
      {[1, 2, 3, 4, 5].map((n) =>
        onPick ? (
          <button key={n} type="button" disabled={disabled} aria-label={t('{n} of 5 stars', { n })} onClick={() => onPick(n)} className="p-0.5 text-tertiary disabled:opacity-50">
            <Icon name="star" className="text-lg" filled={value != null && n <= value} />
          </button>
        ) : (
          <Icon key={n} name="star" className="text-sm text-tertiary" filled={value != null && n <= Math.round(value)} />
        ),
      )}
    </span>
  );
}

function Intensity({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={t('Intensity {n} of 5', { n: value })} title={t('Intensity {n} of 5', { n: value })}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={`h-2 w-2 rounded-full ${n <= value ? 'bg-primary' : 'bg-outline-variant/50'}`} />
      ))}
    </span>
  );
}

function PlanCard({
  plan,
  current,
  canRate,
  busy,
  onChoose,
  onRate,
}: {
  plan: CatalogPlan;
  current: boolean;
  canRate: boolean;
  busy: boolean;
  onChoose: () => void;
  onRate: (n: number) => void;
}) {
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
            <Icon name="check" className="text-sm" /> {t('Your plan')}
          </span>
        ) : (
          <button type="button" className={btn.secondary} disabled={busy} onClick={onChoose}>
            {t('Try it on')}
          </button>
        )}
      </div>
      {s.description && <p className="text-sm font-body text-on-surface whitespace-pre-line">{s.description}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-label text-on-surface-variant">
        <Intensity value={s.intensity} />
        {s.tags.filter(Boolean).map((tag) => (
          <span key={tag} className="rounded-full bg-surface-container px-2 py-0.5 text-on-surface">
            {tag}
          </span>
        ))}
        {plan.rating.count > 0 && (
          <span className="inline-flex items-center gap-1">
            <Stars value={plan.rating.average} /> {plan.rating.average?.toFixed(1)} ({plan.rating.count})
          </span>
        )}
        {top && <span>{t('{avg} from runners at the {level} level', { avg: top.average.toFixed(1), level: levelLabel(top.level) })}</span>}
        {plan.authorName && <span>{t('by {name}', { name: plan.authorName })}</span>}
      </div>
      {!plan.fitsGoal && <p className="text-sm font-label font-semibold text-error">{PLAN_MISFIT()}</p>}
      {current && canRate && (
        <div className="flex items-center gap-2 text-sm font-label text-on-surface-variant">
          {t('Rate this plan')} <Stars value={plan.myRating} onPick={onRate} disabled={busy} />
        </div>
      )}
    </li>
  );
}

export function PlanCatalog({ onChanged }: { onChanged?: () => void }) {
  const me = useMe();
  const { data, error, reload } = useApi<Catalog>('/api/plans');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  // Same "try it on, then switch" flow as Explore plans on the calendar.
  const [trying, setTrying] = useState<{ id: string | null; name: string; fits: boolean } | null>(null);
  if (!data) return error ? <ErrorNote message={error} /> : <Loading />;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr(undefined);
    try {
      await fn();
      reload();
      onChanged?.();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const choose = (planId: string | null) => {
    const p = data.plans.find((x) => x.id === planId);
    setTrying({ id: planId, name: p?.style.name ?? t('Balanced (default)'), fits: p?.fitsGoal ?? true });
  };

  return (
    <div className="rounded-2xl border border-outline-variant/40 p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-label font-semibold text-on-surface">{t('Training plan')}</p>
          <p className="text-sm font-body text-on-surface-variant">{t('The style the Runn trainer writes your weeks in. Your level and goal set how much.')}</p>
        </div>
        {(me.role === 'trainer' || me.isAdmin) && (
          <a href={href.plans} className={btn.ghost}>
            <Icon name="edit_note" className="text-base" /> {t('Create a plan')}
          </a>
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
              <Icon name="check" className="text-sm" /> {t('Your plan')}
            </span>
          ) : (
            <button type="button" className={btn.secondary} disabled={busy} onClick={() => void choose(null)}>
              {t('Try it on')}
            </button>
          )}
        </li>
        {data.plans.map((p) => (
          <PlanCard
            key={p.id}
            plan={p}
            current={p.id === data.currentPlanId}
            canRate={data.canRate}
            busy={busy}
            onChoose={() => void choose(p.id)}
            onRate={(stars) => void run(() => api(`/api/plans/${p.id}/rating`, { method: 'POST', json: { stars } }))}
          />
        ))}
      </ul>
      <ErrorNote message={err} />
      {trying && (
        <TryOnModal
          runnerId={me.id}
          mode={me.coachId ? 'ask' : 'self'}
          planId={trying.id}
          planName={trying.name}
          fitsGoal={trying.fits}
          onBack={() => setTrying(null)}
          onClose={() => setTrying(null)}
          onDone={() => {
            setTrying(null);
            reload();
            onChanged?.();
          }}
        />
      )}
    </div>
  );
}

/** New-runner wizard: a compact pick of the training plan, under "Runn trainer". Hidden when the catalog is empty. */
export function PlanPickerCompact() {
  const { data, reload } = useApi<Catalog>('/api/plans');
  const [busy, setBusy] = useState(false);
  if (!data || data.plans.length === 0) return null;
  const choose = async (planId: string | null) => {
    setBusy(true);
    await api('/api/me/plan', { method: 'PUT', json: { planId } }).catch(() => undefined);
    setBusy(false);
    reload();
  };
  const options = [{ id: null as string | null, name: t('Balanced (default)'), pitch: t('Runn’s own plan: 3–4 runs a week, mostly easy, with one quality session and a long run.'), fits: true }, ...data.plans.filter((p) => p.id !== ADAPTIVE_PLAN_ID).map((p) => ({ id: p.id as string | null, name: p.style.name, pitch: p.style.pitch, fits: p.fitsGoal }))];
  return (
    <div className="wizard-rise space-y-2">
      <p className="font-semibold text-on-surface">{t('Training plan for the Runn trainer')}</p>
      {options.map((o) => {
        const on = o.id === data.currentPlanId;
        return (
          <button
            key={o.id ?? 'default'}
            type="button"
            disabled={busy}
            aria-pressed={on}
            onClick={() => void choose(o.id)}
            className={`w-full rounded-2xl border p-3 text-left ${on ? 'border-primary bg-primary-fixed/40' : 'border-outline-variant/70'}`}
          >
            <span className="block font-semibold text-on-surface">{o.name}</span>
            <span className="block text-sm text-on-surface-variant">{o.pitch}</span>
            {!o.fits && <span className="block text-sm font-semibold text-error">{PLAN_MISFIT()}</span>}
          </button>
        );
      })}
    </div>
  );
}
