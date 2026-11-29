// Sleep and recovery from the watch: this morning compared with the runner's own normal, the last
// two weeks of sleep, and (for the runner) a one-tap way to make a hard day easy.
import { useState } from 'react';
import { api, errorText, type Readiness, type ReadinessLevel, type WellnessDay, type WellnessOverview } from '../../lib/api';
import { formatDate, todayIso } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { num, t } from '../../i18n/i18n';
import { Card, CardTitle, ErrorNote, Icon } from '../ui';
import { btn, SERIES } from '../styles';

const LEVEL: Record<ReadinessLevel, { label: () => string; icon: string; chip: string }> = {
  good: { label: () => t('Recovered'), icon: 'check_circle', chip: 'bg-secondary-container text-on-secondary-container' },
  fair: { label: () => t('A bit tired'), icon: 'info', chip: 'bg-[#ffefd1] text-[#6b3d00]' },
  poor: { label: () => t('Not recovered'), icon: 'warning', chip: 'bg-error-container text-on-error-container' },
};

const fmtSleep = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return m === 60 ? t('{h} h', { h: h + 1 }) : m ? t('{h} h {m} min', { h, m }) : t('{h} h', { h });
};

function Stat({ icon, label, value, note, off }: { icon: string; label: string; value: string; note?: string; off?: boolean }) {
  return (
    <div className="rounded-xl bg-surface-container-low p-3 min-w-0">
      <p className="flex items-center gap-1 text-xs font-label text-on-surface-variant">
        <Icon name={icon} className="text-sm" /> {label}
      </p>
      <p className="mt-1 font-headline text-xl text-on-surface tabular-nums">
        {value}
        {off && <Icon name="error" filled className="ml-1 text-base text-[#8a4b00] align-middle" />}
      </p>
      {note && <p className="text-[11px] font-label text-on-surface-variant">{note}</p>}
    </div>
  );
}

