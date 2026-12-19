// Admin → Training plans: every plan, waiting for review first. Approve, request changes, hide from the
// catalog, or open the form to edit.
import { useState } from 'react';
import { api, errorText } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { formatDate } from '../../lib/format';
import { t } from '../../i18n/i18n';
import { Card, ErrorNote, Icon, Loading } from '../../components/ui';
import { btn, inputClass } from '../../components/styles';
import { type Plan } from '../../lib/plans';
import { StatusPill } from './MyPlans';

function Row({ plan, onChanged }: { plan: Plan; onChanged: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const post = async (path: string, json: unknown = {}) => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/admin/plans/${plan.id}/${path}`, { method: 'POST', json });
      onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="p-4 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-label font-semibold text-on-surface">{plan.style.name}</p>
          <p className="text-sm font-body text-on-surface-variant">
            {plan.style.pitch} · {t('by {name}', { name: plan.authorName ?? '–' })} · v{plan.version} · {formatDate(plan.updatedAt.slice(0, 10))}
          </p>
        </div>
        <StatusPill plan={plan} />
        {plan.live && <span className="text-xs font-label text-on-surface-variant">{plan.hidden ? t('Hidden from the catalog.') : t('In the catalog (v{n})', { n: plan.liveVersion ?? 1 })}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a href={href.plan(plan.id)} className={btn.ghost}>
          <Icon name="edit" className="text-base" /> {t('Open')}
        </a>
        {plan.status !== 'approved' && (
          <button type="button" className={btn.primary} disabled={busy} onClick={() => void post('approve')}>
            <Icon name="check" className="text-base" /> {t('Approve')}
          </button>
        )}
        {plan.status === 'pending' && (
          <>
            <input className={`${inputClass} !w-56`} placeholder={t('What to change (optional)')} value={note} onChange={(e) => setNote(e.target.value)} />
            <button type="button" className={btn.danger} disabled={busy} onClick={() => void post('reject', { note })}>
              {t('Request changes')}
            </button>
          </>
        )}
        {plan.live && (
          <button type="button" className={btn.ghost} disabled={busy} onClick={() => void post('hidden', { hidden: !plan.hidden })}>
            <Icon name={plan.hidden ? 'visibility' : 'visibility_off'} className="text-base" /> {plan.hidden ? t('Show in catalog') : t('Hide from catalog')}
          </button>
        )}
      </div>
      <ErrorNote message={error} />
    </div>
  );
}

export function AdminPlans() {
  const { data, error, reload } = useApi<{ plans: Plan[] }>('/api/admin/plans');
  if (!data) return error ? <ErrorNote message={error} /> : <Loading />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-body text-on-surface-variant max-w-3xl">{t('Plans waiting for review come first. Runners only see approved plans.')}</p>
        <a href={href.newPlan} className={btn.primary}>
          <Icon name="add" className="text-base" /> {t('New plan')}
        </a>
      </div>
      {data.plans.length === 0 ? (
        <p className="text-sm font-body text-on-surface-variant">{t('No plans yet')}</p>
      ) : (
        <Card className="divide-y divide-outline-variant/30">
          {data.plans.map((p) => (
            <Row key={p.id} plan={p} onChanged={reload} />
          ))}
        </Card>
      )}
    </div>
  );
}
