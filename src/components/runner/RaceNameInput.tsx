import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { t } from '../../i18n/i18n';
import { getRaceCatalog, searchRaces, type PublicRace } from '../../lib/raceCatalog';

import { RaceCardInfo, RaceCardPhoto } from './RaceDetails';

interface Props {
  className: string;
  label: string;
  value: string;
  minDate: string;
  required?: boolean;
  onChange: (value: string) => void;
  onSelect: (race: PublicRace) => void;
}

export function RaceNameInput({ className, label, value, minDate, required, onChange, onSelect }: Props) {
  const inputId = useId();
  const listId = `${inputId}-races`;
  const helpId = `${inputId}-help`;
  const [catalog, setCatalog] = useState<PublicRace[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = useMemo(() => searchRaces(catalog, value, minDate), [catalog, value, minDate]);
  const shown = open && matches.length > 0;
  useEffect(() => {
    if (shown && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, listId, shown]);

  function openList() {
    setOpen(true);
    if (state !== 'idle' && state !== 'unavailable') return;
    setState('loading');
    void getRaceCatalog().then((items) => {
      setCatalog(items);
      setState('ready');
    }).catch(() => setState('unavailable'));
  }

  function select(race: PublicRace) {
    onSelect(race);
    setOpen(false);
    setActive(-1);
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setActive(-1);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      openList();
      setActive((previous) => matches.length ? (previous < 0 ? (direction > 0 ? 0 : matches.length - 1) : (previous + direction + matches.length) % matches.length) : -1);
    } else if (event.key === 'Enter' && shown && matches[active]) {
      event.preventDefault();
      select(matches[active]);
    }
  }

  return (
    <div>
      <label htmlFor={inputId} className="mb-1.5 block font-semibold text-on-surface">{label}</label>
      <input
        id={inputId}
        className={className}
        value={value}
        maxLength={100}
        autoComplete="off"
        required={required}
        placeholder={t('e.g. Vilnius Marathon')}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? listId : undefined}
        aria-activedescendant={shown && matches[active] ? `${listId}-${active}` : undefined}
        aria-describedby={helpId}
        onFocus={openList}
        onBlur={() => { setOpen(false); setActive(-1); }}
        onKeyDown={keyDown}
        onChange={(event) => {
          onChange(event.target.value);
          setActive(-1);
          openList();
        }}
      />
      <p className="mt-1 text-sm text-on-surface-variant" id={helpId} aria-live="polite">
        {open && state === 'loading' ? t('Loading races…') :
          open && state === 'unavailable' ? t('Race catalog is unavailable. You can type the name yourself.') :
            open && value.trim() && state === 'ready' && !matches.length ? t('No matching races. You can type the name yourself.') :
              t('Choose a listed race or type your own name.')}
      </p>
      {shown && (
        <ul id={listId} role="listbox" aria-label={t('Race suggestions')}
          className="mt-2 max-h-96 w-full overflow-y-auto overscroll-contain rounded-xl border border-outline-variant bg-surface sm:max-h-[28rem]">
          {matches.map((race, index) => (
            <li key={`${race.source}-${race.date}-${race.name}`} id={`${listId}-${index}`} role="option"
              aria-selected={active === index}
              className={`cursor-pointer p-2 text-on-surface ${active === index ? 'bg-primary-fixed' : 'hover:bg-surface-container'}`}
              onMouseDown={(event) => event.preventDefault()} onClick={() => select(race)}>
              <div className="overflow-hidden rounded-xl border border-outline-variant">
                <RaceCardPhoto key={race.photoUrl} race={race} />
                <RaceCardInfo race={race} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
