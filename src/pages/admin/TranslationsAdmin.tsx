// Admin → Translations: search any Lithuanian text in the app or in server messages and change it.
// Saved changes are used by everyone at once (the app loads them on start, the server on save).
import { useEffect, useMemo, useState } from 'react';
import { api, errorText } from '../../lib/api';
import { applyOverrides, DEFAULTS, loadOverrides, type Scope, type Value } from '../../i18n/overrides';
import { t } from '../../i18n/i18n';
import { Card, ErrorNote, Icon } from '../../components/ui';
import { btn, inputClass } from '../../components/styles';
import { loadTextPages, TEXT_PAGES, type TextPage } from './textPages';

type Overrides = Partial<Record<Scope, Record<string, Value>>>;
const PAGE = 60;
const asArray = (v: Value): string[] => (typeof v === 'string' ? [v] : [...v]);
const same = (a: Value | undefined, b: Value | undefined) => JSON.stringify(a) === JSON.stringify(b);

function Row({ scope, k, current, changed, onSaved }: { scope: Scope; k: string; current: Value; changed: boolean; onSaved: (o: Overrides) => void }) {
  const [draft, setDraft] = useState<string[]>(asArray(current));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => setDraft(asArray(current)), [current]);
  const plural = typeof current !== 'string';
  const dirty = !same(plural ? (draft as unknown as Value) : draft[0], current);

  const save = async (value: Value | null) => {
    setBusy(true);
    setError(undefined);
    try {
      onSaved(await api<Overrides>('/api/admin/translations', { method: 'PUT', json: { scope, key: k, value } }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="grid gap-2 py-3 md:grid-cols-[1fr_1.3fr_auto] md:items-start">
      <div className="min-w-0">
        <p className="text-sm font-body text-on-surface-variant break-words">{k}</p>
        {changed && <span className="mt-1 inline-block rounded-full bg-primary-fixed px-2 py-0.5 text-[11px] font-label text-on-primary-fixed">{t('Changed')}</span>}
      </div>
      <div className="space-y-1.5">
        {draft.map((v, i) => (
          <div key={i}>
            {plural && <span className="text-[11px] font-label text-on-surface-variant">{[t('1, 21, 31…'), t('2–9, 22…'), t('0, 10–20…')][i]}</span>}
            <textarea
              className={`${inputClass} min-h-[2.5rem] text-sm`}
              rows={Math.min(4, Math.ceil(v.length / 60) || 1)}
              value={v}
              onChange={(e) => setDraft(draft.map((d, j) => (j === i ? e.target.value : d)))}
            />
          </div>
        ))}
        <ErrorNote message={error} />
      </div>
      <div className="flex gap-2 md:flex-col">
        <button type="button" className={btn.primary} disabled={!dirty || busy} onClick={() => void save(plural ? (draft as unknown as Value) : draft[0])}>
          {t('Save')}
        </button>
        {changed && (
          <button type="button" className={btn.ghost} disabled={busy} onClick={() => void save(null)} title={t('Back to the built-in text')}>
            <Icon name="undo" className="text-base" /> {t('Reset')}
          </button>
        )}
      </div>
    </li>
  );
}

export function TranslationsAdmin() {
  const [scope, setScope] = useState<Scope>('app');
  const [query, setQuery] = useState('');
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [overrides, setOverrides] = useState<Overrides | null>(null);
  const [page, setPage] = useState<TextPage | 'all'>('all');
  const [pages, setPages] = useState<Map<string, Set<TextPage>> | null>(null);

  useEffect(() => {
    void loadOverrides().then(setOverrides);
    void loadTextPages(Object.keys(DEFAULTS.app)).then(setPages);
  }, []);
  // A text not found in any screen's code (built from parts, or only on the server) counts as shared.
  const pagesOf = (k: string) => pages?.get(k) ?? new Set<TextPage>(['shared']);
  const saved = (o: Overrides) => {
    applyOverrides(o); // the change shows in this browser right away
    setOverrides(o);
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const mine = overrides?.[scope] ?? {};
    return Object.entries(DEFAULTS[scope])
      .map(([k, def]) => ({ k, current: mine[k] ?? def, changed: k in mine }))
      .filter((r) => scope !== 'app' || page === 'all' || pagesOf(r.k).has(page))
      .filter((r) => (!onlyChanged || r.changed) && (!q || r.k.toLowerCase().includes(q) || asArray(r.current).some((v) => v.toLowerCase().includes(q))))
      // With a page chosen, texts used only on that page come first, shared words after.
      .sort((a, b) => (scope === 'app' && page !== 'all' ? Number(pagesOf(a.k).size > 1) - Number(pagesOf(b.k).size > 1) : 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overrides, scope, query, onlyChanged, page, pages]);

  const changedCount = Object.keys(overrides?.[scope] ?? {}).length;

  return (
    <Card className="p-6 space-y-4">
      <div>
        <h2 className="font-headline text-xl text-on-surface">{t('Translations')}</h2>
        <p className="text-sm font-body text-on-surface-variant">
          {t('Change any Lithuanian text. Keep {placeholders} like {n} or {name} as they are. Changes show for everyone straight away (others see them after reloading the page).')}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" className="inline-flex rounded-xl bg-surface-container p-1">
          {(['app', 'server'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={scope === s}
              onClick={() => {
                setScope(s);
                setShown(PAGE);
              }}
              className={`rounded-lg px-3 py-1.5 text-sm font-label font-semibold ${scope === s ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant'}`}
            >
              {s === 'app' ? t('App screens') : t('Server messages and plans')}
            </button>
          ))}
        </div>
        <input
          className={`${inputClass} max-w-sm`}
          type="search"
          placeholder={t('Search in English or Lithuanian')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShown(PAGE);
          }}
        />
        {scope === 'app' && (
          <select
            className={`${inputClass} max-w-xs`}
            aria-label={t('Page')}
            value={page}
            onChange={(e) => {
              setPage(e.target.value as TextPage | 'all');
              setShown(PAGE);
            }}
          >
            <option value="all">{t('All pages')}</option>
            {TEXT_PAGES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label()}
                {pages ? ` (${Object.keys(DEFAULTS.app).filter((k) => pagesOf(k).has(p.id)).length})` : ''}
              </option>
            ))}
          </select>
        )}
        <label className="inline-flex items-center gap-2 text-sm font-label text-on-surface">
          <input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} /> {t('Only changed ({n})', { n: changedCount })}
        </label>
      </div>
      <p className="text-xs font-label text-on-surface-variant">{t('{n} texts', { n: rows.length })}</p>
      {overrides === null ? null : (
        <ul className="divide-y divide-outline-variant/40">
          {rows.slice(0, shown).map((r) => (
            <Row key={`${scope}:${r.k}`} scope={scope} k={r.k} current={r.current} changed={r.changed} onSaved={saved} />
          ))}
        </ul>
      )}
      {rows.length > shown && (
        <button type="button" className={btn.secondary} onClick={() => setShown(shown + PAGE)}>
          {t('Show more')}
        </button>
      )}
    </Card>
  );
}
