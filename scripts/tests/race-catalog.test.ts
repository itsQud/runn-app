import assert from 'node:assert/strict';
import test from 'node:test';
import { getRaceCatalog, searchRaces } from '../../src/lib/raceCatalog.ts';
import { DEFAULT_RACE_COUNTRY, filterRacesByCountry, raceCountry, raceCountryOptions } from '../../src/lib/raceCountry.ts';

const today = '2026-12-18';

test('finds local and international races by name, local aliases and Lithuanian letters', async () => {
  const catalog = await getRaceCatalog();
  assert.equal(searchRaces(catalog, 'vilniaus maratonas', today)[0]?.date, '2027-09-12');
  const vilnius = searchRaces(catalog, 'vilnius marathon', today);
  assert.equal(vilnius[0]?.name, 'Swedbank Vilniaus maratonas');
  assert.equal(vilnius.filter((race) => race.date === '2027-09-12').length, 1);
  assert.equal(searchRaces(catalog, 'prahos maratonas', today)[0]?.date, '2027-05-02');
  assert.ok(searchRaces(catalog, 'zelvos', today)[0]?.name.includes('Želvos'));
});

test('excludes expired editions, limits suggestions and allows a missing manual race', async () => {
  const catalog = await getRaceCatalog();
  assert.ok(catalog.length > 400);
  assert.equal(searchRaces(catalog, 'mano nepaskelbta trasa', today).length, 0);
  assert.ok(!searchRaces(catalog, 'vilniaus maratonas', '2027-09-13').some((race) => race.date === '2027-09-12'));
  assert.equal(searchRaces(catalog, '', today, 5).length, 5);
});

test('official selection uses only published distances and never manual presets', async () => {
  const { getRaceCatalog, searchRaces, officialDistances, acceptsRaceDistance } = await import('../../src/lib/raceCatalog');
  const [race] = searchRaces(await getRaceCatalog(), 'gyvybes ir mirties keliu', '2027-01-01');
  assert.equal(race.date, '2027-01-09');
  assert.deepEqual(officialDistances(race), [9000]);
  assert.equal(acceptsRaceDistance(race, 9000), true);
  for (const distance of [5000, 10000, 21097, 42195]) assert.equal(acceptsRaceDistance(race, distance), false);
  assert.equal(acceptsRaceDistance({ name: 'Unknown', date: race.date, place: '', source: 'AIMS' }, 9000), false);
  assert.equal(acceptsRaceDistance(undefined, 9000), true);
  assert.ok(race.imageUrl?.startsWith('https://'));
  assert.ok(race.registrations && race.registrations.count > 0);
});

test('official registration status is independent of headcount and applies only to its edition', async () => {
  const catalog = await getRaceCatalog();
  const [kaunas] = searchRaces(catalog, 'kauno maratonas', '2027-01-01');
  assert.equal(kaunas.date, '2027-04-25');
  assert.equal(kaunas.availability?.status, 'open');
  assert.equal(kaunas.registrations, undefined);
  assert.deepEqual(kaunas.distancesM, [400, 1500, 5000, 10000, 21098, 42195]);
  const [prague] = searchRaces(catalog, 'prahos maratonas', '2027-01-01');
  assert.equal(prague.availability?.status, 'sold_out');
  assert.ok(prague.imageUrl?.startsWith('https://www.runczech.com/'));
  const [unknown] = searchRaces(catalog, 'zelvos', '2027-01-01');
  assert.equal(unknown.availability, undefined);
});

test('reviewed photos match a catalog edition and listing logos do not become cover photos', async () => {
  const catalog = await getRaceCatalog();
  const [boston] = searchRaces(catalog, 'boston marathon presented', '2027-01-01');
  assert.equal(boston.date, '2027-04-19');
  assert.ok(boston.photoUrl?.startsWith('https://www.baa.org/'));
  assert.ok(boston.officialUrl?.startsWith('https://www.baa.org/'));
  const [logoOnly] = searchRaces(catalog, 'central valley runner of the year', '2026-12-18');
  assert.ok(logoOnly.imageUrl);
  assert.equal(logoOnly.photoUrl, undefined);
});

test('discovers regional road races, international trail weekends, and published individual races', async () => {
  const catalog = await getRaceCatalog();
  assert.ok(catalog.length > 2800);
  const vilnius = searchRaces(catalog, 'If Vilnius Half Marathon', '2027-01-01')[0];
  assert.equal(vilnius.date, '2027-05-22');
  assert.deepEqual(vilnius.distancesM, [200, 5000, 10000, 21098]);
  assert.deepEqual(searchRaces(catalog, 'londono maratonas', '2027-01-01').map((r) => r.date), ['2027-04-24', '2027-04-25']);
  const [trail] = searchRaces(catalog, 'Vietnam Highlands Trail', '2027-01-01');
  assert.equal(trail.source, 'UTMB');
  assert.equal(trail.endDate, '2027-01-10');
  assert.ok(searchRaces(catalog, 'langbiang', '2027-01-01').some((r) => r.distancesM?.includes(101000)));
  assert.equal(searchRaces(catalog, '1 6 testing v2', '2027-01-01').length, 0);
});

