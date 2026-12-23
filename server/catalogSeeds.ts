// Plans Runn itself proposes for the catalog. Each is added once, waiting for an admin's review: the admin
// previews, edits, approves or deletes it like any other plan, and a deleted one never comes back.
// Where each style comes from: docs/PLAN-CATALOG-RESEARCH.md.
import { getSetting, run, setSetting, tx } from './db.ts';
import { firstAdminId } from './ignoPlan.ts';
import { defaultStyle, type PlanStyle } from './plans.ts';

const base = defaultStyle();

export const CATALOG_SEEDS: { id: string; style: PlanStyle }[] = [
  {
    id: 'nuo-ejimo-iki-5-km',
    style: {
      ...base,
      name: 'Nuo ėjimo iki 5 km',
      pitch: 'Pirmieji bėgimai: bėgi ir eini pakaitomis, kol be sustojimo įveiki 30 minučių.',
      description:
        'Trys trumpos treniruotės per savaitę su poilsio diena tarp jų. Pradedi nuo 1 minutės bėgimo ir ėjimo pertraukų, o bėgimo atkarpos kas savaitę ilgėja. Greitų treniruočių nėra. Tinka, jei dar nebėgioji arba grįžti po ilgos pertraukos. Jei savaitė per sunki, ją galima pakartoti.',
      tags: ['Pradedantiesiems', 'Bėgimas ir ėjimas'],
      mix: { easy: 75, long: 25, tempo: 0, intervals: 0, sprints: 0, hills: 0, strides: 0 },
      lengths: { ...base.lengths, easy: [25, 35], long: [30, 40] },
      intensity: 1,
      easySharePct: 100,
      rhythm: 'steady',
      restDays: 'fixed',
      taperWeeks: 0,
      longRun: { sharePct: 45, overLongestPct: 10, maxKm: 8 },
      pace: { source: 'form', easySlowerS: 60, longSlowerS: 60 },
      signature: [
        '5 min ėjimo + 8 × 1 min bėgimo, tarp jų 1,5 min ėjimo + 5 min ėjimo',
        '5 min ėjimo + 6 × 1,5 min bėgimo, tarp jų 2 min ėjimo + 5 min ėjimo',
        '5 min ėjimo + 3 min, 5 min, 3 min, 5 min bėgimo, tarp jų 1,5–2,5 min ėjimo + 5 min ėjimo',
        '5 min ėjimo + 2 × 8 min bėgimo, tarp jų 5 min ėjimo + 5 min ėjimo',
        '5 min ėjimo + 20–25 min bėgimo be sustojimo + 5 min ėjimo',
        '5 min ėjimo + 30 min bėgimo be sustojimo + 5 min ėjimo',
      ],
      aiNotes:
        'Bėgimas su ėjimo pertraukomis čia privalomas, kol bėgikas pats nubėga 25–30 min be sustojimo. Daugiausia 3 treniruotės per savaitę, niekada dvi dienos iš eilės. Pradėk nuo tos pakopos, kurią rodo paskutiniai bėgimai, ir kas savaitę ilgink bėgimo atkarpas. Pastabose parašyk tikslias bėgimo ir ėjimo minutes. Tempo nenurodyk: turi pavykti kalbėti sakiniais. Atstumas apima ir ėjimą. Jokių intervalų, tempo bėgimų ar kalnų.',
    },
  },
  {
    id: 'trys-begimai-per-savaite',
    style: {
      ...base,
      name: 'Trys bėgimai per savaitę',
      pitch: 'Mažai laiko, bet nori rezultato: intervalai, tempo ir ilgas bėgimas, viskas per 3 dienas.',
      description:
        'Kiekvienas iš trijų savaitės bėgimų turi tikslą: vienas greičiui, vienas tempui, vienas ištvermei. Tarp jų – poilsis arba lengvas dviratis, plaukimas ar kita treniruotė be smūgių. Bėgimų mažai, bet jie intensyvūs, todėl planas skirtas tiems, kas jau kelis mėnesius bėgioja reguliariai. Geriausiai tinka nuo 5 km iki pusmaratonio.',
      tags: ['3 dienos', 'Mažai laiko', 'Intensyvu'],
      mix: { easy: 0, long: 45, tempo: 30, intervals: 25, sprints: 0, hills: 0, strides: 0 },
      lengths: { ...base.lengths, long: [70, 120], tempo: [40, 65], intervals: [40, 60] },
      intensity: 4,
      easySharePct: 65,
      longRun: { sharePct: 50, overLongestPct: 10, maxKm: 24 },
      signature: [
        '2 km apšilimas + 8 × 400 m 5 km pastangomis, 90 s lengvai + 2 km atvėsimas',
        '2 km apšilimas + 5 × 800 m 5 km pastangomis, 2 min lengvai + 2 km atvėsimas',
        '2 km apšilimas + 4 × 1200 m 10 km pastangomis, 2–3 min lengvai + 2 km atvėsimas',
        '2 km apšilimas + 5 km pusmaratonio pastangomis + 1 km atvėsimas',
        '2 km apšilimas + 8 km tarp pusmaratonio ir maratono pastangų + 1 km atvėsimas',
        'Ilgas bėgimas Z2, visą laiką gali kalbėti',
      ],
      aiNotes:
        'Visada daugiausia 3 bėgimai per savaitę, net jei laisvų dienų daugiau, ir bent viena diena tarp jų: vienas intervalų, vienas tempo, vienas ilgas. Lengvesnę savaitę intervalus pakeisk lengvu bėgimu. Ilgas bėgimas visada lengvas, be greitų atkarpų. Savaitės žinutėje pasiūlyk 1–2 neprivalomas 30–45 min treniruotes be smūgių (dviratis, plaukimas), bet neįrašyk jų kaip bėgimų. Pirmą savaitę pakartojimų mažiau. Atkarpas ilgink pamažu.',
    },
  },
  {
    id: 'kontroliuojamas-slenkstis',
    style: {
      ...base,
      name: 'Kontroliuojamas slenkstis',
      pitch: 'Norvegų metodo versija mėgėjams: valdomos atkarpos, po kurių kitą dieną vėl gali bėgti.',
      description:
        'Dvi ar trys treniruotės per savaitę su ilgesnėmis atkarpomis šiek tiek lėčiau už slenkstį ir trumpu poilsiu. Visa kita – labai lengvi bėgimai ir ilgas bėgimas. Niekada nebėgi iki išsekimo, todėl krūvis kaupiasi tolygiai. Tinka tiems, kas bėga bent 4 kartus per savaitę ir ruošiasi varžyboms nuo 5 km iki maratono.',
      tags: ['Slenkstis', 'Norvegų metodas', 'Tolygus krūvis'],
      mix: { easy: 55, long: 20, tempo: 25, intervals: 0, sprints: 0, hills: 0, strides: 0 },
      lengths: { ...base.lengths, easy: [35, 60], long: [75, 120], tempo: [45, 70] },
      easySharePct: 77,
      maxHardInRow: 2,
      taperWeeks: 1,
      longRun: { sharePct: 30, overLongestPct: 10, maxKm: 30 },
      pace: { source: 'form', easySlowerS: 60, longSlowerS: 45 },
      signature: [
        '2 km apšilimas + 8–10 × 1 km 15 km pastangomis, 60 s poilsio + 2 km atvėsimas',
        '2 km apšilimas + 4–6 × 2 km pusmaratonio pastangomis, 60 s poilsio + 2 km atvėsimas',
        '2 km apšilimas + 3 × 3 km tarp pusmaratonio ir maratono pastangų, 60 s poilsio + 2 km atvėsimas',
        '15 min lengvai + 5 × 6 min pusmaratonio pastangomis, 60 s poilsio + 10 min lengvai',
        '15 min lengvai + 3 × 10 min tarp pusmaratonio ir maratono pastangų, 60 s poilsio + 10 min lengvai',
      ],
      aiNotes:
        'Greitas darbas tik tempo tipo: atkarpos kiek lėčiau už slenkstį, pastangos 5–6 iš 10, poilsis apie 60 s. Greičiau už slenkstį nebėgama. Bėgant 3–4 dienas – viena tokia treniruotė, 5 dienas – dvi, trečia tik nuo 6 dienų. Šis darbas sudaro 20–25 % savaitės laiko. Tarp slenksčio treniruočių visada lengva diena; ilgas bėgimas lengvas. Kaitaliok 1, 2 ir 3 km atkarpas. Pradėk nuo mažiau pakartojimų ir ilgink darbą, o ne greitį.',
    },
  },
  {
    id: 'greitas-5-10-km',
    style: {
      ...base,
      name: 'Greitas 5–10 km',
      pitch: 'Greičiui trumpose varžybose: 400–1000 m atkarpos, tempo bėgimai ir lengva bazė.',
      description:
        'Pirmiausia trumpos greitos atkarpos bėgimo technikai, vėliau ilgesnės 5 km pastangomis, o arčiau varžybų – varžybų ritmas. Tarp greitų dienų lengvi bėgimai, savaitgalį vidutinio ilgio bėgimas. Tinka tiems, kas jau be vargo nubėga 5 km ir nori juos ar 10 km įveikti greičiau.',
      tags: ['Greitis', 'Intervalai', '5–10 km'],
      mix: { easy: 45, long: 20, tempo: 10, intervals: 20, sprints: 0, hills: 0, strides: 5 },
      lengths: { ...base.lengths, easy: [30, 55], long: [60, 90], intervals: [40, 65] },
      intensity: 4,
      taperWeeks: 1,
      longRun: { sharePct: 30, overLongestPct: 10, maxKm: 18 },
      signature: [
        '2–3 km apšilimas + 8–10 × 400 m kiek greičiau nei 5 km pastangomis, 2 min lengvai + 2 km atvėsimas',
        '2–3 km apšilimas + 5–6 × 800 m 5 km pastangomis, 2 min lengvai + 2 km atvėsimas',
        '2–3 km apšilimas + 4–5 × 1 km 5 km pastangomis, 2–3 min lengvai + 2 km atvėsimas',
        '2 km apšilimas + 4 × 1,6 km slenksčio pastangomis, 60 s poilsio + 2 km atvėsimas',
        '2 km apšilimas + 3 × 2 km 10 km pastangomis, 2 min lengvai + 2 km atvėsimas',
        'Lengvas bėgimas su 6 × 20 s spurtais, tarp jų 60–90 s lengvai',
      ],
      aiNotes:
        'Bėgant iki 4 dienų – viena greita treniruotė per savaitę, nuo 5 dienų – daugiausia dvi (intervalai ir tempo). Ilgas bėgimas visada lengvas. Eiliškumas: pirmas trečdalis 400 m atkarpos ir spurtai, vidurys 800–1000 m, paskutinės savaitės varžybų tempo atkarpos. Be varžybų kartok šį ciklą. Kas savaitę didink arba pakartojimų skaičių, arba atkarpos ilgį, ne abu. Varžybų savaitę palik vieną trumpą greitą treniruotę su puse pakartojimų.',
    },
  },
  {
    id: 'kalvos-ir-jega',
    style: {
      ...base,
      name: 'Kalvos ir jėga',
      pitch: 'Kojų jėga ir ekonomiškas bėgimas: įkalnės kas savaitę, daug lengvų kilometrų.',
      description:
        'Kas savaitę viena įkalnių treniruotė: nuo trumpų galingų pakilimų iki kelių minučių atkarpų. Visa kita – lengvi bėgimai ir ilgas bėgimas, jei gali – kalvotu maršrutu. Tinka ruošiantis kalvotoms ar bėgimo takais varžyboms ir kaip pagrindas prieš greitesnį etapą. Jei aplink lygu, tiks tiltas, piliakalnis ar bėgimo takelis su nuolydžiu.',
      tags: ['Įkalnės', 'Jėga', 'Bėgimas takais'],
      mix: { easy: 50, long: 25, tempo: 5, intervals: 0, sprints: 0, hills: 15, strides: 5 },
      lengths: { ...base.lengths, easy: [35, 60], long: [75, 150], hills: [40, 65] },
      longRun: { sharePct: 40, overLongestPct: 10, maxKm: 30 },
      signature: [
        '3 km apšilimas + 6–8 × 10 s labai stipriai į stačią įkalnę, 2 min ėjimo žemyn + 2 km atvėsimas',
        '3 km apšilimas + 8 × 45 s į įkalnę 5 km pastangomis, lengvai žemyn + 2 km atvėsimas',
        '3 km apšilimas + 6 × 90 s į įkalnę 5–10 km pastangomis, lengvai žemyn + 2 km atvėsimas',
        '3 km apšilimas + 4–5 × 3 min į nestačią įkalnę 10 km pastangomis, lengvai žemyn + 2 km atvėsimas',
        'Ilgas bėgimas Z2 kalvotu maršrutu, įkalnėse palaikyk pastangas, ne tempą',
      ],
      aiNotes:
        'Viena įkalnių treniruotė per savaitę; tempo bėgimas daugiausia kas antrą savaitę ir tik bėgant bent 5 dienas. Pradėk nuo 6 trumpų 10 s pakilimų, tada pereik prie 45–90 s, vėliau prie 3 min. Įkalnėms nurodyk pastangas, ne tempą. Žemyn visada lengvai, nes nuokalnė labiausiai vargina raumenis. Po įkalnių – lengva diena. Pastaboje pasiūlyk pakaitalą, jei nėra kalvos: tiltas arba bėgimo takelis su 4–6 % nuolydžiu. Likus 2 savaitėms iki varžybų įkalnes trumpink.',
    },
  },
  {
    id: 'maratono-istverme',
    style: {
      ...base,
      name: 'Maratono ištvermė',
      pitch: 'Klasikinis pasiruošimas maratonui: ilgi bėgimai, slenkstis ir atkarpos maratono tempu.',
      description:
        'Savaitės ašis – ilgas bėgimas, kurio dalį kartais bėgi maratono tempu. Savaitės viduryje – slenksčio treniruotė arba ilgesnis lengvas bėgimas. Greitesni intervalai atsiranda tik paskutiniame etape, o prieš varžybas krūvis mažinamas tris savaites. Tinka tiems, kas jau bėga bent 4 kartus per savaitę ir yra įveikę pusmaratonį.',
      tags: ['Maratonas', 'Ilgi bėgimai', 'Slenkstis'],
      mix: { easy: 45, long: 30, tempo: 15, intervals: 5, sprints: 0, hills: 0, strides: 5 },
      lengths: { ...base.lengths, easy: [40, 90], long: [90, 180], tempo: [50, 80], intervals: [50, 70] },
      intensity: 4,
      taperWeeks: 3,
      longRun: { sharePct: 40, overLongestPct: 10, maxKm: 34 },
      signature: [
        'Ilgas bėgimas Z2, paskutinius kilometrus kiek tvirčiau, bet vis dar lengvai',
        'Ilgas bėgimas: 24 km, iš jų 10–12 km maratono pastangomis',
        '3 km apšilimas + 6–8 km tarp 15 km ir pusmaratonio pastangų + 2 km atvėsimas',
        '3 km apšilimas + 3 × 3 km slenksčio pastangomis, 2 min lengvai + 2 km atvėsimas',
        'Vidutinio ilgio bėgimas 14–20 km Z2 savaitės viduryje',
        '3 km apšilimas + 5–6 × 1 km 5 km pastangomis, 2–3 min lengvai + 2 km atvėsimas',
      ],
      aiNotes:
        'Daugiausia 2 sunkios treniruotės per savaitę, įskaitant ilgą bėgimą su maratono tempu: tokią savaitę kitas bėgimas gali būti slenkstis, bet ne intervalai. Maratono tempo atkarpos – kas 2–3 savaites ir ne dvi savaites iš eilės. Etapai: ištvermė, tada slenkstis, likus 6–4 savaitėms intervalai, paskutinės 3 savaitės lengvesnės. Ilgiausias bėgimas likus ne mažiau kaip 3 savaitėms. Ilgo bėgimo tempas yra viso bėgimo vidurkis. Virš 90 min primink gerti ir valgyti.',
    },
  },
  {
    id: 'maratonas-be-30-km',
    style: {
      ...base,
      name: 'Maratonas be 30 km bėgimų',
      pitch: 'Ilgiausias bėgimas – 26 km. Ištvermę kuria dažni bėgimai ir maratono tempas.',
      description:
        'Vietoj vieno labai ilgo savaitgalio bėgimo krūvis paskirstomas per visą savaitę. Kas savaitę pratiniesi prie maratono tempo, o ilgą bėgimą pradedi šiek tiek pavargęs, kaip antroje maratono pusėje. Reikia bėgti bent 5 kartus per savaitę, todėl planas netinka turintiems tik 3–4 laisvas dienas.',
      tags: ['Maratonas', 'Dažni bėgimai', 'Varžybų tempas'],
      mix: { easy: 50, long: 20, tempo: 20, intervals: 10, sprints: 0, hills: 0, strides: 0 },
      lengths: { ...base.lengths, easy: [40, 75], long: [90, 165], tempo: [50, 90], intervals: [50, 75] },
      intensity: 4,
      easySharePct: 75,
      longRun: { sharePct: 30, overLongestPct: 10, maxKm: 26 },
      signature: [
        '2 km apšilimas + 8–13 km maratono tempu + 2 km atvėsimas',
        '2 km apšilimas + 12 × 400 m 5–10 km pastangomis, 400 m lengvai + 2 km atvėsimas',
        '2 km apšilimas + 6 × 800 m 5–10 km pastangomis, 400 m lengvai + 2 km atvėsimas',
        '2 km apšilimas + 5 × 2 km kiek greičiau nei maratono tempu, 600 m lengvai + 2 km atvėsimas',
        'Ilgas bėgimas Z2, daugiausia 26 km, dieną prieš jį – lengvas bėgimas',
      ],
      aiNotes:
        'Tempo bėgimas čia reiškia maratono tempą, ne slenkstį. Savaitė: vieni intervalai, vienas maratono tempo bėgimas, vienas ilgas; tarp jų visada lengva diena. Bėgant mažiau nei 5 dienas intervalų atsisakyk. Pirmoje ciklo pusėje intervalai trumpi (400–800 m), antroje ilgesni, kiek greičiau už maratono tempą. Maratono tempo atkarpą ilgink po 1–2 km kas 2–3 savaites. Ilgo bėgimo niekada neilgink virš 26 km ir nepridėk jame greitų atkarpų.',
    },
  },
  {
    id: '10-20-30',
    style: {
      ...base,
      name: '10-20-30',
      pitch: 'Trumpos treniruotės užimtiems: 30 s lengvai, 20 s vidutiniškai, 10 s greitai.',
      description:
        'Danijos mokslininkų išbandytas metodas. Bėgi 5 minučių blokais, kuriuose kas minutę keičiasi trys greičiai, o tarp blokų ilsiesi 2 minutes. Dvi tokios treniruotės ir vienas lengvas bėgimas per savaitę, dažniausiai iki 40 minučių. Tinka tiems, kas be vargo bėga 30 minučių ir nori greitesnių 5 km, bet ne ruošiantis ilgoms distancijoms.',
      tags: ['Mažai laiko', 'Greitis', 'Trumpos treniruotės'],
      mix: { easy: 45, long: 0, tempo: 0, intervals: 0, sprints: 55, hills: 0, strides: 0 },
      lengths: { ...base.lengths, easy: [25, 40], long: [30, 40], sprints: [25, 40] },
      intensity: 4,
      easySharePct: 70,
      progression: 'flat',
      taperWeeks: 1,
      longRun: { sharePct: 45, overLongestPct: 10, maxKm: 10 },
      signature: [
        '10 min apšilimas + 2 × 5 min (30 s lengvai, 20 s vidutiniškai, 10 s greitai), 2 min poilsio + 5 min atvėsimas',
        '10 min apšilimas + 3 × 5 min (30 s lengvai, 20 s vidutiniškai, 10 s greitai), 2 min poilsio + 5 min atvėsimas',
        '10 min apšilimas + 4 × 5 min (30 s lengvai, 20 s vidutiniškai, 10 s greitai), 2 min poilsio + 5 min atvėsimas',
        'Lengvas bėgimas 25–40 min, gali kalbėti sakiniais',
      ],
      aiNotes:
        'Daugiausia 3 bėgimai per savaitę: dvi 10-20-30 treniruotės ir vienas lengvas bėgimas tarp jų. Ilgo bėgimo nėra. Pradėk nuo 2 blokų po 5 min, po 2 savaičių 3, vėliau daugiausia 4. Vidutinės 20 s – apie 60 % didžiausių pastangų, greitos 10 s – apie 90 %, bet ne visu greičiu: technika turi likti tvarkinga. Pastaboje parašyk blokų skaičių, 2 min poilsį ir apšilimą bent 10 min. Šioms treniruotėms tempo nenurodyk. Dvi tokios dienos niekada ne iš eilės.',
    },
  },
];

/** Ids already offered once, so a plan the admin deleted stays deleted. */
const KEY = 'catalogSeedsAdded';

/** Puts each new proposal in the admin's review list once. Without an admin yet, tries again at the next start. */
export function ensureCatalogSeeds(env: NodeJS.ProcessEnv = process.env) {
  const added = getSetting<string[]>(KEY) ?? [];
  const missing = CATALOG_SEEDS.filter((p) => !added.includes(p.id));
  if (!missing.length) return;
  const author = firstAdminId(env);
  if (!author) return;
  const now = new Date().toISOString();
  tx(() => {
    for (const p of missing)
      run(
        `INSERT INTO plans (id, author_id, status, data, version, created_at, updated_at, submitted_at) VALUES (?, ?, 'pending', ?, 1, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        p.id, author, JSON.stringify(p.style), now, now, now,
      );
    setSetting(KEY, [...added, ...missing.map((p) => p.id)]);
  });
}
