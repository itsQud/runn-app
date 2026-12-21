// The runner's plan in Settings, and the compact pick for new runners.
import { useState } from 'react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { t } from '../../i18n/i18n';
import { ErrorNote, Icon, Loading } from '../../components/ui';
import { btn } from '../../components/styles';
import type { Catalog } from '../../lib/plans';
import { useMe } from '../../auth/AuthContext';
import { Marketplace, type PlanStatus } from '../../components/runner/PlanSwitch';

const PLAN_MISFIT = () => t('This plan doesn’t fit your goal.');

/** Settings: the plan the runner follows, and the way into the catalog. */
export function PlanCatalog() {
  const me = useMe();
  const { data, error, reload } = useApi<PlanStatus>(`/api/runners/${me.id}/plan`);
  const [exploring, setExploring] = useState(false);
  if (!data) return error ? <ErrorNote message={error} /> : <Loading />;
  return (
    <div className="rounded-2xl border border-outline-variant/40 p-5 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-label text-on-surface-variant">{t('Training plan')}</p>
        <p className="font-label font-semibold text-on-surface">{data.plan.name}</p>
      </div>
      <button type="button" className={btn.secondary} onClick={() => setExploring(true)}>
        <Icon name="storefront" className="text-base" /> {t('Explore plans')}
      </button>
      {exploring && <Marketplace runnerId={me.id} mode={data.needsApproval ? 'ask' : 'self'} onClose={() => setExploring(false)} onChanged={reload} />}
    </div>
  );
}

/** New-runner wizard: a compact pick of the training plan. Hidden when the catalog is empty. */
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
  const options = [{ id: null as string | null, name: t('Balanced (default)'), pitch: t('Runn’s own plan: 3–4 runs a week, mostly easy, with one quality session and a long run.'), fits: true }, ...data.plans.map((p) => ({ id: p.id as string | null, name: p.style.name, pitch: p.style.pitch, fits: p.fitsGoal }))];
  return (
    <div className="wizard-rise space-y-2">
      <p className="font-semibold text-on-surface">{t('Training plan')}</p>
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