/** Hours slept, one bar per night, with a hover readout. */
function SleepBars({ days }: { days: WellnessDay[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const nights = days.filter((d) => d.sleepS != null);
  if (nights.length < 3) return null;
  const W = 280;
  const H = 64;
  const max = 10 * 3600;
  const bw = W / nights.length;
  const shown = hover != null ? nights[hover] : nights[nights.length - 1];
  return (
    <figure className="mt-4">
      <figcaption className="flex items-baseline justify-between text-xs font-label text-on-surface-variant">
        <span>{t('Sleep, last {n} nights', { n: nights.length })}</span>
        <span className="tabular-nums">
          {formatDate(shown.date, { month: 'long', day: 'numeric' })}: <span className="font-semibold text-on-surface">{fmtSleep(shown.sleepS!)}</span>
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + 2}`} className="mt-2 w-full" role="img" aria-label={t('Sleep, last {n} nights', { n: nights.length })} onPointerLeave={() => setHover(null)}>
        {/* 7 h reference */}
        <line x1={0} x2={W} y1={H - (7 * 3600 * H) / max} y2={H - (7 * 3600 * H) / max} stroke="#c3c6d6" strokeDasharray="3 3" strokeWidth={1} />
        {nights.map((d, i) => {
          const h = (Math.min(d.sleepS!, max) / max) * H;
          const last = i === nights.length - 1;
          return (
            <g key={d.date} onPointerEnter={() => setHover(i)}>
              <rect x={i * bw} y={0} width={bw} height={H} fill="transparent" />
              <rect x={i * bw + 2} y={H - h} width={Math.max(2, bw - 4)} height={h} rx={3} fill={SERIES.actual} opacity={hover === i || (hover == null && last) ? 1 : 0.45} />
            </g>
          );
        })}
      </svg>
      <p className="mt-1 text-[11px] font-label text-on-surface-variant">{t('Dashed line: 7 hours')}</p>
    </figure>
  );
}

function Stats({ r }: { r: Readiness }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <Stat
        icon="bedtime"
        label={t('Sleep')}
        value={r.sleepS != null ? fmtSleep(r.sleepS) : '–'}
        note={r.sleepScore != null ? t('score {v}', { v: Math.round(r.sleepScore) }) : undefined}
        off={r.sleepS != null && r.sleepS < 6 * 3600}
      />
      <Stat
        icon="favorite"
        label={t('Resting heart rate')}
        value={r.restingHr != null ? `${Math.round(r.restingHr)}` : '–'}
        note={r.restingHrNormal != null ? t('normally {v}', { v: Math.round(r.restingHrNormal) }) : t('bpm')}
        off={r.restingHr != null && r.restingHrNormal != null && r.restingHr >= r.restingHrNormal + 5}
      />
      <Stat
        icon="monitor_heart"
        label="HRV"
        value={r.hrvMs != null ? `${Math.round(r.hrvMs)} ms` : '–'}
        note={r.hrvNormal ? t('normally {low}–{high}', { low: Math.round(r.hrvNormal[0]), high: Math.round(r.hrvNormal[1]) }) : undefined}
        off={r.hrvMs != null && r.hrvNormal != null && r.hrvMs < r.hrvNormal[0]}
      />
      <Stat icon="battery_3_bar" label="Body Battery" value={r.bodyBattery != null ? num(r.bodyBattery) : '–'} note={t('of 100')} off={r.bodyBattery != null && r.bodyBattery < 35} />
    </div>
  );
}

export function RecoveryCard({
  runnerId,
  self,
  hardToday,
  todayFlagged,
  onChanged,
}: {
  runnerId: string;
  /** The runner looking at their own data (can make today easier). */
  self: boolean;
  /** Title of today's planned hard session, if any. */
  hardToday?: string | null;
  todayFlagged?: boolean;
  onChanged?: () => void;
}) {
  const { data } = useApi<WellnessOverview>(`/api/runners/${runnerId}/wellness`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!data) return null;
  const r = data.readiness;

  if (!r) {
    // Nothing from this morning: say why, briefly (runner only; trainers don't need the nudge).
    if (!self) return null;
    return (
      <Card className="p-5 flex items-center gap-4">
        <Icon name="bedtime" className="text-3xl text-on-surface-variant" />
        <div className="flex-1">
          <p className="font-headline text-on-surface">{t('Sleep and recovery')}</p>
          <p className="text-sm font-body text-on-surface-variant">
            {data.garminConnected ? t('No sleep data from last night yet. Wear your watch to bed and sync in the morning.') : t('Connect Garmin and Runn will take your sleep, resting heart rate and HRV into account.')}
          </p>
        </div>
        {!data.garminConnected && (
          <a href={href.dataSources} className={btn.secondary}>
            {t('Connect')}
          </a>
        )}
      </Card>
    );
  }

  const lvl = LEVEL[r.level];
  const makeEasy = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/runners/${runnerId}/availability/${todayIso()}`, { method: 'PUT', json: { status: 'low', note: t('Watch shows I am not recovered') } });
      onChanged?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6">
      <CardTitle
        action={
          <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-label font-semibold ${lvl.chip}`}>
            <Icon name={lvl.icon} className="text-sm" filled /> {lvl.label()}
          </span>
        }
      >
        {t('Sleep and recovery')}
      </CardTitle>
      <Stats r={r} />
      {r.reasons.length > 0 && (
        <div className="mt-4 rounded-xl bg-[#fff6e5] p-4">
          <ul className="space-y-1 text-sm font-body text-[#5c3b00]">
            {r.reasons.map((x) => (
              <li key={x} className="flex gap-2">
                <Icon name="arrow_right" className="text-base" /> {x}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs font-label text-[#6b4a10]">
            {self ? t('Your trainer sees this too, and the next plan from Runn starts easier.') : t('The runner sees this too. Consider an easier day.')}
          </p>
          {self && hardToday && !todayFlagged && (
            <button type="button" className={`${btn.primary} mt-3`} disabled={busy} onClick={() => void makeEasy()}>
              <Icon name="battery_3_bar" className="text-base" /> {t('Make today easy instead of “{title}”', { title: hardToday })}
            </button>
          )}
          <ErrorNote message={error ?? undefined} />
        </div>
      )}
      <SleepBars days={data.days} />
      <p className="mt-2 text-[11px] font-label text-on-surface-variant">
        {t('From Garmin, morning of {date}. Compared with the last four weeks.', { date: formatDate(r.date, { month: 'long', day: 'numeric' }) })}
      </p>
    </Card>
  );
}
