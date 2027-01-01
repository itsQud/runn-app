// The plan form: a training *style* (session mix, lengths, intensity, rhythm, progression, rules for
// missed sessions), never a schedule. Goal, distance and days come from each runner. A sample preview
// writes 4 weeks for a made-up test runner from the settings as they are in the form.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, errorText } from '../../lib/api';
import { useMe } from '../../auth/AuthContext';
import { href } from '../../router';
import { t } from '../../i18n/i18n';
import { ParticleOrb } from '../../components/ParticleOrb';
import { Card, ErrorNote, Field, Icon, Loading, Page, PageHeader } from '../../components/ui';
import { btn, hero, inputClass } from '../../components/styles';
import { levelLabel, mixTotal, SESSION_TYPES, sessionLabel, statusLabel, type Plan, type PlanStyle, type Preview, type SessionType } from '../../lib/plans';
import { formatDate, addDays } from '../../lib/format';

const LEVELS = ['beginner', 'recreational', 'intermediate', 'advanced'] as const;
type Level = (typeof LEVELS)[number];
const GOALS = ['none', '5k', '10k', 'half', 'marathon'] as const;
type Goal = (typeof GOALS)[number];
const goalLabel = (g: Goal) => ({ none: t('No goal'), '5k': '5 km', '10k': '10 km', half: t('Half marathon'), marathon: t('Marathon') })[g];
const WEEKDAYS = () => [t('Mon'), t('Tue'), t('Wed'), t('Thu'), t('Fri'), t('Sat'), t('Sun')];

interface TestRunner {
  level: Level;
  goal: Goal;
  weeksToRace: number;
  days: number[];
}
const PRESETS: { label: () => string; runner: TestRunner }[] = [
  { label: () => t('Beginner, no goal, 3 days'), runner: { level: 'beginner', goal: 'none', weeksToRace: 8, days: [1, 3, 6] } },
  { label: () => t('Recreational, 10 km in 12 weeks, 4 days'), runner: { level: 'recreational', goal: '10k', weeksToRace: 12, days: [1, 3, 5, 6] } },
  { label: () => t('Advanced, half marathon in 8 weeks, 5 days'), runner: { level: 'advanced', goal: 'half', weeksToRace: 8, days: [0, 1, 3, 4, 6] } },
];

function Section({ n, title, hint, children, main }: { n: number; title: string; hint?: string; children: ReactNode; main?: boolean }) {
  return (
    <Card className={main ? hero : 'card-pad space-y-4'}>
      <div>
        <h2 className="section-title flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-fixed text-sm font-label font-semibold text-primary">{n}</span>
          {title}
        </h2>
        {hint && <p className="mt-1 text-sm font-body text-on-surface-variant">{hint}</p>}
      </div>
      {children}
    </Card>
  );
}

