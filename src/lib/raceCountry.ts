import type { PublicRace } from './raceCatalog';

/** Race filter default. */
export const DEFAULT_RACE_COUNTRY = 'LT';

// The calendars only publish a free-text place, usually ending with the country name.
// Keys are ISO 3166-1 codes; values are the spellings used at the end of a place.
const SPELLINGS: Record<string, string[]> = {
  AD: ['Andorra'], AE: ['United Arab Emirates', 'UAE'], AO: ['Angola'], AQ: ['Antarctica'],
  AR: ['Argentina', 'Patagonia Argentina'], AT: ['Austria'], AU: ['Australia', 'New South Wales'], AW: ['Aruba'],
  BD: ['Bangladesh'], BE: ['Belgium'], BG: ['Bulgaria'], BR: ['Brazil'], BW: ['Botswana'],
  CA: ['Canada'], CD: ['Democratic Republic of Congo'], CH: ['Switzerland'], CL: ['Chile'], CN: ['China'],
  CO: ['Colombia'], CR: ['Costa Rica'], CW: ['Curaçao', 'Curacao'], CY: ['Cyprus'], CZ: ['Czechia', 'Czech Republic'],
  DE: ['Germany'], DK: ['Denmark'], DZ: ['Algeria'], EC: ['Ecuador'], EE: ['Estonia'], EG: ['Egypt'],
  ES: ['Spain'], ET: ['Ethiopia'], FI: ['Finland'], FK: ['Falkland Islands'], FO: ['Faroe Islands'], FR: ['France'],
  GB: ['United Kingdom', 'UK', 'Great Britain', 'England', 'Scotland', 'Wales', 'North Wales', 'Northern Ireland'],
  GR: ['Greece'], HR: ['Croatia', 'Istria'], HU: ['Hungary'], ID: ['Indonesia'], IE: ['Ireland'], IL: ['Israel'],
  IN: ['India'], IS: ['Iceland'], IT: ['Italy'], JM: ['Jamaica'], JO: ['Jordan'], JP: ['Japan'], KE: ['Kenya'],
  KH: ['Cambodia'], KR: ['Korea', 'South Korea'], KY: ['Cayman Islands'], KZ: ['Kazakhstan'], LA: ['Laos'],
  LB: ['Lebanon'], LK: ['Sri Lanka'], LT: ['Lithuania', 'Lietuva'], LV: ['Latvia'], MA: ['Morocco'], MD: ['Moldova'],
  ME: ['Montenegro'], MG: ['Madagascar'], MK: ['North Macedonia'], MP: ['Northern Mariana Islands'], MT: ['Malta'],
  MV: ['Maldives'], MX: ['Mexico'], MY: ['Malaysia', 'Perak'], NL: ['Netherlands'], NO: ['Norway'], NP: ['Nepal'],
  NZ: ['New Zealand'], OM: ['Oman'], PA: ['Panama'], PE: ['Peru'], PH: ['Philippines'], PK: ['Pakistan'],
  PL: ['Poland'], PT: ['Portugal', 'Madeira'], PY: ['Paraguay'], QA: ['Qatar'], RO: ['Romania'], RS: ['Serbia'],
  RU: ['Russia'], RW: ['Rwanda'], SA: ['Saudi Arabia'], SE: ['Sweden'], SI: ['Slovenia'], SK: ['Slovakia'],
  TH: ['Thailand'], TJ: ['Tajikistan'], TN: ['Tunisia'], TR: ['Türkiye', 'Turkey'], TT: ['Trinidad and Tobago'],
  TW: ['Taiwan', 'Chinese Taipei', 'Republic of China'], TZ: ['Tanzania'], UA: ['Ukraine'],
  US: ['United States', 'United States of America', 'US', 'USA', 'California', 'Colorado', 'Texas', 'Utah', 'PA', 'UT', 'VA'],
  UZ: ['Uzbekistan'], VE: ['Venezuela'], VN: ['Vietnam'], ZA: ['South Africa', 'Republic of South Africa'], ZW: ['Zimbabwe'],
};

