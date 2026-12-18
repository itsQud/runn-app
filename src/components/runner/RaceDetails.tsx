import { useState } from 'react';
import { t } from '../../i18n/i18n';
import { type PublicRace } from '../../lib/raceCatalog';

function RacePhoto({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? null : <img src={url} alt="" width={96} height={72}
    className="h-[72px] w-24 shrink-0 rounded-lg object-cover" loading="lazy"
    referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

export function RaceDetails({ race, onManual }: { race: PublicRace; onManual: () => void }) {
  const registration = race.registrations;
  return <section className="flex items-start gap-3 rounded-xl border border-outline-variant bg-surface-container p-3 text-sm">
    {race.imageUrl && <RacePhoto key={race.imageUrl} url={race.imageUrl} />}
    <div className="min-w-0 space-y-1">
      <p className="font-semibold [overflow-wrap:anywhere]">{race.name}</p>
      <p>{registration
        ? <a href={registration.url} target="_blank" rel="noopener noreferrer" className="underline">{t('Registered: {count} (checked {date})', { count: registration.count.toLocaleString(), date: registration.checkedOn })}</a>
        : t('Registration count not available.')}</p>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {race.officialUrl && <a href={race.officialUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">{t('Official event page')}</a>}
        <button type="button" className="text-primary underline" onClick={onManual}>{t('Enter race details manually')}</button>
      </div>
    </div>
  </section>;
}
