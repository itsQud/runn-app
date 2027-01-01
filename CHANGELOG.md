# Changelog

All notable changes to Runn. Versions follow [Semantic Versioning](https://semver.org/) and the
format follows [Keep a Changelog](https://keepachangelog.com/). How to cut a release: [docs/RELEASING.md](docs/RELEASING.md).

Every pull request adds a line under **Unreleased**, in the section that fits:
**Added** (new features), **Changed**, **Fixed**, **Removed**, **Security**.

## [Unreleased]

### Removed
- Mygtukas „Grąžinti ankstesnį planą“ kalendoriuje.
- Veiklos įrašymas svetainėje: naršyklė sustabdo GPS, kai užrakinamas telefono ekranas. Sugrįš su telefono programėlėmis. Anksčiau išsaugoti GPS įrašai neištrinti.
- „Strava“ ir „Google Calendar“ duomenų šaltiniuose. Naujos veiklos iš „Strava“ nebeimportuojamos, o anksčiau importuotos lieka. Privati kalendoriaus nuoroda nebeveikia, todėl ją prenumeruojantys kalendoriai („Google“, „Apple“, „Outlook“) nustoja atsinaujinti.
- Senas plano skaičiavimas pagal tikslo laiką, kuris po trumpų bėgimų galėjo įrašyti labai ilgą ir greitą bėgimą.
- RUNN treneris ištrintas iš programėlės: savaitės pasiūlymai, savijautos žymėjimas, penki vertinimai, dienos patarimai, bėgimų įžvalgos, mityba ir mokama prenumerata. Kas dar moka už seną prenumeratą, nustatymuose gali atšaukti mokėjimą.
- Privatumo politikoje (LT ir EN) nebėra RUNN trenerio ir jo prenumeratos. Tiksliau aprašyta, kada duomenys siunčiami Anthropic: tik aktyvuojant ar lyginant planą.
- Spalvų temų pasirinkimas nustatymuose. Visi mato vieną tamsią RUNN temą; šviesaus ir tamsaus režimo jungiklį pridėsime vėliau.

### Fixed
- Jei ryte laikrodis miego dar neatsiuntė, Runn jo ieško kas pusvalandį iki 12:00, o ne tik iki maždaug 8:00. Todėl miegas atsiranda ir atsikėlus vėliau.
- Telefone matomi visi meniu, nustatymų ir administravimo skirtukai bei puslapių pavadinimai, mygtukai nebeuždengia teksto, o smulkiausias tekstas ne mažesnis nei 12 px.
- Pažangos, atsigavimo, prognozių ir varžybų ikonos meniu skiriasi ir atitinka puslapį. Laisvadienį vietoj „Peržiūrėti treniruotę“ rodoma „Atidaryti planą“.
- Kol planas derinamas ar įrašomas, jo lango uždaryti negalima, todėl paruoštas planas nebedingsta.
- Kalendorius lengviau skaitomas: ryškesni treniruočių taškai ir būsenų ženklai, didesni dienų pavadinimai, telefone matomas visas plano pavadinimas ir mygtukai telpa į mažiau vietos.
- Nubėgus daugiau, nei suplanuota, treniruotė laikoma pilnai atlikta, o ne atlikta iš dalies.
- Planas mato stiprius paskutinių 12 mėnesių bėgimus (pvz., pusmaratonį), net jei jie neįvesti kaip varžybos, ir po pertraukos pradeda nuo prasmingo atstumo, o ne nuo kelių kilometrų. Jei nubėgi gerokai daugiau, nei suplanuota, kalendoriaus mygtukas „Atnaujinti“ gauna raudoną šauktuką, kuris kas 3 sekundes šokteli, kol planas atnaujinamas. „Atnaujinti“ ir „Ištrinti“ dabar rodomi tik ikonomis. „Atnaujinti“ savo kalendoriuje nebeatidaro lango: planas atnaujinamas iškart, o pasikeitusios dienos 10 sekundžių šviečia žaliai. Perrašomos artimiausios dvi savaitės, todėl tai trunka trumpiau; visas planas perrašomas, kai pasikeičia tikslas, lygis ar pasirinkimai.
- Atidarius planų katalogą ar kitą langą, puslapio apačioje nebelieka neuždengtos juostos.
- Varžybų, aukščiausio lygio ir kelių administratoriaus skilčių ikonos vėl rodomos kaip ikonos, o ne kaip tekstas („EMOJI_EVENTS“).
- Bėgimo lygio kortelėse ženkliukas „Įvertinimas“ ir tekstas nebeišlenda už rėmelio.

### Changed
- Visi prisijungusio bėgiko, trenerio ir administratoriaus puslapiai vienodi: tas pats plotis, antraštės, šriftai, kortelių kampai, tarpai ir mygtukų aukštis.
- Kiekvienas puslapis turi vieną pagrindinę žalią kortelę su svarbiausiu skaičiumi ar veiksmu.
- „Šiandien“ atsigavimo kortelėje iškart matomas miegas, ramybės pulsas ir HRV.
- „Šiandien“ kortelės žiedas sudarytas iš judančių dalelių: kuo daugiau kilometrų tą dieną, tuo smarkiau jos daužosi viena į kitą. Laisvadienį jos vos juda. Kas įrenginyje išjungęs animacijas, mato nejudantį žiedą.
- Visur, kur programėlė kažką krauna, vietoj senos ikonos sukasi rutulys iš dalelių su „runn.“ viduje. Jį galima paliesti, suspausti ir įsukti. Kas įrenginyje išjungęs animacijas, mato nejudantį rutulį.
- Rutulys iš dalelių rodomas ir tada, kai planas derinamas prie bėgiko, taip pat kraunant atsigavimą, tikslą ir senesnes veiklas.
- Planas visada sudaromas iš trijų dalių: plano, bėgimo lygio ir paskutinių 12 mėnesių bėgimų istorijos: jau įveiktus savaitės atstumus, ilgus bėgimus ir varžybų rezultatus. Varžybų rezultatai įskaičiuojami ir vertinant bėgimo lygį. Grįžtantis bėgikas greičiau pasiekia jam įprastus atstumus, o kas ketvirta savaitė (pagal plano nustatymą) būna lengvesnė. „Garmin“ ir „Strava“ veiklos importuojamos už metus.
- Bėgimo lygis nustatymuose turi atskirą skiltį šalia profilio, o kaip jis veikia, paaiškinta dviem sakiniais.
- Oura žiedas prijungiamas vienu mygtuku: atsidaro Oura prisijungimo puslapis, o patvirtinus grįžtama į Runn. Oura programėlės raktus dabar gali įvesti tik administratorius.
- Planas dabar atsižvelgia į pastaruosius šešis mėnesius: jau įveiktus savaitės atstumus, ilgus bėgimus ir varžybų rezultatus. Varžybų rezultatai įskaičiuojami ir vertinant bėgimo lygį. Grįžtantis bėgikas greičiau pasiekia jam įprastus atstumus, o kas ketvirta savaitė (pagal plano nustatymą) būna lengvesnė. „Garmin“ ir „Strava“ veiklos importuojamos už metus.
- Savaitės atstumo augimas ir dienų skaičius pagal bėgimo lygį dabar griežtai tikrinami kiekviename pritaikytame plane, kaip ir ilgas bėgimas. Ribas administratorius keičia skiltyje „Treniruočių intensyvumas“.
- Plano nustatymuose atsirado ilgas bėgimas (savaitės dalis, kiek jis gali ilgėti, didžiausias atstumas) ir tempas (pagal dabartinę formą arba tikslo laiką, kiek lėčiau už maratono tempą). Juos keičia plano autorius arba administratorius, o kiekvienam bėgikui parengtos savaitės pagal juos patikrinamos.
- Kalendoriaus mygtukas „Atnaujinti“ perskaičiuoja pasirinktą planą taip pat, kaip „Aktyvuoti“. Naujas planas pakeičia visas būsimas treniruotes, ne tik savo savaičių; varžybos lieka.
- Visas plano valdymas – vienoje kalendoriaus juostoje: savaitė ir mėnuo, „Atnaujinti“ ir „Ištrinti“. Trinant galima rinktis rodomą savaitę, rodomą mėnesį arba visas būsimas treniruotes.
- „Treniruočių plano“ puslapyje liko tik tavo planas ir kalendorius su nustatymais.
- „Igno planas“ yra įprastas katalogo planas, jį keičia tik treneris arba administratorius.
- Planų kataloge paspaudus planą atsidaro jo puslapis su mygtukais „Aktyvuoti“ ir „Palyginti“. Aktyvuojant planas priderinamas prie bėgimo lygio ir paskutinių treniruočių, parodomos savaitės, o patvirtinus jos atsiranda kalendoriuje. Kol kas planą be trenerio patvirtinimo aktyvuoja ir bėgikas su treneriu.
- Plano palyginimas aiškesnis: pagrindinių skirtumų lentelė (bėgimai, laikas, ilgiausias bėgimas, kokybiškos treniruotės) ir ar planas tinka tikslui.
- Runner home now follows the RUNN progress-center design: seven-day distance-first cards, five separate assessments, editable coaching preferences, and dedicated goal, recovery, forecast and race screens using existing data and the single coach engine.


- Treneris geriau išdėsto treniruotes per savaitę ir, kai duomenų pakanka, lengvus bėgimus rodo kilometrais bei su individualia viršutine pulso riba.

- RUNN treneris pirmiausia rodo siūlomas treniruotes; perteklinė savaitės kortelė pašalinta, o papildomi įrašai perkelti į nustatymus.

- Trenerio klausimyne maksimalus pulsas nurodomas atskirai nuo treniruotės piko. Savaitės bėgimai pateikiami su aiškiais treniruotės žingsniais.

### Added
- Administratoriaus skiltyje „Treniruočių planai“ peržiūros laukia aštuoni nauji planai: „Nuo ėjimo iki 5 km“, „Trys bėgimai per savaitę“, „Kontroliuojamas slenkstis“, „Greitas 5–10 km“, „Kalvos ir jėga“, „Maratono ištvermė“, „Maratonas be 30 km bėgimų“ ir „10-20-30“. Bėgikai juos mato tik patvirtintus.
- Varžybų puslapyje atsirado filtras pagal šalį. Pradžioje rodomos Lietuvos varžybos, o pasirinkus „Visos šalys“ – visas katalogas.
- Savaitės struktūros grafikas rodo bendrą trukmę valandomis ir minutėmis, o treniruočių proporcijas – procentais. Klausimyne bėgimui skiriamą laiką galima rinktis kas 15 minučių.
- Apatinės juostos įrašymo simbolis atveria GPS bėgimo ir ėjimo ekraną su privačia trasa ir atkarpomis. Bandomosios telefono versijos naudoja vietines GPS paslaugas.
- Registracijos klausimynas prasideda klausimu, ar šiuo metu bėgioji, ir rodo tik tavo atsakymui aktualius patirties klausimus.
- Penki „Pažangos“ vertinimai turi atskirus istorijos grafikus ir matavimų skaičių. Nežinomi laikotarpiai nepildomi nuliais.
- Bėgimams galima priskirti batelių porą ir įrašyti sąlygas bei dinamiką. „Pažangoje“ matyti užfiksuoti matavimai ir porų kilometražas.
- „Pažangoje“ rodoma, kuriems bėgimams pakanka duomenų, kas neįtraukta ir ko RUNN negali patikrinti.
- Plot recorded race and time-trial paces separately from the observed easy-pace range and your configured pace zone.
- Compare recently logged load and fatigue with personal context, and report a break for a more cautious return.
- Compare a previously saved coaching suggestion with the duration of a uniquely logged run on that day.
- See recorded distance-relevant sessions, preparation phase and past same-distance finishes beside the chosen race.
- Compare already saved pre-race current-form estimates with confirmed finishes, without reconstructing missing forecasts.
- With separate consent, the private adaptive coach records meaningful changes and shows previous and new proposals side by side.
- Easy-run suggestions can preserve a runner’s habitual duration without adding weekly minutes.
- The adaptive coach explains which recovery readings were comparable and what held or reduced the week’s proposal.
- Compare pulse and late-run drift across similar steady runs without treating unmatched runs as evidence of progress.
- Running progress separates recorded time, distance and effort from personal reference weeks and missing logs.
- The private adaptive coach shows training phases through the chosen race without assigning future workouts or implying race readiness.
- The private coach shows observed steady-run decoupling and experimental critical speed for qualified owner entries, and separates easier-plan execution from raw speed differences.
- The opt-in adaptive coach shows five distinct progress evidence views and historical running totals without unvalidated fitness scores.
- Personal 5 km, 10 km, half marathon and marathon estimates separate today from a race-day scenario and explain the evidence and uncertainty. Confirmed race finishes can be entered privately on the Goal page.
- Switching plans: the Calendar shows your plan (week 3 of 8) and an Explore plans button. Try a plan on to see your own next weeks in it next to what you have now, then switch from tomorrow or next Monday. Settings → Trainer uses the same flow.
- Plan requests: a runner with a personal trainer asks them before switching. The trainer approves, approves with edits or declines with a reason; both get a reminder after 48 hours, and after 7 days without an answer the runner can switch anyway.
- Trainers can apply any catalog plan to one of their runners from the runner's Calendar tab; open plan requests show at the top of the roster.
- Adaptive coach pilot in Calendar: privately entered runs and recovery check-ins produce a seven-day preview without editing calendar workouts or sending them to a device.
- The private adaptive coach can use up to one year of completed runs already saved in RUNN, including imported Garmin and Strava activities, after the runner accepts the updated consent; no provider API calls are made.
- The adaptive coach is off by default and limited to explicitly enabled runner accounts. A completed-race entry can pause new training suggestions during the recovery window; an upcoming goal is not treated as a finished race.
- Privacy policy page (LT/EN) at `/privacy`, linked from the footer, sign-in page and app; needed to open Google sign-in to everyone.

### Changed
- Pažangoje atskirai rodomi bėgimo forma, pasirengimas, krūvio ir nuovargio balansas, perkrovos signalai ir varžybų prognozė.
- Savaitės struktūroje atlikti bėgimai, išsaugotas planas ir likę pasiūlymai rodomi atskirai. Pulso zonos nerodomos be pakankamų matavimų.
- Pradinis planas atsižvelgia į dabartinį kilometražą, paskutinį bėgimą ir įprastą trukmę. Palyginami lengvi bėgimai gali pagrįsti orientacinį tempą.
- Lengvų ir ilgųjų bėgimų atstumas siūlomas pagal pakartotinai lengvai įveiktus bėgimus.
- Treneris remiasi jau atliktais panašiais intervalais, nedidina jų kartu su savaitės krūviu ir palieka daugiau vietos atsistatymui.
- RUNN plano viršuje rodoma interaktyvi pasiruošimo trasa. Bakstelėjus tašką atsidaro etapo datos ir trumpas paaiškinimas.
- Kai naujos bėgimo istorijos nepakanka, treneris pritaiko pradinę savaitę pagal klausimyno atsakymus ir šiandienos savijautą.
- Trenerio, pažangos, tikslų, kalendoriaus ir nustatymų ekranuose palikti grafikai, įrašai ir veiksmai, be pasikartojančių paaiškinimų.
- Compare saved calendar distances and recovery readings with bars, open recorded runs from the distance chart, and see recording charts before secondary activity metrics.
- See running evidence, forecast ranges and the race preparation timeline as compact visuals, with methods on demand.
- The adaptive coach distinguishes 5K, 10K, half-marathon and marathon preparation and offers a speed, endurance or balanced priority.
- Dark is now the default throughout RUNN; existing appearance choices remain available in Settings.
- A shorter adaptive coach view groups optional inputs under settings and can offer brief easy calibration after a positive same-day check-in when verified training history is sparse.
- The Balanced (default) plan now follows Runn's 8-week half-marathon block: 3–4 runs a week with a rest day between, strictly easy recovery runs, one rotating quality session (800 m / 400 m repeats, reps at half-marathon effort, threshold or a long tempo) and a Z2 long run.
- Explore plans opens as a side drawer instead of a pop-up.
- Only trainers (and admins) can create plans; runners pick from the catalog.
- Plano peržiūroje galima pasirinkti kiekvieną treniruotę ir matyti jos paskirtį, atlikimo nurodymus, tempą bei kitus turimus rodiklius.
- Adaptyvaus trenerio savaitės plane galima pasirinkti treniruotę ir matyti jos paskirtį, atlikimo būdą bei pagrįstus tempo, pulso, pastangų ir atkarpų rodiklius.

## [0.2.0] - 2026-12-19

### Added
- Training plan catalog: pick a training style (sprints, long & easy, mixed…) for the Runn trainer in Settings → Trainer or in the welcome wizard. Your level and goal still set how much you run; a plan that can't get you to your goal race says so in one line and puts the goal at risk.
- Anyone can create a plan (Plans page): session mix, lengths, intensity, rhythm, progression, signature workouts and a 4-week sample preview for a test runner. Admins approve plans before runners see them (Admin → Training plans); edits to an approved plan stay off the catalog until approved again.
- Star ratings for a plan after 2 weeks on it, shown per runner level once a level has 5 ratings.
- Missed sessions on a catalog plan follow the plan's rules: key sessions move to the next free day of the week (never next to another hard day unless the plan allows it), others are skipped.
- Race goals: search public running events or keep a manually entered race name. Selecting an event also fills its published date.
- WHOOP: connect in Data sources; imports workouts, sleep, resting HR, HRV, recovery % and strain; red recovery counts towards readiness (#7). Needs `WHOOP_CLIENT_ID` / `WHOOP_CLIENT_SECRET` (docs/WHOOP.md).
- Suunto: connect in Data sources; imports workouts (with recordings), sleep and Resources, and receives Suunto's webhooks (#8). Needs Suunto partner access and `SUUNTO_*` keys (docs/SUUNTO.md).
- Oura Ring: connect in Data sources; imports sleep, HRV, resting HR, readiness, body temperature and workouts; low readiness or a raised temperature counts towards readiness (#9). Needs `OURA_CLIENT_ID` / `OURA_CLIENT_SECRET` (README).
- Sleep: bedtime, wake-up, the watch's sleep need and sleep stages from Garmin; tap Sleep for the last 7 nights by the hour, sleep debt and tonight's bedtime. Goal card explains how the prediction is worked out. (Work that ran on the server but was never committed.)

## [0.1.0] - 2026-12-18

First tagged version: everything built up to now.

### Added
- Runners and trainers: plans in a calendar next to what was actually run, plan adherence, fitness and goal-race predictions.
- Garmin and Strava sync; send the next 6 weeks of workouts to Garmin Connect (intervals as steps).
- Activity details drawer with every recorded data point, splits, laps, zones and the route.
- Sleep and recovery from Garmin (sleep, resting HR, HRV, Body Battery), retried up to 5 times when last night is missing.
- Runn trainer subscription (Stripe): daily recommendation and Auto mode, activity insights, calendar insights, plan writing, nutrition on Today. Runners can leave it and come back.
- New-runner wizard, Google/Apple sign-in, Google Calendar feed, Lithuanian and English.
- Admin: overview, users and groups, cards per group, Runn trainer, training intensity, translations, sync and Claude request logs.
- Deployment guides for Hostinger and Oracle Cloud, daily database backups.
- Versioning: the app version (package.json) and git commit are shown at the bottom of Admin and logged when the server starts.
- CHANGELOG, release scripts (`npm run release:patch|minor|major`) and GitHub Actions: checks on every pull request, and a GitHub Release for every version tag.

### Changed
- Welcome wizard: tapping an answer moves on; only a back arrow (#6).

### Security
- Sign-in rate limiting, equal timing for unknown emails, security headers.

[Unreleased]: https://github.com/itsQud/runn-app/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/itsQud/runn-app/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/itsQud/runn-app/releases/tag/v0.1.0
