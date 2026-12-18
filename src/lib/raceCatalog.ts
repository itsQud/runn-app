export interface PublicRace {
  name: string;
  date: string;
  place: string;
  source: string;
  aliases?: string[];
  distancesM?: number[];
  officialUrl?: string;
  imageUrl?: string;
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
    + (race.source === 'LBMA' || race.source === 'Organizer' ? 2 : 0);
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
  pending ??= import('../data/race-calendar.json')
    .then(({ default: items }) => items)
    .catch((error: unknown) => { pending = undefined; throw error; });
  return pending;
}
