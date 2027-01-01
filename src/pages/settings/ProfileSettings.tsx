import { useState, type FormEvent } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { api, errorText, type Units } from '../../lib/api';
import { PlanCatalog } from '../plans/PlanCatalog';
import { RunnerLevelCard } from '../../components/runner/RunnerLevelCard';
import { Card, CardTitle, ErrorNote, Field, Icon, MainCard, Page, PageHeader } from '../../components/ui';
import { href } from '../../router';
import { useSection } from '../../lib/sections';
import { btn, inputClass } from '../../components/styles';
import { SettingsTabs } from './SettingsTabs';
import { LeaveButton, LeaveConfirm } from '../../components/runner/LeaveConfirm';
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
    <Card className="card-pad">
      <CardTitle>{t('Your details')}</CardTitle>
      <form onSubmit={submit} className="grid items-start gap-x-6 gap-y-4 md:grid-cols-2">
        <Field label={t('Name')}>
          <input className={inputClass} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('Email')}>
          <input className={`${inputClass} opacity-70`} value={me.email} disabled />
        </Field>
        <fieldset>
          <legend className="text-sm font-label font-semibold text-on-surface mb-2">{t('Distance units')}</legend>
          <div className="ritmas-segment">
            {(['km', 'mi'] as const).map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={units === u}
                onClick={() => setUnits(u)}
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
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <ErrorNote message={error} />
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

function PersonalTrainer() {
  const { coach, joinCoach, leaveCoach } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [leaving, setLeaving] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      setCode('');
      setLeaving(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="card-pad flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <span className="w-11 h-11 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant flex items-center justify-center">
          <Icon name="sports" />
        </span>
        <div className="flex-1 basis-48 min-w-0">
          <h2 className="section-title">{coach ? coach.name : t('Personal trainer')}</h2>
          <p className="text-sm font-body text-on-surface-variant">
            {coach ? t('Your trainer manages your plan and goal and can see your activities and availability.') : t('Got an invite code from your trainer? They’ll write your plan and see your training.')}
          </p>
        </div>
        {coach && !leaving && <LeaveButton disabled={busy} onClick={() => setLeaving(true)} />}
      </div>
      {coach && leaving && (
        <LeaveConfirm
          title={t('Leave your personal trainer?')}
          points={[t('{name} no longer sees your training and can’t change your plan.', { name: coach.name }), t('Your planned workouts stay in your calendar.')]}
          busy={busy}
          onConfirm={() => void run(leaveCoach)}
          onCancel={() => setLeaving(false)}
        />
      )}
      {!coach && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => joinCoach(code));
          }}
          className="flex max-w-lg gap-2"
        >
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
        </form>
      )}
      <ErrorNote message={error} />
    </Card>
  );
}

/** Only for someone whose old subscription still renews in Stripe: the way to stop paying. */
function StillPayingNote() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const cancel = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ url?: string }>('/api/me/subscription/cancel', { method: 'POST' });
      if (r.url) window.location.href = r.url;
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <Card className="card-pad space-y-4">
      <p className="font-body text-on-surface">{t('Your subscription is no longer offered, but the monthly payment is still on.')}</p>
      <button type="button" className={btn.primary} disabled={busy} onClick={() => void cancel()}>
        {t('Cancel the payment')}
      </button>
      <ErrorNote message={error} />
    </Card>
  );
}

function InviteCodeCard() {
  const me = useMe();
  const { newInviteCode } = useAuth();
  const [busy, setBusy] = useState(false);
  return (
    <Card className="card-pad">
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
      <PageHeader eyebrow={t('Settings')} title={t('Profile')} />
      <SettingsTabs active="profile" />
      <MainCard
        eyebrow={me.role === 'runner' ? t('Runner') : t('Trainer')}
        title={me.name}
        text={me.email}
        actions={
          me.role === 'runner' && (
            <a href={href.welcome} className={btn.primary}>
              <Icon name="quiz" className="text-lg" /> {t('Update my answers (level, goal, days)')}
            </a>
          )
        }
      />
      <ProfileCard />
      {me.role !== 'runner' && <InviteCodeCard />}
    </Page>
  );
}

/** Settings → Running level. When the admin hides the card, an old link lands on the profile. */
export function LevelPage() {
  const showLevel = useSection('settings.level');
  if (!showLevel) return <ProfileSettings />;
  return (
    <Page>
      <PageHeader eyebrow={t('Settings')} title={t('Running level')} />
      <SettingsTabs active="level" />
      <RunnerLevelCard />
    </Page>
  );
}

/** Settings → Trainer: the plan catalog and the personal trainer. */
export function CoachPage() {
  const me = useMe();
  return (
    <Page>
      <PageHeader eyebrow={t('Settings')} title={t('How you get your training')} />
      <SettingsTabs active="coach" />
      {me.stillPaying && <StillPayingNote />}
      <PlanCatalog />
      <PersonalTrainer />
    </Page>
  );
}
