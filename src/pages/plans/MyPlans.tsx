// Training plans I made: drafts, waiting for review, approved. Anyone can create a plan; runners
// only see it in the catalog once an admin approves it.
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { formatDate } from '../../lib/format';
import { t } from '../../i18n/i18n';
import { Card, EmptyState, ErrorNote, Icon, Loading, MainCard, Page, PageHeader } from '../../components/ui';
import { btn } from '../../components/styles';
import { statusLabel, type Plan } from '../../lib/plans';

export function StatusPill({ plan }: { plan: Plan }) {
  const tone = { draft: 'bg-surface-container text-on-surface', pending: 'bg-tertiary-fixed text-on-surface', approved: 'bg-secondary-container text-on-surface', rejected: 'bg-error-container text-on-surface' }[plan.status];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-label font-semibold ${tone}`}>{statusLabel(plan.status)}</span>;
}

export function MyPlansPage() {
  const { data, error } = useApi<{ plans: Plan[] }>('/api/plans/mine');
  return (
    <Page>
      <PageHeader
        eyebrow={t('Training plans')}
        title={t('My plans')}
      />
      {!data ? (
        error ? <ErrorNote message={error} /> : <Loading />
      ) : data.plans.length === 0 ? (
        <EmptyState main icon="list_alt" title={t('No plans yet')}>
          <p>{t('A plan describes a training style. Runners see it once an admin approves it.')}</p>
          <a href={href.newPlan} className={btn.primary}>
            {t('Create your first plan')}
          </a>
        </EmptyState>
      ) : (
        <>
        <MainCard
          eyebrow={t('My plans')}
          value={data.plans.length}
          text={t('A plan describes a training style. Runners see it once an admin approves it.')}
          actions={
            <a href={href.newPlan} className={btn.primary}>
              <Icon name="add" className="text-base" /> {t('New plan')}
            </a>
          }
        />
        <Card className="divide-y divide-outline-variant/30">
          {data.plans.map((p) => (
            <a key={p.id} href={href.plan(p.id)} className="flex items-center gap-3 p-4 hover:bg-surface-container-low">
              <div className="min-w-0 flex-1">
                <p className="font-label font-semibold text-on-surface truncate">{p.style.name}</p>
                <p className="text-sm font-body text-on-surface-variant truncate">{p.style.pitch}</p>
              </div>
              <StatusPill plan={p} />
              {p.hidden && <Icon name="visibility_off" className="text-on-surface-variant" />}
              <span className="hidden sm:inline text-xs font-label text-on-surface-variant">{formatDate(p.updatedAt.slice(0, 10))}</span>
              <Icon name="chevron_right" className="text-on-surface-variant" />
            </a>
          ))}
        </Card>
        </>
      )}
    </Page>
  );
}
