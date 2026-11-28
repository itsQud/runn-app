import { useState, type FormEvent } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { api, errorText, type Units } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { AiKeyForm } from '../../components/runner/AiCoach';
import { priceRange } from '../../components/runner/coachMeta';
import { Card, CardTitle, ErrorNote, Field, Icon, Page, PageHeader } from '../../components/ui';
import { btn, inputClass } from '../../components/styles';
import { SettingsTabs } from './SettingsTabs';
import { t } from '../../i18n/i18n';

function ProfileCard() {
  const me = useMe();
  const { updateMe } = useAuth();
  const [name, setName] = useState(me.name);
  const [units, setUnits] = useState<Units>(me.units);
  const [maxHr, setMaxHr] = useState(me.maxHr ? String(me.maxHr) : '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setSaved(false);
    try {
      await updateMe({ name: name.trim(), units, ...(me.role === 'runner' ? { maxHr: maxHr ? Number(maxHr) : null } : {}) });
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6">
      <CardTitle>{t('Profile')}</CardTitle>
      <form onSubmit={submit} className="space-y-4 max-w-lg">
        <Field label={t('Name')}>
          <input className={inputClass} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('Email')}>
          <input className={`${inputClass} opacity-70`} value={me.email} disabled />
        </Field>
        <fieldset>
          <legend className="text-sm font-label font-semibold text-on-surface mb-2">{t('Distance units')}</legend>
          <div className="inline-flex rounded-full bg-surface-container p-1">
            {(['km', 'mi'] as const).map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={units === u}
                onClick={() => setUnits(u)}
                className={`px-4 py-1.5 rounded-full text-sm font-label ${units === u ? 'bg-surface-container-lowest shadow-sm text-on-surface font-semibold' : 'text-on-surface-variant'}`}
              >
                {u === 'km' ? t('Kilometres') : t('Miles')}
              </button>
            ))}
          </div>
        </fieldset>
        {me.role === 'runner' && (
          <Field label={t('Max heart rate')} hint={t('(optional, bpm)')}>
            <input className={inputClass} inputMode="numeric" value={maxHr} onChange={(e) => setMaxHr(e.target.value.replace(/\D/g, ''))} placeholder={t('Found automatically from your runs')} />
            <span className="block text-xs font-body text-on-surface-variant">{t('Improves the fitness estimate. Leave empty to use the highest heart rate from your recent activities.')}</span>
          </Field>
        )}
        <ErrorNote message={error} />
        <div className="flex items-center gap-3">
          <button type="submit" className={btn.primary} disabled={busy}>
            {busy ? t('Saving…') : t('Save')}
          </button>
          {saved && (
            <span role="status" className="text-sm font-label text-secondary flex items-center gap-1">
              <Icon name="check" className="text-base" /> {t('Saved')}
            </span>
          )}
        </div>
      </form>
    </Card>
  );
}

