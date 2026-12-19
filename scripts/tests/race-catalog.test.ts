import assert from 'node:assert/strict';
import test from 'node:test';
import { getRaceCatalog, searchRaces } from '../../src/lib/raceCatalog.ts';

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
