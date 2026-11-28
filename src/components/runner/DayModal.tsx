import { useState, type FormEvent } from 'react';
import { useMe } from '../../auth/AuthContext';
import { api, errorText, type CalendarDay, type WorkoutKind } from '../../lib/api';
import { formatDate, formatDistance, formatDuration, formatPace, KIND_META, metresToUnit, parsePace, unitLabel, unitToMetres } from '../../lib/format';
import { ErrorNote, Field, Icon, Modal } from '../ui';
import { btn, inputClass } from '../styles';
import { StatusIcon } from './status';
import { DAY_STATUS, typeIcon } from './statusMeta';

const KINDS: WorkoutKind[] = ['easy', 'recovery', 'long', 'tempo', 'intervals', 'race', 'rest'];
// Titles the app generates; when the type changes these follow it instead of sticking.
const AUTO_TITLES = new Set(['easy run', 'easy run (low day)', 'recovery run', 'long run', 'tempo run', 'intervals', 'race', 'race day', 'rest', '']);

interface Props {
  runnerId: string;
  day: CalendarDay;
  today: string;
  canEditPlan: boolean;
  canEditAvailability: boolean;
  onClose: () => void;
  onChanged: () => void;
}

export function DayModal({ runnerId, day, today, canEditPlan, canEditAvailability, onClose, onChanged }: Props) {
  const me = useMe();
  const u = me.units;
  const w = day.workout;
  const [editing, setEditing] = useState(canEditPlan && !w);
  const [kind, setKind] = useState<WorkoutKind>(w?.kind ?? 'easy');
  const [title, setTitle] = useState(w?.title ?? '');
  const [distance, setDistance] = useState(w?.distanceM ? metresToUnit(w.distanceM, u).toFixed(1).replace(/\.0$/, '') : '');
  const [minutes, setMinutes] = useState(w?.durationS ? String(Math.round(w.durationS / 60)) : '');
  const [pace, setPace] = useState(w?.paceSPerKm ? formatPace(w.paceSPerKm, u).split(' ')[0] : '');
  const [notes, setNotes] = useState(w?.notes ?? '');
  const [avStatus, setAvStatus] = useState<'normal' | 'low' | 'unavailable'>(day.availability?.status ?? 'normal');
  const [avNote, setAvNote] = useState(day.availability?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const isPast = day.date < today;

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      onChanged();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const saveWorkout = (e: FormEvent) => {
    e.preventDefault();
    const paceS = pace.trim() ? parsePace(pace, u) : null;
    if (pace.trim() && !paceS) return setError(`Write pace as m:ss per ${unitLabel(u)}, e.g. 5:30.`);
    void act(() =>
      api(`/api/runners/${runnerId}/workouts/${day.date}`, {
        method: 'PUT',
        json: {
          kind,
          title: title.trim(),
          distanceM: distance.trim() ? unitToMetres(Number(distance), u) : null,
          durationS: minutes.trim() ? Number(minutes) * 60 : null,
          paceSPerKm: paceS,
          notes: notes.trim(),
        },
      }),
    );
  };

  const saveAvailability = () =>
    act(() =>
      avStatus === 'normal'
        ? api(`/api/runners/${runnerId}/availability/${day.date}`, { method: 'DELETE' })
        : api(`/api/runners/${runnerId}/availability/${day.date}`, { method: 'PUT', json: { status: avStatus, note: avNote.trim() } }),
    );

  const workoutForm = (
    <form id="workout-form" onSubmit={saveWorkout} className="space-y-4">
      <fieldset>
        <legend className="text-sm font-label font-semibold text-on-surface mb-2">Workout type</legend>
        <div className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k);
                if (AUTO_TITLES.has(title.trim().toLowerCase())) setTitle('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-label font-semibold border transition-colors ${
                kind === k ? 'border-primary bg-primary-fixed text-on-primary-fixed-variant' : 'border-outline-variant/50 text-on-surface-variant hover:bg-surface-container-low'
              }`}
            >
              <Icon name={KIND_META[k].icon} className="text-sm" />
              {KIND_META[k].label}
            </button>
          ))}
        </div>
      </fieldset>
      <Field label="Title" hint="(optional)">
        <input className={inputClass} value={title} maxLength={80} placeholder={KIND_META[kind].label + (kind === 'rest' ? '' : ' run')} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      {kind !== 'rest' && (
        <div className="grid grid-cols-3 gap-3">
          <Field label={`Distance (${unitLabel(u)})`}>
            <input className={inputClass} inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value.replace(',', '.'))} placeholder="10" />
          </Field>
          <Field label="Time (min)">
            <input className={inputClass} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))} placeholder="50" />
          </Field>
          <Field label={`Pace (/${unitLabel(u)})`}>
            <input className={inputClass} value={pace} onChange={(e) => setPace(e.target.value)} placeholder="5:30" />
          </Field>
        </div>
      )}
      <Field label="Notes for the runner" hint="(optional)">
        <textarea className={`${inputClass} min-h-20`} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} placeholder="Warm up 2 km · 5 × 1 km at 4:30 · cool down" />
      </Field>
    </form>
  );

  return (
    <Modal
      title={formatDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}
      subtitle={day.status ? DAY_STATUS[day.status].label + (day.detail ? ` · ${day.detail}` : '') : day.date === today ? 'Today' : undefined}
      onClose={onClose}
      footer={
        editing ? (
          <>
            {w && (
              <button
                type="button"
                className={`${btn.danger} mr-auto`}
                disabled={busy}
                onClick={() => void act(() => api(`/api/runners/${runnerId}/workouts/${day.date}`, { method: 'DELETE' }))}
              >
                Remove
              </button>
            )}
            <button type="button" className={btn.secondary} onClick={() => (w ? setEditing(false) : onClose())}>
              Cancel
            </button>
            <button type="submit" form="workout-form" className={btn.primary} disabled={busy}>
              {busy ? 'Saving…' : 'Save workout'}
            </button>
          </>
        ) : undefined
      }
    >
      {/* Planned */}
      <section className="space-y-2">
        <h3 className="text-xs font-label font-semibold uppercase tracking-wider text-on-surface-variant">Planned</h3>
        {editing ? (
          workoutForm
        ) : w ? (
          <div className="rounded-xl bg-surface-container-low p-4 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className={`w-9 h-9 rounded-lg flex items-center justify-center ${KIND_META[w.kind].chip}`}>
                  <Icon name={KIND_META[w.kind].icon} className="text-lg" />
                </span>
                <div>
                  <p className="font-headline text-on-surface">{w.title}</p>
                  <p className="text-xs font-label text-on-surface-variant">
                    {[w.distanceM && formatDistance(w.distanceM, u), w.durationS && formatDuration(w.durationS), w.paceSPerKm && formatPace(w.paceSPerKm, u)]
                      .filter(Boolean)
                      .join(' · ') || KIND_META[w.kind].label}
                  </p>
                </div>
              </div>
              {canEditPlan && (
                <button type="button" className={btn.ghost} onClick={() => setEditing(true)}>
                  <Icon name="edit" className="text-base" /> Edit
                </button>
              )}
            </div>
            {w.notes && <p className="text-sm font-body text-on-surface-variant whitespace-pre-line">{w.notes}</p>}
          </div>
        ) : (
          <p className="text-sm font-body text-on-surface-variant">Nothing planned.</p>
        )}
      </section>

      {/* Actual */}
      {(isPast || day.date === today) && (
        <section className="space-y-2">
          <h3 className="text-xs font-label font-semibold uppercase tracking-wider text-on-surface-variant">Done</h3>
          {day.activities.length ? (
            <ul className="space-y-2">
              {day.activities.map((a) => (
                <li key={a.id} className="flex items-center gap-3 rounded-xl border border-outline-variant/30 p-3">
                  <Icon name={typeIcon(a.type)} className="text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="font-label font-semibold text-sm text-on-surface truncate">{a.name}</p>
                    <p className="text-xs font-label text-on-surface-variant">
                      {[a.type, a.distanceM && formatDistance(a.distanceM, u, 2), a.durationS && formatDuration(a.durationS), a.paceSPerKm && formatPace(a.paceSPerKm, u), a.avgHr && `${Math.round(a.avgHr)} bpm`]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm font-body text-on-surface-variant flex items-center gap-2">
              {day.status && <StatusIcon status={day.status} />} No activity recorded.
            </p>
          )}
        </section>
      )}

      {/* Availability */}
      <section className="space-y-2">
        <h3 className="text-xs font-label font-semibold uppercase tracking-wider text-on-surface-variant">Availability</h3>
        {canEditAvailability && !isPast ? (
          <div className="space-y-3">
            <div role="radiogroup" aria-label="How do you feel about this day?" className="grid grid-cols-3 gap-2">
              {(
                [
                  { v: 'normal', label: 'Can train', icon: 'check' },
                  { v: 'low', label: 'Low intensity', icon: 'battery_3_bar' },
                  { v: 'unavailable', label: 'Can’t train', icon: 'block' },
                ] as const
              ).map((o) => (
                <button
                  key={o.v}
                  type="button"
                  role="radio"
                  aria-checked={avStatus === o.v}
                  onClick={() => setAvStatus(o.v)}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-label font-semibold transition-colors ${
                    avStatus === o.v
                      ? o.v === 'unavailable'
                        ? 'border-error bg-error-container text-on-error-container'
                        : o.v === 'low'
                          ? 'border-[#8a5a00] bg-[#ffe7c2] text-[#5c3b00]'
                          : 'border-secondary bg-secondary-container text-on-secondary-container'
                      : 'border-outline-variant/50 text-on-surface-variant hover:bg-surface-container-low'
                  }`}
                >
                  <Icon name={o.icon} />
                  {o.label}
                </button>
              ))}
            </div>
            {avStatus !== 'normal' && (
              <Field label="Note for your trainer" hint="(optional)">
                <input className={inputClass} value={avNote} maxLength={300} onChange={(e) => setAvNote(e.target.value)} placeholder="e.g. Work trip, sore calf" />
              </Field>
            )}
            {(avStatus !== (day.availability?.status ?? 'normal') || avNote !== (day.availability?.note ?? '')) && (
              <button type="button" className={btn.primary} disabled={busy} onClick={() => void saveAvailability()}>
                {busy ? 'Saving…' : 'Save availability'}
              </button>
            )}
          </div>
        ) : day.availability ? (
          <p
            className={`text-sm font-label rounded-xl p-3 flex items-start gap-2 ${
              day.availability.status === 'unavailable' ? 'bg-error-container text-on-error-container' : 'bg-[#ffe7c2] text-[#5c3b00]'
            }`}
          >
            <Icon name={day.availability.status === 'unavailable' ? 'block' : 'battery_3_bar'} className="text-base" />
            <span>
              {day.availability.status === 'unavailable' ? 'Can’t train' : 'Asked for low intensity'}
              {day.availability.note ? ` · “${day.availability.note}”` : ''}
            </span>
          </p>
        ) : (
          <p className="text-sm font-body text-on-surface-variant">{canEditAvailability ? 'Past days can’t be changed.' : 'No availability notes.'}</p>
        )}
      </section>

      <ErrorNote message={error} />
    </Modal>
  );
}