function AiCoachSettings() {
  const { updateMe } = useAuth();
  const status = useApi<{ configured: boolean; source: 'app' | 'env' | null; aiPrice: { low: number; high: number } }>('/api/ai-coach/status');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [replacing, setReplacing] = useState(false);

  const turnOff = async () => {
    if (!window.confirm(t('Stop using the Runn coach? Your planned workouts stay in your calendar and you can edit them yourself.'))) return;
    setBusy(true);
    try {
      await updateMe({ aiCoach: false });
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  const removeKey = async () => {
    if (!window.confirm(t('Remove the Anthropic API key from this app? The AI coach stops working until a new key is added.'))) return;
    await api('/api/ai-coach/key', { method: 'DELETE' }).catch((err: unknown) => setError(errorText(err)));
    status.reload();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary to-primary-container text-on-primary flex items-center justify-center">
          <Icon name="sprint" />
        </span>
        <div className="flex-1">
          <p className="font-label font-semibold text-on-surface">{t('Runn coach is on')}</p>
          <p className="text-sm font-body text-on-surface-variant">{t('Ask for a new plan any time on the Today or Calendar page. It is built from your recent runs.')}</p>
        </div>
        <button type="button" className={btn.danger} disabled={busy} onClick={() => void turnOff()}>
          {t('Stop using Runn coach')}
        </button>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-outline-variant/40 p-5">
          <div className="flex items-center gap-2 mb-2">
            <Icon name="sprint" className="text-primary" />
            <p className="font-label font-semibold text-on-surface">{t('Simple Runn program')}</p>
            <span className="ml-auto whitespace-nowrap px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-label font-semibold">{t('Free · always on')}</span>
          </div>
          <p className="text-sm font-body text-on-surface-variant">
            {t('Built into Runn. Uses your last six weeks of volume, long runs, plan adherence and fitness to set the next weeks, with lighter weeks, a taper before races and paces from your current fitness. No account, no key, nothing leaves the app.')}
          </p>
        </div>
        <div className="rounded-2xl border border-outline-variant/40 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Icon name="neurology" className="text-primary" />
            <p className="font-label font-semibold text-on-surface">{t('AI coach')}</p>
            <span className="ml-auto whitespace-nowrap px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-[11px] font-label font-semibold">
              {t('Optional')}{status.data ? ` · ${t('~{price} a plan', { price: priceRange(status.data.aiPrice) })}` : ''}
            </span>
          </div>
          <p className="text-sm font-body text-on-surface-variant">{t('Claude reads the same data plus your notes and writes a more personal plan. Needs your own Anthropic account with billing.')}</p>
      {status.data && (status.data.configured && !replacing ? (
        <div className="rounded-xl bg-surface-container-low p-4 flex flex-wrap items-center gap-3">
          <Icon name="key" className="text-secondary" />
          <p className="flex-1 text-sm font-body text-on-surface">
            {status.data.source === 'env' ? t('Using the Anthropic API key from the server’s environment.') : t('Anthropic API key saved.')}
          </p>
          {status.data.source === 'app' && (
            <>
              <button type="button" className={btn.ghost} onClick={() => setReplacing(true)}>
                {t('Replace key')}
              </button>
              <button type="button" className={btn.ghost} onClick={() => void removeKey()}>
                {t('Remove')}
              </button>
            </>
          )}
        </div>
      ) : (
        <AiKeyForm
          price={status.data.aiPrice}
          onSaved={() => {
            setReplacing(false);
            status.reload();
          }}
        />
      ))}
        </div>
      </div>
      <ErrorNote message={error} />
    </div>
  );
}

function CoachCard() {
  const me = useMe();
  const { coach, joinCoach, leaveCoach, updateMe } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      setCode('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6">
      <CardTitle>{t('Coach')}</CardTitle>
      {coach ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <span className="w-12 h-12 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant flex items-center justify-center">
            <Icon name="sports" />
          </span>
          <div className="flex-1">
            <p className="font-label font-semibold text-on-surface">{coach.name}</p>
            <p className="text-sm font-body text-on-surface-variant">{t('Your trainer manages your plan and goal and can see your activities and availability.')}</p>
          </div>
          <button
            type="button"
            className={btn.danger}
            disabled={busy}
            onClick={() => window.confirm(t('Stop training with {name}? Your planned workouts stay in your calendar.', { name: coach.name })) && void run(leaveCoach)}
          >
            {t('Leave trainer')}
          </button>
        </div>
      ) : me.aiCoach ? (
        <AiCoachSettings />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => joinCoach(code));
            }}
            className="rounded-2xl border border-outline-variant/40 p-5 space-y-3 flex flex-col"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant flex items-center justify-center">
                <Icon name="sports" />
              </span>
              <p className="font-label font-semibold text-on-surface">{t('Human trainer')}</p>
            </div>
            <p className="text-sm font-body text-on-surface-variant flex-1">{t('Got an invite code from your trainer? They’ll manage your plan and see your training.')}</p>
            <div className="flex gap-2">
              <input
                className={`${inputClass} uppercase tracking-[0.2em] font-headline`}
                aria-label={t('Invite code')}
                placeholder="ABCD-EFGH"
                maxLength={9}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
              <button type="submit" className={btn.primary} disabled={busy || code.replace('-', '').length < 8}>
                {busy ? t('Joining…') : t('Join')}
              </button>
            </div>
          </form>
          <div className="rounded-2xl border border-primary/30 bg-primary-fixed/20 p-5 space-y-3 flex flex-col">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-primary to-tertiary-container text-on-primary flex items-center justify-center">
                <Icon name="sprint" />
              </span>
              <p className="font-label font-semibold text-on-surface">{t('Runn coach')}</p>
            </div>
            <p className="text-sm font-body text-on-surface-variant flex-1">
              {t('No trainer? Runn writes your plan from your recent runs, fitness and goal. The Simple Runn program is free; an AI coach is optional.')}
            </p>
            <button type="button" className={btn.primary} disabled={busy} onClick={() => void run(() => updateMe({ aiCoach: true }))}>
              <Icon name="auto_awesome" className="text-base" /> {t('Use Runn coach')}
            </button>
          </div>
          <p className="md:col-span-2 text-xs font-body text-on-surface-variant">{t('Or skip both and build and edit your own plan in the calendar.')}</p>
        </div>
      )}
      <ErrorNote message={error} />
    </Card>
  );
}

function InviteCodeCard() {
  const me = useMe();
  const { newInviteCode } = useAuth();
  const [busy, setBusy] = useState(false);
  return (
    <Card className="p-6">
      <CardTitle>{t('Invite code')}</CardTitle>
      <p className="text-sm font-body text-on-surface-variant mb-4">{t('Runners enter this code in their settings to join your roster.')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <code className="px-4 py-2 rounded-lg bg-surface-container-low font-headline text-xl tracking-[0.25em] text-on-surface">{me.inviteCode}</code>
        <button type="button" className={btn.secondary} onClick={() => void navigator.clipboard.writeText(me.inviteCode ?? '')}>
          <Icon name="content_copy" className="text-base" /> {t('Copy')}
        </button>
        <button
          type="button"
          className={btn.ghost}
          disabled={busy}
          onClick={async () => {
            if (!window.confirm(t('Make a new code? The old one stops working; runners already on your roster stay.'))) return;
            setBusy(true);
            await newInviteCode().finally(() => setBusy(false));
          }}
        >
          <Icon name="refresh" className="text-base" /> {t('New code')}
        </button>
      </div>
    </Card>
  );
}

export function ProfileSettings() {
  const me = useMe();
  return (
    <Page>
      <PageHeader eyebrow={t('Settings')} title={me.role === 'runner' ? t('Profile & coach') : t('Profile')} />
      <SettingsTabs active="profile" />
      <ProfileCard />
      {me.role === 'runner' ? <CoachCard /> : <InviteCodeCard />}
    </Page>
  );
}