test('finds Elche–Alicante by local and international spellings without implying registration is open', async () => {
  const catalog = await getRaceCatalog();
  for (const query of ['elche alicante', 'elche alicante marathon', 'Elčės Alikantės maratonas']) {
    const [race] = searchRaces(catalog, query, '2027-01-01');
    assert.equal(race.date, '2027-11-28');
    assert.equal(race.provisionalDate, true);
    assert.deepEqual(race.distancesM, [42195]);
    assert.match(race.dateSourceUrl ?? '', /^https:\/\/calendario\.adesp\.es\//);
    assert.match(race.photoUrl ?? '', /^https:\/\/camontemar\.es\//);
    assert.equal(race.availability, undefined);
  }
});

test('adds federation calendars and excludes fixtures marked as cancelled', async () => {
  const catalog = await getRaceCatalog();
  assert.ok(catalog.length > 6400);
  assert.ok(searchRaces(catalog, 'Valberg Snow Trail', '2027-01-01').some((race) => race.source === 'FFA' && race.date === '2027-01-01'));
  assert.ok(searchRaces(catalog, 'Cerea Night Run', '2027-01-01').some((race) => race.source === 'FIDAL' && race.distancesM?.includes(5000)));
  assert.ok(searchRaces(catalog, 'Concienciate Rotary', '2027-01-01').some((race) => race.source === 'RFEA' && race.provisionalDate));
  assert.equal(catalog.filter((race) => race.source === 'FIDAL' && /^annullat[ao]\b/i.test(race.name)).length, 0);
});

test('includes organizer records and qualifying marathons beyond the federation countries', async () => {
  const catalog = await getRaceCatalog();
  assert.ok(catalog.some((race) => race.source === 'AbbottWMM' && race.place.includes('Peru')));
  assert.equal(searchRaces(catalog, 'kochi ryoma', '2027-01-01')[0]?.date, '2027-02-21');
  assert.equal(searchRaces(catalog, 'cape town marathon', '2027-01-01')[0]?.date, '2027-05-23');
  const paris = searchRaces(catalog, 'asics marathon paris', '2027-01-01').filter((race) => race.date === '2027-04-04');
  assert.equal(paris.length, 1);
  assert.deepEqual(paris[0].distancesM, [42195]);
});

test('expanded covers are attached to the correct race, with an organizer source', async () => {
  const catalog = await getRaceCatalog();
  for (const [q, date, place, host] of [
    ['vilnius trail run', '2027-05-01', 'Vilnius', 'vilniustrailrun.lt'],
    ['congo river marathon', '2027-06-06', 'Kinshasa', 'congorivermarathon.com'],
    ['mont blanc', '2027-08-22', 'Chamonix', 'montblanc.utmb.world'],
    ['energa gdansk maraton', '2027-04-25', 'Gdańsk', 'gdanskmaraton.com'],
  ]) {
    const race = searchRaces(catalog, q, '2027-01-01').find((r) => r.date === date && r.place.includes(place));
    assert.ok(race?.photoUrl?.startsWith('https://'), q);
    assert.ok(race.photoSourceUrl && new URL(race.photoSourceUrl).hostname.endsWith(host), q);
  }
  assert.ok(catalog.filter((race) => race.date > '2026-12-19' && race.photoSourceUrl).length >= 100);
});

test('every catalog race has a country, except the few whose place names none', async () => {
  const unknown = (await getRaceCatalog()).filter((race) => !raceCountry(race)).map((race) => `${race.name} | ${race.place}`);
  assert.deepEqual(unknown.sort(), ['North Pole Marathon | [90,0]', 'Volcano Marathon | ', 'World Marathon Challenge | Atlantic Ocean']);
});

test('the default country filter shows Lithuanian races from every source and nothing else', async () => {
  const catalog = await getRaceCatalog();
  assert.equal(DEFAULT_RACE_COUNTRY, 'LT');
  const local = filterRacesByCountry(catalog, 'LT');
  for (const name of ['Swedbank Vilniaus maratonas', 'Pažadų bėgimas', '„If“ Vilniaus pusmaratonis'])
    assert.ok(local.some((race) => race.name === name), name);
  assert.equal(searchRaces(local, 'boston marathon', today).length, 0);
  assert.equal(filterRacesByCountry(catalog, '').length, catalog.length);
});

test('countries are read from ambiguous places correctly', () => {
  const at = (place: string, source = 'AIMS') => raceCountry({ place, source });
  assert.equal(at('London, ON, Canada', 'Organizer'), 'CA');
  assert.equal(at('State College, PA', 'UTMB'), 'US');
  assert.equal(at('Panama City, PA', 'RunSignup'), 'PA');
  assert.equal(at('Tianzhong, Republic of China'), 'TW');
  assert.equal(at('Katoomba, New South Wales, ', 'UTMB'), 'AU');
  assert.equal(at('[90,0]'), undefined);
});

test('country options start with Lithuania and use localized names', async () => {
  const options = raceCountryOptions(await getRaceCatalog(), today, 'lt');
  assert.deepEqual(options[0], { code: 'LT', name: 'Lietuva' });
  assert.ok(options.some((option) => option.code === 'LV' && option.name === 'Latvija'));
  assert.deepEqual(raceCountryOptions([], today, 'en'), [{ code: 'LT', name: 'Lithuania' }]);
});
