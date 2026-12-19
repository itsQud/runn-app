export type RaceRegistrationStatus = 'open' | 'sold_out' | 'closed' | 'not_open';

export interface PublicRace {
  name: string;
  date: string;
  endDate?: string;
  provisionalDate?: boolean;
  dateSourceUrl?: string;
  place: string;
  source: string;
  aliases?: string[];
  distancesM?: number[];
  officialUrl?: string;
  imageUrl?: string;
  photoUrl?: string;
  photoSourceUrl?: string;
  availability?: { status: RaceRegistrationStatus; checkedOn: string; url: string };
  registrations?: { count: number; checkedOn: string; url: string };
}

export function officialDistances(race: PublicRace): number[] {
  return [...new Set((race.distancesM ?? []).filter((m) => Number.isSafeInteger(m) && m > 0))].sort((a, b) => a - b);
}

export function acceptsRaceDistance(race: PublicRace | undefined, metres: number): boolean {
  return Number.isFinite(metres) && metres >= 1000 && (!race || officialDistances(race).includes(metres));
}

export function formatOfficialDistance(metres: number): string {
  return metres < 1000 ? `${metres} m` : `${(metres / 1000).toLocaleString(undefined, { maximumFractionDigits: 3 })} km`;
}

function normalize(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function score(race: PublicRace, words: string[]) {
  const title = normalize(race.name);
  const names = [title, ...(race.aliases ?? []).map(normalize)];
  const all = [...names, normalize(race.place)];
  const match = (word: string, value: string) => value.split(' ').some((part) => part.startsWith(word));
  if (!words.every((word) => all.some((value) => match(word, value)))) return -1;
  const phrase = words.join(' ');
  return (words.length && names.includes(phrase) ? 100 : 0)
    + (words.length && names.some((name) => name.startsWith(phrase)) ? 20 : 0)
    + words.filter((word) => match(word, title)).length * 5
    + (['LBMA', 'Organizer', 'UTMB'].includes(race.source) ? 2 : 0);
}

export function searchRaces(races: PublicRace[], query: string, minDate: string, limit = 8): PublicRace[] {
  const words = normalize(query).split(' ').filter(Boolean);
  return races.filter((race) => race.date >= minDate)
    .map((race) => ({ race, score: score(race, words) }))
    .filter((match) => match.score >= 0)
    .sort((a, b) => b.score - a.score || a.race.date.localeCompare(b.race.date) || a.race.name.localeCompare(b.race.name))
    .slice(0, limit)
    .map(({ race }) => race);
}

let pending: Promise<PublicRace[]> | undefined;
export function getRaceCatalog() {
  pending ??= Promise.all([
    import('../data/race-calendar.json'), import('../data/race-availability.json'),
    import('../data/race-runsignup-open.json'), import('../data/race-photos.json'),
    import('../data/race-calendar-official.json'), import('../data/race-calendar-utmb.json'),
    import('../data/race-calendar-registration.json'), import('../data/race-calendar-federations.json'),
  ])
    .then(([{ default: items }, { default: details }, { default: rsu }, { default: photos }, { default: official }, { default: trail }, { default: signup }, { default: federations }]) => {
      const byEdition = new Map((details as Array<Pick<PublicRace, 'name' | 'date' | 'imageUrl' | 'officialUrl' | 'distancesM' | 'availability'>>)
        .map((detail) => [editionKey(detail), detail]));
      const photosByEdition = new Map((photos as Array<Pick<PublicRace, 'name' | 'date' | 'officialUrl' | 'photoUrl' | 'photoSourceUrl'>>)
        .map((photo) => [editionKey(photo), photo]));
      const openRaces = new Map(rsu.races.map((row) => [editionKey(row), row.url]));
      const combined: PublicRace[] = [
        ...official, ...trail, ...items, ...signup.map((race) => ({ ...race, source: 'RunSignup' })), ...federations,
      ];
      // Explicit aliases on organizer entries can identify the same-day federation spelling.
      // Never use fuzzy matching to merge different distances or neighboring editions.
      const superseded = new Set(official.flatMap((race) =>
        (race.aliases ?? []).map((name) => editionKey({ name, date: race.date }))));
      const curatedKeys = new Set(official.map(editionKey));
      const seen = new Set<string>();
      return combined.filter((race) => {
        const key = editionKey(race);
        if (seen.has(key) || (!curatedKeys.has(key) && superseded.has(key))) return false;
        seen.add(key);
        return true;
      }).map((race): PublicRace => {
        const key = editionKey(race);
        const providerUrl = openRaces.get(key);
        const availability = race.source === 'RunSignup' && providerUrl && 'officialUrl' in race && race.officialUrl === providerUrl
          ? { status: 'open' as const, checkedOn: rsu.checkedOn, url: providerUrl }
          : undefined;
        const curated = byEdition.get(key);
        const photo = photosByEdition.get(key);
        return {
          ...race, availability, ...curated,
          officialUrl: curated?.officialUrl ?? race.officialUrl ?? photo?.officialUrl,
          photoSourceUrl: curated?.imageUrl ? undefined : photo?.photoSourceUrl,
          photoUrl: curated?.imageUrl ?? photo?.photoUrl ?? race.photoUrl ?? (race.source === 'RunSignup' ? undefined : race.imageUrl),
        };
      });
    })
    .catch((error: unknown) => { pending = undefined; throw error; });
  return pending;
}

function editionKey(race: Pick<PublicRace, 'name' | 'date'>): string {
  return `${race.date}:${normalize(race.name)}`;
}
