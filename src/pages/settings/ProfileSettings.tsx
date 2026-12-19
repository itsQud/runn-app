import { useState, type FormEvent } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { errorText, type Units } from '../../lib/api';
import { canOpenAdaptiveCoach, defaultsToAdaptiveCoach } from '../../lib/adaptiveCoachEntry';
import { RunnTrainerSettings } from '../../components/runner/RunnTrainer';
import { PlanCatalog } from '../plans/PlanCatalog';
import { RunnerLevelCard } from '../../components/runner/RunnerLevelCard';
import { Card, CardTitle, ErrorNote, Field, Icon, Page, PageHeader } from '../../components/ui';
import { ThemeCard } from '../../components/ThemeCard';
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
    <Card className="p-4 sm:p-6">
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
          <div className="inline-flex max-w-full flex-wrap rounded-xl bg-surface-container p-1">
            {(['km', 'mi'] as const).map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={units === u}
                onClick={() => setUnits(u)}
                className={`min-h-11 px-4 py-1.5 rounded-lg text-sm font-label ${units === u ? 'bg-surface-container-lowest shadow-sm text-on-surface font-semibold' : 'text-on-surface-variant'}`}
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
          <button type="submit" className={`${btn.primary} min-h-11`} disabled={busy}>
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
    <div className="rounded-2xl border border-outline-variant/40 p-5 flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant flex items-center justify-center">
          <Icon name="sports" />
        </span>
        <div className="flex-1 min-w-0">
          <p className="font-label font-semibold text-on-surface">{coach ? coach.name : t('Personal trainer')}</p>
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
          className="flex gap-2"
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
    </div>
  );
}

export function CoachCard() {
  // With a personal trainer, the trainer writes the plan: no catalog choice to make.
  const me=useMe();
  const coachId = me.coachId;
  const adaptive=canOpenAdaptiveCoach(me);
  return (
    <Card className="p-6">
      <p className="mb-4 text-sm font-body text-on-surface-variant">{adaptive?t('The adaptive coach offers a private preview and does not change your calendar or a personal trainer’s plan.'):t('Train with a personal trainer, with the Runn trainer, or with both: the Runn trainer works next to your trainer as an extra.')}</p>
      <div id="runn-trainer" className="space-y-4">
        {adaptive && <a className={defaultsToAdaptiveCoach(me)?btn.primary:btn.secondary} href={href.adaptiveCoach}>{t('Adaptive coach')}</a>}
        {(!adaptive || me.runnTrainer?.active) && <RunnTrainerSettings />}
        {!coachId && !adaptive && <PlanCatalog />}
        <PersonalTrainer />
      </div>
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

/** Runner: the email after the daily update when the plan changes. */
function EmailUpdatesCard() {
  const me = useMe();
  const { updateMe } = useAuth();
  const [error, setError] = useState<string>();
  return (
    <Card className="p-6">
      <CardTitle>{t('Emails')}</CardTitle>
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          className="mt-1 h-5 w-5 accent-[var(--color-primary)]"
          checked={me.emailUpdates ?? true}
          onChange={(e) => {
            setError(undefined);
            void updateMe({ emailUpdates: e.target.checked }).catch((x: unknown) => setError(errorText(x)));
          }}
        />
        <span>
          <span className="block font-label font-semibold text-on-surface">{t('Email me when my plan changes')}</span>
          <span className="block text-sm font-body text-on-surface-variant">{t('Every morning Runn updates your data and plan. If the Runn trainer changes or suggests changing today’s session, you get a short email.')}</span>
        </span>
      </label>
      <ErrorNote message={error} />
    </Card>
  );
}

export function ProfileSettings() {
  const me = useMe();
  const showAppearance = useSection('settings.appearance');
  const showLevel = useSection('settings.level');
  return (
    <Page>
      <PageHeader eyebrow={t('Settings')} title={t('Profile')} />
      <SettingsTabs active="profile" />
      <div className="ritmas-profile-grid">
        <ProfileCard />
        <div className="grid min-w-0 content-start gap-4">
          {me.role === 'runner' && <EmailUpdatesCard />}
          {showAppearance && <ThemeCard />}
          {me.role === 'runner' && (
            <a href={href.welcome} className="flex items-center gap-3 min-w-0 min-h-14 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-4 text-sm font-label text-on-surface hover:bg-surface-container-low">
              <Icon name="quiz" className="text-xl text-primary" />
              <span className="flex-1">{t('Update my answers (level, goal, days)')}</span>
              <Icon name="chevron_right" className="text-lg text-on-surface-variant" />
            </a>
          )}
          {showLevel && me.role === 'runner' && <RunnerLevelCard />}
          {me.role !== 'runner' && <InviteCodeCard />}
        </div>
      </div>
    </Page>
  );
}

/** Settings → Trainer: personal trainer and the Runn trainer. */
export function CoachPage() {
  return (
    <Page>
      <PageHeader eyebrow={t('Settings')} title={t('How you get your training')} />
      <SettingsTabs active="coach" />
      <CoachCard />
    </Page>
  );
}