// Places published without any country, matched in full.
const PLACES: Record<string, string[]> = {
  AD: ['Ordino'], AE: ["25º47'9.808, 55º57'56.3148"], AT: ['Fuschl am see', 'Neustift im Stubaital', 'Paznaun', 'Fieberbrunn'],
  BR: ['Paraty'], CA: ['Creekside Plaza'], CH: ['Verbier', 'Grindelwald', 'Crans Montana'], CN: ['Deqing'],
  DE: ['Garmisch-Partenkirchen', 'Ottoplatz, Köln-Deutz'], EC: ['Quito'],
  ES: ['Puerto de La Cruz - Tenerife', "Vielha - Val d'Aran"],
  FR: ['Malaucène', 'Obernai', 'Le Puy en Velay', 'Corte', 'Chamonix Mont-Blanc', 'Granville'],
  GB: ['Loch Ness', 'Stadium Way, MK1 1ST'], ID: ['Samosir, Lake Toba'], IE: ['Fitzwilliam Square, Dublin'],
  IT: ['Radda in Chianti', "Cortina d'Ampezzo", 'Gressoney Saint Jean'], JO: ['[31.721378,35.589056]'],
  JP: ['Hiroshima', 'Yamanaka Onsen, Yamanaka-za', 'Kansai International Airport KIX'], LT: ['Vilnius', 'Kaunas'],
  MX: ['Puerto Vallarta', '[22.1401987,-101.0029256]'], PL: ['Szczawnica'], PT: ['Seia'], RO: ['Câmpulung Moldovenesc'],
  SE: ['Mölle', 'Lidingövägen, Stockholm'], SI: ['Kranjska Gora'], TH: ['Betong'], TR: ['Ayder Village'], TW: ['Kenting'],
  US: ['Chattanooga Tennessee'], ZA: ['George'],
};

const invert = (table: Record<string, string[]>) =>
  new Map(Object.entries(table).flatMap(([code, names]) => names.map((name) => [name.toLowerCase(), code] as const)));
const bySpelling = invert(SPELLINGS);
const byPlace = invert(PLACES);

/** ISO country code of a race, or undefined when its place does not identify one (e.g. the North Pole). */
export function raceCountry(race: Pick<PublicRace, 'place' | 'source'>): string | undefined {
  if (race.source === 'LBMA') return 'LT'; // The Lithuanian calendar lists only the town.
  const last = race.place.split(',').map((part) => part.trim()).filter(Boolean).at(-1) ?? '';
  // RunSignup always ends with an ISO code, where "PA" would be Panama and not Pennsylvania.
  if (race.source === 'RunSignup') return /^[A-Z]{2}$/.test(last) ? last : undefined;
  return byPlace.get(race.place.trim().toLowerCase()) ?? bySpelling.get(last.toLowerCase());
}

export function filterRacesByCountry(races: PublicRace[], country: string): PublicRace[] {
  return country ? races.filter((race) => raceCountry(race) === country) : races;
}

/** Countries with a race on or after minDate: the default country first, the rest by localized name. */
export function raceCountryOptions(races: PublicRace[], minDate: string, lang: string): { code: string; name: string }[] {
  const codes = new Set([DEFAULT_RACE_COUNTRY]);
  for (const race of races) {
    const code = race.date >= minDate ? raceCountry(race) : undefined;
    if (code) codes.add(code);
  }
  const names = new Intl.DisplayNames([lang], { type: 'region' });
  return [...codes].map((code) => ({ code, name: names.of(code) ?? code }))
    .sort((a, b) => Number(b.code === DEFAULT_RACE_COUNTRY) - Number(a.code === DEFAULT_RACE_COUNTRY) || a.name.localeCompare(b.name, lang));
}
