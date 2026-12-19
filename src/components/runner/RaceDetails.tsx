import { useState } from 'react';
import { t } from '../../i18n/i18n';
import { formatOfficialDistance, officialDistances, type PublicRace } from '../../lib/raceCatalog';

const badgeStyles = {
  open: 'bg-emerald-100 text-emerald-950',
  sold_out: 'bg-rose-100 text-rose-950',
  closed: 'bg-surface text-on-surface',
  not_open: 'bg-surface text-on-surface',
};

function raceDateLabel(date: string, endDate?: string) {
  const format = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const start = new Date(`${date}T12:00:00Z`);
  return endDate && endDate > date ? format.formatRange(start, new Date(`${endDate}T12:00:00Z`)) : format.format(start);
}

export function RaceCardPhoto({ race }: { race: PublicRace }) {
  const [failed, setFailed] = useState(false);
  const photo = race.photoUrl;
  return <div className="relative aspect-[2/1] max-h-44 overflow-hidden bg-slate-950">
    {photo && !failed
      ? <img src={photo} alt="" className="absolute inset-0 h-full w-full object-cover"
          loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : <div aria-hidden="true" className="absolute inset-0 flex items-end overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-teal-900 p-4">
          <svg className="absolute inset-0 h-full w-full text-teal-200/30" viewBox="0 0 640 320"
            preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M288 360 526 122a91 91 0 0 1 129 129L544 362" />
            <path d="M260 360 512 108a111 111 0 0 1 157 157L572 362" />
            <path d="M232 360 498 94a131 131 0 0 1 185 185L600 362" />
            <path d="M204 360 484 80a151 151 0 0 1 213 213L628 362" />
          </svg>
          <span className="relative text-sm font-bold uppercase tracking-[0.3em] text-white/75">Runn</span>
        </div>}
    <time dateTime={race.date} className="absolute right-2 top-2 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-on-surface">
      {raceDateLabel(race.date, race.endDate)}
    </time>
  </div>;
}

export function RaceCardInfo({ race, links = false }: { race: PublicRace; links?: boolean }) {
  const labels = {
    open: t('Registration open'),
    sold_out: t('General entry sold out'),
    closed: t('Registration closed'),
    not_open: t('Registration not yet open'),
  };
  const entry = race.availability;
  const count = race.registrations;
  const status = entry && <span className={`rounded-full px-2 py-1 font-semibold ${badgeStyles[entry.status]}`}>{labels[entry.status]}</span>;
  const distances = officialDistances(race);
  return <div className="min-w-0 space-y-2 p-3 text-sm text-on-surface">
    <p className="min-w-0 font-semibold leading-tight [overflow-wrap:anywhere]">{race.name}</p>
    {race.provisionalDate && <p className="text-xs font-semibold text-on-surface-variant">
      {links && race.dateSourceUrl
        ? <a href={race.dateSourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{t('Provisional date')}</a>
        : t('Provisional date')}
    </p>}
    {race.place && <p className="text-on-surface-variant">{race.place}</p>}
    {!!distances.length && <div className="flex flex-wrap gap-1">{distances.map((m) =>
      <span key={m} className="rounded-full bg-surface-container-high px-2 py-1 text-xs">{formatOfficialDistance(m)}</span>)}</div>}
    {entry && <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {links ? <a href={entry.url} target="_blank" rel="noopener noreferrer" className="inline-flex underline">{status}</a> : status}
      <span className="text-on-surface-variant">{t('Checked {date}', { date: entry.checkedOn })}</span>
    </div>}
    {!entry && links && <p className="text-xs text-on-surface-variant">{t('Registration status not confirmed.')}</p>}
    {count && <p className="text-xs">
      {links ? <a href={count.url} target="_blank" rel="noopener noreferrer" className="underline">{t('Registered: {count} (checked {date})', { count: count.count.toLocaleString(), date: count.checkedOn })}</a>
        : t('Registered: {count} (checked {date})', { count: count.count.toLocaleString(), date: count.checkedOn })}
    </p>}
  </div>;
}

export function RaceDetails({ race, onManual }: { race: PublicRace; onManual: () => void }) {
  return <section className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container text-sm">
    <RaceCardPhoto key={race.photoUrl} race={race} />
    <RaceCardInfo race={race} links />
    <div className="flex flex-wrap gap-x-3 gap-y-1 px-3 pb-3">
      {race.officialUrl && race.officialUrl !== race.availability?.url && <a href={race.officialUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">{t('Official event page')}</a>}
      {race.photoUrl && race.photoSourceUrl && race.photoSourceUrl !== race.officialUrl &&
        <a href={race.photoSourceUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">{t('Cover source')}</a>}
      <button type="button" className="text-primary underline" onClick={onManual}>{t('Enter race details manually')}</button>
    </div>
  </section>;
}