function Slider({ label, value, min, max, unit = '', onChange }: { label: string; value: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-sm font-label text-on-surface-variant">
        {label}
        <span className="font-semibold text-on-surface tabular-nums">
          {value}
          {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[var(--color-primary)]" />
    </label>
  );
}

function Choice<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 rounded-full border px-4 py-1.5 text-sm font-label ${o.value === value ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant/60 text-on-surface hover:bg-surface-container-low'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Scales the mix to exactly 100%, keeping the proportions. */
function balance(mix: PlanStyle['mix']): PlanStyle['mix'] {
  const total = SESSION_TYPES.reduce((s, k) => s + mix[k], 0);
  if (!total) return { ...mix, easy: 100 };
  const out = Object.fromEntries(SESSION_TYPES.map((k) => [k, Math.round((mix[k] / total) * 100)])) as PlanStyle['mix'];
  const diff = 100 - SESSION_TYPES.reduce((s, k) => s + out[k], 0);
  const biggest = SESSION_TYPES.reduce((a, b) => (out[a] >= out[b] ? a : b));
  out[biggest] += diff;
  return out;
}

const KIND_TONE: Record<string, string> = {
  easy: 'bg-secondary-container/60',
  recovery: 'bg-secondary-container/40',
  long: 'bg-primary-fixed',
  tempo: 'bg-tertiary-fixed',
  intervals: 'bg-error-container/70',
  race: 'bg-primary text-on-primary',
};

export function PreviewGrid({ preview }: { preview: Preview }) {
  const byDate = new Map(preview.workouts.map((w) => [w.date, w]));
  const weeks = Array.from({ length: 4 }, (_, i) => addDays(preview.from, i * 7));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-separate border-spacing-1 text-xs font-body">
        <thead>
          <tr>
            <th className="w-20 text-left font-label text-on-surface-variant">{t('Week')}</th>
            {WEEKDAYS().map((d) => (
              <th key={d} className="text-left font-label text-on-surface-variant">
                {d}
              </th>
            ))}
            <th className="w-14 text-right font-label text-on-surface-variant">km</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((ws) => {
            const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
            const km = days.reduce((s, d) => s + (byDate.get(d)?.distanceM ?? 0), 0) / 1000;
            return (
              <tr key={ws}>
                <td className="align-top font-label text-on-surface-variant">{formatDate(ws, { day: 'numeric', month: 'short' })}</td>
                {days.map((d) => {
                  const w = byDate.get(d);
                  return (
                    <td key={d} className={`align-top rounded-md p-1.5 ${w ? (KIND_TONE[w.kind] ?? 'bg-surface-container') : 'bg-surface-container-low/60'}`} title={w?.notes}>
                      {w && (
                        <>
                          <p className="font-semibold leading-tight">{w.title}</p>
                          {w.distanceM ? <p className="tabular-nums opacity-80">{(w.distanceM / 1000).toFixed(1)} km</p> : null}
                        </>
                      )}
                    </td>
                  );
                })}
                <td className="align-top text-right font-semibold tabular-nums">{km ? km.toFixed(0) : '–'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PreviewPanel({ style }: { style: PlanStyle }) {
  const [runner, setRunner] = useState<TestRunner>(PRESETS[0].runner);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const generate = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ preview: Preview }>('/api/plans/preview', { method: 'POST', json: { style, runner } });
      setPreview(r.preview);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button key={p.label()} type="button" className={btn.secondary} onClick={() => setRunner(p.runner)}>
            {p.label()}
          </button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <p className="text-sm font-label font-semibold text-on-surface">{t('Level')}</p>
          <Choice value={runner.level} options={LEVELS.map((l) => ({ value: l, label: levelLabel(l) }))} onChange={(level) => setRunner({ ...runner, level })} />
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-label font-semibold text-on-surface">{t('Goal')}</p>
          <Choice value={runner.goal} options={GOALS.map((g) => ({ value: g, label: goalLabel(g) }))} onChange={(goal) => setRunner({ ...runner, goal })} />
          {runner.goal !== 'none' && (
            <label className="flex items-center gap-2 text-sm font-label text-on-surface-variant">
              {t('Race in')}
              <input type="number" min={1} max={30} className={`${inputClass} !w-20`} value={runner.weeksToRace} onChange={(e) => setRunner({ ...runner, weeksToRace: Number(e.target.value) })} />
              {t('weeks')}
            </label>
          )}
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-label font-semibold text-on-surface">{t('Available days')}</p>
          <div className="flex flex-wrap gap-1">
            {WEEKDAYS().map((d, i) => {
              const on = runner.days.includes(i);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setRunner({ ...runner, days: on ? runner.days.filter((x) => x !== i) : [...runner.days, i].sort() })}
                  className={`h-11 w-11 rounded-lg border text-sm font-label ${on ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant/60 text-on-surface'}`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <button type="button" className={btn.primary} disabled={busy || runner.days.length < 2} onClick={() => void generate()}>
        {busy ? <ParticleOrb size={16} /> : <Icon name="auto_awesome" className="text-base" />} {busy ? t('Writing 4 sample weeks…') : t('Show 4 sample weeks')}
      </button>
      <ErrorNote message={error} />
      {preview && (
        <div className="space-y-2">
          <PreviewGrid preview={preview} />
          <p className="text-xs font-body text-on-surface-variant">{t('Each preview is written fresh, so two runs won’t match exactly. The style should stay the same.')}</p>
        </div>
      )}
    </div>
  );
}

export function PlanEditor({ id }: { id: string | null }) {
  const me = useMe();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [style, setStyle] = useState<PlanStyle | null>(null);
  const [saved, setSaved] = useState<string>('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    const load = id ? api<{ plan: Plan }>(`/api/plans/${encodeURIComponent(id)}`).then((r) => (setPlan(r.plan), r.plan.style)) : api<{ style: PlanStyle }>('/api/plans/defaults').then((r) => r.style);
    load
      .then((s) => {
        setStyle(s);
        setSaved(JSON.stringify(s));
      })
      .catch((e) => setError(errorText(e)));
  }, [id]);

  const total = useMemo(() => (style ? mixTotal(style) : 0), [style]);
  if (!style) return <Page>{error ? <ErrorNote message={error} /> : <Loading large />}</Page>;

  const dirty = JSON.stringify(style) !== saved;
  const set = <K extends keyof PlanStyle>(k: K, v: PlanStyle[K]) => setStyle({ ...style, [k]: v });
  const setMix = (k: SessionType, v: number) => set('mix', { ...style.mix, [k]: v });
  const setLength = (k: SessionType, i: 0 | 1, v: number) => {
    const next: [number, number] = [...style.lengths[k]] as [number, number];
    next[i] = v;
    set('lengths', { ...style.lengths, [k]: next });
  };
  const setRule = (k: SessionType, patch: Partial<PlanStyle['rules'][SessionType]>) => set('rules', { ...style.rules, [k]: { ...style.rules[k], ...patch } });
  const setLongRun = (patch: Partial<PlanStyle['longRun']>) => set('longRun', { ...style.longRun, ...patch });
  const setPace = (patch: Partial<PlanStyle['pace']>) => set('pace', { ...style.pace, ...patch });
  const used = SESSION_TYPES.filter((k) => style.mix[k] > 0);

  const act = async (fn: () => Promise<Plan>) => {
    setBusy(true);
    setError(undefined);
    try {
      const p = await fn();
      setPlan(p);
      setStyle(p.style);
      setSaved(JSON.stringify(p.style));
      if (!id) window.location.hash = href.plan(p.id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    act(async () =>
      plan
        ? (await api<{ plan: Plan }>(`/api/plans/${plan.id}`, { method: 'PUT', json: { style } })).plan
        : (await api<{ plan: Plan }>('/api/plans', { method: 'POST', json: { style } })).plan,
    );
  const saveAnd = (path: string, json?: unknown) =>
    act(async () => {
      let p = plan;
      if (!p || dirty) p = plan ? (await api<{ plan: Plan }>(`/api/plans/${plan.id}`, { method: 'PUT', json: { style } })).plan : (await api<{ plan: Plan }>('/api/plans', { method: 'POST', json: { style } })).plan;
      return (await api<{ plan: Plan }>(path.replace(':id', p.id), { method: 'POST', json: json ?? {} })).plan;
    });

  return (
    <Page>
      <PageHeader
        eyebrow={t('Training plans')}
        title={style.name || t('New plan')}
        subtitle={t('Describe how someone trains. Goal, distance and days come from each runner.')}
        actions={
          <a href={href.plans} className={btn.ghost}>
            <Icon name="arrow_back" className="text-base" /> {t('My plans')}
          </a>
        }
      />

      <Section main n={1} title={t('Identity')}>
        {plan && (
          <div className="flex flex-wrap items-center gap-3 text-sm font-body text-on-surface-variant">
            <span className="rounded-full bg-primary px-3 py-1 font-label font-semibold text-on-primary">{statusLabel(plan.status)}</span>
            {plan.live && plan.status !== 'approved' && <span>{t('Runners still see the approved version until this one is approved.')}</span>}
            {plan.hidden && <span>{t('Hidden from the catalog.')}</span>}
            {plan.reviewNote && plan.status === 'rejected' && <p className="w-full text-error">{plan.reviewNote}</p>}
          </div>
        )}
        <Field label={t('Plan name')}>
        <input className={inputClass} maxLength={60} value={style.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label={t('Short description')}>
        <input className={inputClass} placeholder={t('One-line pitch, e.g. Short, sharp 15–20 minute sprint sessions')} maxLength={140} value={style.pitch} onChange={(e) => set('pitch', e.target.value)} />
        </Field>
        <Field label={t('Description runners see')}>
        <textarea className={inputClass} rows={3} maxLength={1500} value={style.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
        <Field label={t('Style tags')}>
        <input
          className={inputClass}
          placeholder={t('Style tags, separated by commas (Intervals, Long & easy, Mixed…)')}
          value={style.tags.join(', ')}
          onChange={(e) => set('tags', e.target.value.split(',').map((x) => x.trimStart()).slice(0, 5))}
        />
        </Field>
      </Section>

      <Section n={2} title={t('Session mix')} hint={t('What share of training goes to each type of session. Adds up to 100%.')}>
        <div className="grid gap-3 md:grid-cols-2">
          {SESSION_TYPES.map((k) => (
            <Slider key={k} label={sessionLabel(k)} value={style.mix[k]} min={0} max={100} unit="%" onChange={(v) => setMix(k, v)} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`text-sm font-label font-semibold tabular-nums ${total === 100 ? 'text-secondary' : 'text-error'}`}>
            {t('Total')}: {total}%
          </span>
          {total !== 100 && (
            <button type="button" className={btn.ghost} onClick={() => set('mix', balance(style.mix))}>
              <Icon name="balance" className="text-base" /> {t('Make it 100%')}
            </button>
          )}
        </div>
      </Section>

      <Section n={3} title={t('Session length')} hint={t('Typical duration of each session type, in minutes.')}>
        <div className="grid gap-2 md:grid-cols-2">
          {used.map((k) => (
            <div key={k} className="flex items-center gap-2 text-sm font-label">
              <span className="w-32 text-on-surface">{sessionLabel(k)}</span>
              <input type="number" min={5} max={300} className={`${inputClass} !w-20`} aria-label={t('Minimum minutes')} value={style.lengths[k][0]} onChange={(e) => setLength(k, 0, Number(e.target.value))} />
              <span className="text-on-surface-variant">–</span>
              <input type="number" min={5} max={300} className={`${inputClass} !w-20`} aria-label={t('Maximum minutes')} value={style.lengths[k][1]} onChange={(e) => setLength(k, 1, Number(e.target.value))} />
              <span className="text-on-surface-variant">{t('min')}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section n={4} title={t('Long run')} hint={t('Every runner’s weeks are checked against these limits. The runner’s level can make the long run shorter still.')}>
        <div className="grid gap-4 md:grid-cols-3">
          <Slider label={t('Largest share of the week')} value={style.longRun.sharePct} min={20} max={60} unit="%" onChange={(v) => setLongRun({ sharePct: v })} />
          <Slider label={t('Longer than the longest recent run, at most')} value={style.longRun.overLongestPct} min={0} max={50} unit="%" onChange={(v) => setLongRun({ overLongestPct: v })} />
          <Slider label={t('Longest run in this plan')} value={style.longRun.maxKm} min={5} max={42} unit=" km" onChange={(v) => setLongRun({ maxKm: v })} />
        </div>
      </Section>

      <Section n={5} title={t('Pace')} hint={t('Easy and long runs are never planned faster than this. Without enough recent runs no pace is shown.')}>
        <Choice
          value={style.pace.source}
          options={[
            { value: 'form', label: t('From the runner’s current form') },
            { value: 'goal', label: t('From the goal time') },
          ]}
          onChange={(v) => setPace({ source: v })}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <Slider label={t('Easy runs slower than marathon pace')} value={style.pace.easySlowerS} min={0} max={150} unit=" s/km" onChange={(v) => setPace({ easySlowerS: v })} />
          <Slider label={t('Long runs slower than marathon pace')} value={style.pace.longSlowerS} min={0} max={150} unit=" s/km" onChange={(v) => setPace({ longSlowerS: v })} />
        </div>
      </Section>

      <Section n={6} title={t('Intensity')}>
        <div className="grid gap-4 md:grid-cols-2">
          <Slider label={t('Overall intensity (1–5)')} value={style.intensity} min={1} max={5} onChange={(v) => set('intensity', v)} />
          <Slider label={t('Time in easy zones')} value={style.easySharePct} min={0} max={100} unit="%" onChange={(v) => set('easySharePct', v)} />
        </div>
      </Section>

      <Section n={7} title={t('Rhythm')}>
        <Choice
          value={style.rhythm}
          options={[
            { value: 'steady', label: t('Steady: days feel alike') },
            { value: 'polarized', label: t('Polarized: hard and easy alternate') },
          ]}
          onChange={(v) => set('rhythm', v)}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <Slider label={t('Hard days in a row (max)')} value={style.maxHardInRow} min={1} max={3} onChange={(v) => set('maxHardInRow', v)} />
          <div className="space-y-1.5">
            <p className="text-sm font-label text-on-surface-variant">{t('Rest days')}</p>
            <Choice
              value={style.restDays}
              options={[
                { value: 'fixed', label: t('Fixed weekdays') },
                { value: 'flexible', label: t('Flexible') },
              ]}
              onChange={(v) => set('restDays', v)}
            />
          </div>
        </div>
      </Section>

      <Section n={8} title={t('Progression')}>
        <Choice
          value={style.progression}
          options={[
            { value: 'steady', label: t('Build a little every week') },
            { value: 'step', label: t('Build, then hold') },
            { value: 'flat', label: t('Keep volume flat') },
          ]}
          onChange={(v) => set('progression', v)}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <Slider label={t('Lighter week every N weeks (0 = never)')} value={style.recoveryEvery} min={0} max={8} onChange={(v) => set('recoveryEvery', v)} />
          <Slider label={t('Taper before a race (weeks)')} value={style.taperWeeks} min={0} max={3} onChange={(v) => set('taperWeeks', v)} />
        </div>
      </Section>

      <Section n={9} title={t('Session priorities and missed sessions')} hint={t('Key sessions stay when a level allows fewer days; optional ones go first.')}>
        <div className="space-y-2">
          {used.map((k) => (
            <div key={k} className="flex flex-wrap items-center gap-2 text-sm font-label">
              <span className="w-32 text-on-surface">{sessionLabel(k)}</span>
              <Choice
                value={style.rules[k].priority}
                options={[
                  { value: 'key', label: t('Key') },
                  { value: 'optional', label: t('Optional') },
                ]}
                onChange={(v) => setRule(k, { priority: v })}
              />
              <span className="ml-2 text-on-surface-variant">{t('If missed')}</span>
              <Choice
                value={style.rules[k].ifMissed}
                options={[
                  { value: 'move', label: t('Move to next free day') },
                  { value: 'skip', label: t('Skip') },
                ]}
                onChange={(v) => setRule(k, { ifMissed: v })}
              />
            </div>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm font-label text-on-surface">
          <input type="checkbox" className="h-4 w-4 accent-[var(--color-primary)]" checked={style.allowHardBackToBack} onChange={(e) => set('allowHardBackToBack', e.target.checked)} />
          {t('Allow two hard days in a row')}
        </label>
      </Section>

      <Section n={10} title={t('Signature workouts')} hint={t('Optional. Your favourite sessions, e.g. 3 km WU + 6×800 m @ Z4 / 60 s + 3 km CD. Use zones, not heart rates.')}>
        <div className="space-y-2">
          {style.signature.map((s, i) => (
            <div key={i} className="flex gap-2">
              <input className={inputClass} maxLength={200} value={s} onChange={(e) => set('signature', style.signature.map((x, j) => (j === i ? e.target.value : x)))} />
              <button type="button" className={btn.ghost} aria-label={t('Remove')} onClick={() => set('signature', style.signature.filter((_, j) => j !== i))}>
                <Icon name="close" className="text-base" />
              </button>
            </div>
          ))}
          {style.signature.length < 10 && (
            <button type="button" className={btn.ghost} onClick={() => set('signature', [...style.signature, ''])}>
              <Icon name="add" className="text-base" /> {t('Add a workout')}
            </button>
          )}
        </div>
      </Section>

      <Section n={11} title={t('Notes for the AI')} hint={t('Anything the fields can’t say.')}>
        <textarea className={inputClass} rows={3} maxLength={500} value={style.aiNotes} onChange={(e) => set('aiNotes', e.target.value)} />
      </Section>

      <Section n={12} title={t('Sample preview')} hint={t('Pick a test runner and see 4 weeks written from the settings above.')}>
        <PreviewPanel style={style} />
      </Section>

      <ErrorNote message={error} />
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-2 border-t border-outline-variant/30 bg-surface/95 px-4 py-3 backdrop-blur">
        <button type="button" className={btn.secondary} disabled={busy || (!dirty && Boolean(plan))} onClick={() => void save()}>
          {busy ? t('Saving…') : t('Save draft')}
        </button>
        {(!plan || plan.status === 'draft' || plan.status === 'rejected' || dirty) && (
          <button type="button" className={btn.primary} disabled={busy || total !== 100} onClick={() => void saveAnd('/api/plans/:id/submit')}>
            <Icon name="send" className="text-base" /> {t('Submit for review')}
          </button>
        )}
        {me.isAdmin && plan && (plan.status !== 'approved' || dirty) && (
          <>
            <button type="button" className={btn.primary} disabled={busy || total !== 100} onClick={() => void saveAnd('/api/admin/plans/:id/approve')}>
              <Icon name="check" className="text-base" /> {t('Approve')}
            </button>
            {plan.status === 'pending' && (
              <>
                <input className={`${inputClass} !w-56`} placeholder={t('What to change (optional)')} value={note} onChange={(e) => setNote(e.target.value)} />
                <button type="button" className={btn.danger} disabled={busy} onClick={() => void saveAnd('/api/admin/plans/:id/reject', { note })}>
                  {t('Request changes')}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </Page>
  );
}
