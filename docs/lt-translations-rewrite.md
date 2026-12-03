# Runn: Lithuanian copy for rewriting

You are rewriting the Lithuanian (LT) text of **Runn**, a running app. Runners connect Garmin or Strava and train with a personal trainer and/or the **Runn trainer** (an AI trainer subscription, 8,90 €/month) that reads every run and every night of sleep, recommends the day and writes training plans. Trainers use the same app to manage their runners.

## Your task

Rewrite every Lithuanian **value** so it reads as sharp, catchy, modern Lithuanian: short, confident, alive, the way a good sports brand talks to runners. Not a literal translation of the English. Not stiff, bureaucratic or machine-sounding.

## Hard rules (the app breaks if these are ignored)

1. **Never change the keys.** The key (left side) is the English source text and is used by the code to find your text. Copy keys byte for byte, including curly quotes `’ “ ”`, dots and spaces.
2. **Keep every placeholder** exactly as written: `{n}`, `{name}`, `{time}`, `{field}`, `{price}`, `{v}` etc. Same spelling, same braces. You may move them within the sentence.
3. **Plural entries are arrays of three forms**: `[one (1, 21, 31…), few (2–9, 22–29…), other (0, 10–20, 30…)]`. Keep all three, in that order, e.g. `["{n} bėgimas", "{n} bėgimai", "{n} bėgimų"]`.
4. **Gender-neutral.** The runner can be any gender. Avoid gendered participles and adjectives about the person (no “pavargęs/pavargusi”, “prisijungęs”, “neatsigavęs”). Use neutral forms: “Prastas atsigavimas”, “Miegota tik {time}”, imperatives, nouns.
5. **Address the user politely with “jūs”** (imperatives in the plural: “Prisijunkite”, “Pradėkite”). Same tone everywhere.
6. **Respect length.** Buttons, tabs, menu items, badges and labels must stay as short as the current text or shorter. Headlines and landing-page copy can be punchier and may change shape; body sentences should not get longer.
7. **Keep product names** as they are: Runn, Runn treneris, Garmin, Strava, Google, Apple, Stripe, Google Calendar. Keep units and number formats (km, min/km, bpm, 8,90 €).
8. **Errors and validation messages** stay clear and calm: say what happened and what to do. Catchy is fine, cute is not.
9. **Running terms**: use natural Lithuanian runner language (lengvas bėgimas, intervalai, tempas, ilgas bėgimas, atsigavimas, pulsas, ŠSD). Do not invent slang that runners would not recognise.
10. Do not translate or rewrite keys in sections marked “looked up quietly” beyond fixing obvious mistakes: they are activity-type names and must stay plain.

## What to return

Return **the same Markdown structure**: every `###` section heading unchanged, each followed by one ```json block with **all the same keys** and your rewritten values. Do not drop, merge, add or reorder keys. Valid JSON only inside the blocks (double quotes, escaped `"` inside strings, no trailing commas).

If an entry is already as good as it gets, keep it.

Optionally, after the last section, add a short list of the 10 changes you are proudest of (English key → old LT → new LT) so a human can sanity-check the voice.

## Context per section

- **App · …** sections: text shown in the web app (runner and trainer screens). “Landing page” is the public marketing page: the place for the boldest copy.
- **Server · …** sections: messages from the server (errors, plan texts, notifications) and names of generated sessions.
- “Text the server saves into plans” appears inside saved training plans; keep it neutral and informative.

---

## Texts (1149 entries)

### App · App shell & navigation

```json
{
  "Runn · training plans that know if they work": "Runn · treniruočių planai, kurie parodo, ar veikia",
  "This page doesn’t exist": "Tokio puslapio nėra",
  "Go home": "Į pradžią",
  "Starting Runn…": "Paleidžiamas Runn…",
  "Can’t reach the app server": "Nepavyksta pasiekti programos serverio",
  "Try again": "Bandyti dar kartą",
  "Roster": "Bėgikai",
  "Settings": "Nustatymai",
  "Today": "Šiandien",
  "Calendar": "Kalendorius",
  "Activities": "Veiklos",
  "Progress": "Pažanga",
  "Runn home": "Runn pradžia",
  "Profile & settings": "Profilis ir nustatymai",
  "Sign out": "Atsijungti",
  "Main": "Pagrindinis meniu",
  "Trainer workspace": "Trenerio erdvė",
  "Runner workspace": "Bėgiko erdvė",
  "Runner": "Bėgikas",
  "Trainer": "Treneris",
  "Runner session": "Bėgiko sesija",
  "Trainer session": "Trenerio sesija",
  "Language": "Kalba",
  "Demo": "Demo",
  "Close": "Uždaryti",
  "Loading…": "Įkeliama…",
  "Cannot reach the app server. Is it running (npm run dev)?": "Nepavyksta pasiekti programos serverio. Ar jis paleistas (npm run dev)?",
  "Request failed ({status}).": "Užklausa nepavyko ({status})."
}
```

### App · Time & formatting

```json
{
  "never": "niekada",
  "just now": "ką tik",
  "{n} min ago": "prieš {n} min.",
  "{n} h ago": "prieš {n} val.",
  "{n} days ago": [
    "prieš {n} dieną",
    "prieš {n} dienas",
    "prieš {n} dienų"
  ]
}
```

### App · Workout kinds, statuses, labels

```json
{
  "Easy": "Lengvas",
  "Recovery": "Atsigavimas",
  "Long": "Ilgas",
  "Tempo": "Tempas",
  "Intervals": "Intervalai",
  "Race": "Varžybos",
  "Rest": "Poilsis",
  "Half marathon": "Pusmaratonis",
  "Marathon": "Maratonas",
  "Easy run": "Lengvas bėgimas",
  "Recovery run": "Atsigavimo bėgimas",
  "Long run": "Ilgas bėgimas",
  "Tempo run": "Tempo bėgimas",
  "Easy run (low day)": "Lengvas bėgimas (lengva diena)",
  "Race day": "Varžybų diena",
  "Completed": "Atlikta",
  "Partly done": "Atlikta iš dalies",
  "Missed": "Praleista",
  "Excused": "Pateisinta",
  "Unplanned run": "Neplanuotas bėgimas",
  "Rested": "Ilsėtasi",
  "Planned": "Suplanuota",
  "On plan": "Pagal planą",
  "Partly on plan": "Iš dalies pagal planą",
  "Off plan": "Ne pagal planą",
  "Cross-training": "Kita veikla",
  "On track": "Pavyks",
  "Within reach": "Pasiekiama",
  "At risk": "Rizikinga",
  "Not enough data": "Per mažai duomenų"
}
```

### App · Activities

```json
{
  "Distance": "Atstumas",
  "Time": "Laikas",
  "Pace": "Tempas",
  "Avg HR": "Vid. pulsas",
  "{n} bpm": "{n} k./min.",
  "Elevation": "Pakilimas",
  "Calories": "Kalorijos",
  "Loading activities…": "Įkeliamos veiklos…",
  "No activities yet": "Veiklų dar nėra",
  "No activities yet.": "Veiklų dar nėra.",
  "Show more": "Rodyti daugiau",
  "Last {n} activities": [
    "Paskutinė {n} veikla",
    "Paskutinės {n} veiklos",
    "Paskutinės {n} veiklų"
  ],
  "{matched} of {n} runs matched the plan": [
    "{matched} iš {n} bėgimo atitiko planą",
    "{matched} iš {n} bėgimų atitiko planą",
    "{matched} iš {n} bėgimų atitiko planą"
  ],
  "Imported from Garmin & Strava": "Importuota iš Garmin ir Strava",
  "Connect Garmin or Strava and your runs will show up here.": "Prijunkite Garmin arba Strava ir jūsų bėgimai atsiras čia.",
  "Connect a data source": "Prijungti duomenų šaltinį"
}
```

### App · Runn coach

```json
{
  "Runn coach": "Runn treneris",
  "Simple Runn program": "Paprasta Runn programa",
  "AI coach": "DI treneris",
  "Mix it up": "Įvairiai",
  "Sprints": "Sprintai",
  "Hills": "Įkalnės",
  "The AI coach runs on Claude by Anthropic and needs an Anthropic account with billing set up. Create a key at": "DI treneris veikia su Anthropic „Claude“ ir reikalauja Anthropic paskyros su įjungtu atsiskaitymu. Sukurkite raktą",
  "and add some credit under Plans & Billing. Each plan costs about {price}. The key stays on this app’s server and is never shown again.": "ir skiltyje „Plans & Billing“ papildykite kreditą. Vienas planas kainuoja apie {price}. Raktas lieka šios programos serveryje ir daugiau nerodomas.",
  "Anthropic API key": "Anthropic API raktas",
  "Checking…": "Tikrinama…",
  "Save key": "Išsaugoti raktą",
  "This usually takes under a minute. You can keep this window open.": "Paprastai tai užtrunka mažiau nei minutę. Šį langą galite palikti atvertą.",
  "Reading your last six weeks of runs…": "Skaitomi paskutinių šešių savaičių bėgimai…",
  "Checking how closely you followed the plan…": "Tikrinama, kaip laikėtės plano…",
  "Working out your training paces…": "Skaičiuojami treniruočių tempai…",
  "Fitting sessions around the days you marked…": "Treniruotės derinamos prie pažymėtų dienų…",
  "Writing the plan…": "Rašomas planas…",
  "Get a new plan": "Gauti naują planą",
  "Built from your recent runs, fitness, plan adherence and the days you marked.": "Sudaroma pagal jūsų naujausius bėgimus, formą, plano laikymąsi ir pažymėtas dienas.",
  "Cancel": "Atšaukti",
  "Write my plan": "Sudaryti planą",
  "Who writes the plan": "Kas sudaro planą",
  "Free. Runs inside Runn, no account or key needed. Rule-based, ready instantly.": "Nemokama. Veikia pačioje Runn, nereikia paskyros ar rakto. Pagal taisykles, paruošiama akimirksniu.",
  "Reads your notes too. About {price} per plan, billed to your Anthropic account.": "Atsižvelgia ir į jūsų pastabas. Apie {price} už planą, apmokama iš jūsų Anthropic paskyros.",
  "Needs an Anthropic API key with billing. Add one in Settings → Coach.": "Reikia Anthropic API rakto su atsiskaitymu. Pridėkite jį skiltyje Nustatymai → Treneris.",
  "Set up the AI coach": "Nustatyti DI trenerį",
  "No goal race set, so the plan builds general fitness.": "Tikslinės varžybos nenustatytos, todėl planas gerins bendrą formą.",
  "Set a goal to train toward a race.": "Nustatykite tikslą, kad ruoštumėtės varžyboms.",
  "How far ahead": "Kiek į priekį",
  "{n} weeks": [
    "{n} savaitė",
    "{n} savaitės",
    "{n} savaičių"
  ],
  "Training days per week": "Treniruočių dienų per savaitę",
  "Favourite speed work": "Mėgstamos greičio treniruotės",
  "Long run on": "Ilgo bėgimo diena",
  "Coach decides": "Sprendžia treneris",
  "Sunday (default)": "Sekmadienį (numatyta)",
  "Anything your coach should know?": "Ką treneris turėtų žinoti?",
  "(optional)": "(neprivaloma)",
  "e.g. Left calf is a bit tight. I can only run before work on weekdays.": "pvz., Kiek įsitempęs kairysis blauzdos raumuo. Darbo dienomis galiu bėgti tik prieš darbą.",
  "Nothing changes in your calendar until you approve the plan. Days marked “can’t train” always stay free.": "Kalendoriuje niekas nepasikeis, kol nepatvirtinsite plano. Dienos, pažymėtos „negaliu treniruotis“, visada lieka laisvos.",
  "Open Anthropic billing": "Atverti Anthropic atsiskaitymą",
  "Use the free Simple Runn program": "Naudoti nemokamą Paprastą Runn programą",
  "Week {n}": "{n} savaitė",
  "{n} runs": [
    "{n} bėgimas",
    "{n} bėgimai",
    "{n} bėgimų"
  ],
  "Rest week": "Poilsio savaitė",
  "Your new plan is in your calendar: {n} sessions.": [
    "Naujas planas jūsų kalendoriuje: {n} treniruotė.",
    "Naujas planas jūsų kalendoriuje: {n} treniruotės.",
    "Naujas planas jūsų kalendoriuje: {n} treniruočių."
  ],
  "Plan discarded. Your calendar is unchanged.": "Planas atmestas. Kalendorius nepakeistas.",
  "Your new plan": "Jūsų naujas planas",
  "Current plan": "Dabartinis planas",
  "by {name}": "sudarė {name}",
  "Discard": "Atmesti",
  "Change & retry": "Keisti ir bandyti vėl",
  "Adding…": "Pridedama…",
  "Add to my calendar": "Įrašyti į kalendorių",
  "Your recent running:": "Jūsų pastarieji bėgimai:",
  "Replaces {n} sessions already planned for these dates.": [
    "Pakeičia {n} šioms dienoms jau suplanuotą treniruotę.",
    "Pakeičia {n} šioms dienoms jau suplanuotas treniruotes.",
    "Pakeičia {n} šioms dienoms jau suplanuotų treniruočių."
  ],
  "Written by AI from your data; this plan cost about {cost} on your Anthropic account.": "Parašė DI pagal jūsų duomenis; šis planas jūsų Anthropic paskyrai kainavo apie {cost}.",
  "Written by AI from your data.": "Parašė DI pagal jūsų duomenis.",
  "Built by the Simple Runn program from your data: free, and it never leaves this app.": "Sudarė Paprasta Runn programa pagal jūsų duomenis: nemokamai, ir duomenys neišeina iš programos.",
  "It can’t feel how your body is doing, so listen to it and mark low days when you need them. You can edit any day after adding the plan.": "Planas nejaučia, kaip jaučiasi jūsų kūnas, todėl įsiklausykite į jį ir prireikus pažymėkite lengvas dienas. Įrašę planą galėsite keisti bet kurią dieną.",
  "A new plan is ready for you to review": "Naujas planas paruoštas peržiūrai",
  "Review plan": "Peržiūrėti planą",
  "written {ago}": "sudarytas {ago}",
  "runs until {date}": "galioja iki {date}",
  "Your plan has ended.": "Jūsų planas baigėsi.",
  "Your plan ends in {n} days.": [
    "Jūsų planas baigiasi po {n} dienos.",
    "Jūsų planas baigiasi po {n} dienų.",
    "Jūsų planas baigiasi po {n} dienų."
  ],
  "Ask for the next block.": "Paprašykite kito ciklo.",
  "Re-plan from my latest runs": "Perplanuoti pagal naujausius bėgimus",
  "See the plan": "Žiūrėti planą",
  "Get a plan built around your recent running": "Gaukite planą, sudarytą pagal jūsų pastaruosius bėgimus",
  "Your coach looks at your last six weeks, your fitness and your goal race, then writes the next weeks. The Simple Runn program is free and built in; the AI coach is optional. You approve the plan before anything changes.": "Treneris peržiūri jūsų paskutines šešias savaites, formą ir tikslines varžybas, tada sudaro kitų savaičių planą. Paprasta Runn programa yra nemokama ir integruota; DI treneris – pasirinktinai. Planą patvirtinate jūs, prieš ką nors pakeičiant.",
  "Your coach looks at your last six weeks, your fitness and how you’ve been training, then writes the next weeks. The Simple Runn program is free and built in; the AI coach is optional. You approve the plan before anything changes.": "Treneris peržiūri jūsų paskutines šešias savaites, formą ir tai, kaip treniravotės, tada sudaro kitų savaičių planą. Paprasta Runn programa yra nemokama ir integruota; DI treneris – pasirinktinai. Planą patvirtinate jūs, prieš ką nors pakeičiant.",
  "Get my plan": "Gauti planą"
}
```

### App · Calendar & day editor

```json
{
  "Remove all planned workouts from tomorrow on? Past days stay as they are.": "Pašalinti visas suplanuotas treniruotes nuo rytojaus? Praėjusios dienos liks nepakeistos.",
  "Removed {n} planned days.": [
    "Pašalinta {n} suplanuota diena.",
    "Pašalintos {n} suplanuotos dienos.",
    "Pašalinta {n} suplanuotų dienų."
  ],
  "Previous month": "Ankstesnis mėnuo",
  "Next month": "Kitas mėnuo",
  "Clear upcoming": "Išvalyti būsimas",
  "Build plan": "Sudaryti planą",
  "Ran": "Nubėgta",
  "Availability notes": "Prieinamumo žymos",
  "Tap a day to mark it as low intensity or can’t train.": "Bakstelėkite dieną, kad pažymėtumėte mažą intensyvumą arba „negaliu treniruotis“.",
  "Click a day to plan or edit a workout.": "Spustelėkite dieną, kad suplanuotumėte ar pakeistumėte treniruotę.",
  "Loading calendar…": "Įkeliamas kalendorius…",
  "Week": "Savaitė",
  "of {distance}": "iš {distance}",
  "Can’t train": "Negaliu treniruotis",
  "Low": "Lengvai",
  "No workout": "Treniruotės nėra",
  "Low intensity": "Mažas intensyvumas",
  "Ran {distance}": "Nubėgta {distance}",
  "Legend": "Žymėjimai",
  "Write pace as m:ss per {unit}, e.g. 5:30.": "Tempą rašykite m:ss per {unit}, pvz., 5:30.",
  "Workout type": "Treniruotės tipas",
  "Title": "Pavadinimas",
  "Distance ({unit})": "Atstumas ({unit})",
  "Time (min)": "Laikas (min.)",
  "Pace (/{unit})": "Tempas (/{unit})",
  "Notes for the runner": "Pastabos bėgikui",
  "Warm up 2 km · 5 × 1 km at 4:30 · cool down": "Apšilimas 2 km · 5 × 1 km 4:30 tempu · atvėsimas",
  "Remove": "Pašalinti",
  "Saving…": "Saugoma…",
  "Save workout": "Išsaugoti treniruotę",
  "Edit": "Keisti",
  "Nothing planned.": "Nieko nesuplanuota.",
  "Done": "Atlikta",
  "No activity recorded.": "Veikla neužfiksuota.",
  "Availability": "Prieinamumas",
  "How do you feel about this day?": "Kaip jaučiatės šią dieną?",
  "Can train": "Galiu treniruotis",
  "Note (optional)": "Pastaba (neprivaloma)",
  "Note for your trainer": "Pastaba treneriui",
  "e.g. Work trip, sore calf": "pvz., Komandiruotė, skauda blauzdą",
  "Save availability": "Išsaugoti",
  "Asked for low intensity": "Prašyta mažo intensyvumo",
  "Past days can’t be changed.": "Praėjusių dienų keisti negalima.",
  "No availability notes.": "Prieinamumo žymų nėra.",
  "Build a plan toward the goal": "Sudaryti planą tikslui",
  "Building…": "Sudaroma…",
  "target": "tikslas",
  "Base → build → peak → taper, starting from the runner’s current weekly volume.": "Bazė → krūvio didinimas → pikas → krūvio mažinimas, pradedant nuo dabartinės bėgiko savaitės apimties.",
  "Paces come from the target time (easy, long, tempo, intervals).": "Tempai skaičiuojami pagal tikslinį laiką (lengvas, ilgas, tempo, intervalai).",
  "Days marked “can’t train” stay empty; “low intensity” days become short easy runs.": "Dienos su žyma „negaliu treniruotis“ lieka tuščios; „mažo intensyvumo“ dienos tampa trumpais lengvais bėgimais.",
  "You can change any day afterwards.": "Vėliau galėsite pakeisti bet kurią dieną.",
  "Start on": "Pradžia",
  "Replace workouts already planned in this period": "Pakeisti šiam laikotarpiui jau suplanuotas treniruotes",
  "Leave unticked to only fill empty days.": "Nepažymėję užpildysite tik tuščias dienas.",
  "Set a goal race first (on the Progress tab). The plan is built toward it.": "Pirmiausia nustatykite tikslines varžybas (skiltyje Pažanga). Planas sudaromas joms.",
  "Added {n} days to the plan.": [
    "Į planą pridėta {n} diena.",
    "Į planą pridėtos {n} dienos.",
    "Į planą pridėta {n} dienų."
  ]
}
```

### App · Goal

```json
{
  "No goal race yet": "Tikslinių varžybų dar nėra",
  "Set a race and target time to get a prediction and a plan.": "Nustatykite varžybas ir tikslinį laiką – gausite prognozę ir planą.",
  "Your trainer will set a goal race and target time.": "Tikslines varžybas ir laiką nustatys jūsų treneris.",
  "Set goal": "Nustatyti tikslą",
  "Goal race": "Tikslinės varžybos",
  "{n} days to go": [
    "liko {n} diena",
    "liko {n} dienos",
    "liko {n} dienų"
  ],
  "Race day!": "Varžybų diena!",
  "Race has passed": "Varžybos jau įvyko",
  "Edit goal": "Keisti tikslą",
  "Target": "Tikslas",
  "Predicted": "Prognozė",
  "Predicted on race day": "Prognozė varžybų dieną",
  "Right on target": "Tiksliai pagal tikslą",
  "{time} slower than target": "{time} lėčiau nei tikslas",
  "{time} faster than target": "{time} greičiau nei tikslas",
  "If the race were today": "Jei varžybos būtų šiandien",
  "Why": "Kodėl",
  "Helps: ": "Padeda: ",
  "Holds back: ": "Stabdo: ",
  "Estimate based on recent training (Daniels VDOT model with heart rate, volume and plan adherence). It updates as new runs come in.": "Įvertis pagal pastarąsias treniruotes (Danielso VDOT modelis su pulsu, apimtimi ir plano laikymusi). Atsinaujina gavus naujų bėgimų.",
  "Write the target time as h:mm:ss (e.g. 3:30:00) or mm:ss.": "Tikslinį laiką rašykite h:mm:ss (pvz., 3:30:00) arba mm:ss.",
  "Enter the race distance.": "Įveskite varžybų atstumą.",
  "Remove this goal? The plan stays, but there will be no prediction.": "Pašalinti šį tikslą? Planas liks, bet prognozės nebebus.",
  "Set a goal race": "Nustatyti tikslines varžybas",
  "The prediction compares the runner’s training with this target.": "Prognozė lygina bėgiko treniruotes su šiuo tikslu.",
  "Remove goal": "Pašalinti tikslą",
  "Save goal": "Išsaugoti tikslą",
  "e.g. Vilnius Marathon": "pvz., Vilniaus maratonas",
  "Race date": "Varžybų data",
  "Other": "Kitas",
  "Distance in {unit}": "Atstumas, {unit}",
  "Target time": "Tikslinis laikas",
  "(h:mm:ss)": "(h:mm:ss)"
}
```

### App · Progress

```json
{
  "Crunching the numbers…": "Skaičiuojama…",
  "Plan adherence {pct}": "Plano laikymasis {pct}",
  "Plan adherence": "Plano laikymasis",
  "Last 6 weeks": "Paskutinės 6 savaitės",
  "{done} done · {partly} partly · {missed} missed": "atlikta {done} · iš dalies {partly} · praleista {missed}",
  "{n} excused": "pateisinta {n}",
  "Avg per week": "Vid. per savaitę",
  "last 6 weeks": "per 6 savaites",
  "Longest run": "Ilgiausias bėgimas",
  "Fitness score": "Formos balas",
  "from heart rate": "pagal pulsą",
  "from pace": "pagal tempą",
  "needs runs of 20+ min": "reikia 20+ min. bėgimų",
  "Unplanned runs": "Neplanuoti bėgimai",
  "Weekly distance": "Savaitės atstumas",
  "Planned versus actual distance per week": "Suplanuotas ir nubėgtas atstumas per savaitę",
  "Week of {date}": "Savaitė nuo {date}",
  "Planned {distance}": "Suplanuota {distance}",
  "Adherence {pct}": "Laikymasis {pct}",
  "Fitness trend": "Formos kitimas",
  "Fitness score (VDOT) per week over the last 12 weeks": "Formos balas (VDOT) per paskutines 12 savaičių",
  "Fitness score {vdot}": "Formos balas {vdot}",
  "Needed for goal {vdot}": "Tikslui reikia {vdot}",
  "Not enough runs of 20+ minutes yet to show a trend.": "Kol kas per mažai 20+ min. bėgimų, kad būtų matoma tendencija.",
  "Weekly adherence": "Laikymasis pagal savaites",
  "no plan": "nėra plano",
  "Race predictions today": "Varžybų prognozės šiandien",
  "Predicted race times from current fitness": "Prognozuojami varžybų laikai pagal dabartinę formą",
  "Predictions appear after a few runs of 20+ minutes.": "Prognozės atsiras po kelių 20+ min. bėgimų.",
  "From current fitness, assuming race-specific training.": "Pagal dabartinę formą, darant prielaidą, kad ruošiamasi konkrečioms varžyboms.",
  "How it’s going": "Kaip sekasi"
}
```

### App · Activity details drawer

```json
{
  "avg": "vid.",
  "Route": "Maršrutas",
  "Grade adjusted pace": "Tempas pagal nuolydį",
  "Heart rate": "Pulsas",
  "bpm": "k./min.",
  "Running power": "Bėgimo galia",
  "Cadence": "Kadencija",
  "spm": "ž./min.",
  "Ground contact time": "Kontakto su žeme laikas",
  "Ground contact balance (left)": "Kontakto balansas (kairė)",
  "Vertical oscillation": "Vertikalus svyravimas",
  "Vertical ratio": "Vertikalus santykis",
  "Stride length": "Žingsnio ilgis",
  "Respiration rate": "Kvėpavimo dažnis",
  "brpm": "įkv./min.",
  "Performance condition": "Formos būklė",
  "Temperature": "Temperatūra",
  "Grade": "Nuolydis",
  "Stamina": "Ištvermė",
  "Potential stamina": "Galima ištvermė",
  "Body Battery": "Body Battery",
  "Zone {n}": "{n} zona",
  "Power": "Galia",
  "Elev. gain": "Pakilimas",
  "Loading the recording…": "Įkeliamas įrašas…",
  "Avg pace": "Vid. tempas",
  "max {n} bpm": "maks. {n} k./min.",
  "max {n} W": "maks. {n} W",
  "Normalized power": "Normalizuota galia",
  "Elevation gain": "Bendras pakilimas",
  "Aerobic training effect": "Aerobinis poveikis",
  "Anaerobic training effect": "Anaerobinis poveikis",
  "Training stress score": "Krūvio balas (TSS)",
  "Relative effort": "Santykinės pastangos",
  "No detailed recording is available for this activity.": "Šiai veiklai išsamaus įrašo nėra.",
  "Recording": "Įrašas",
  "{n} data points · hover a chart to compare": "{n} matavimų · užveskite ant grafiko, kad palygintumėte",
  "X axis": "X ašis",
  "Heart rate zones": "Pulso zonos",
  "Zones are % of your max heart rate ({n} bpm).": "Zonos skaičiuojamos nuo jūsų maksimalaus pulso ({n} k./min.).",
  "Splits": "Atkarpos",
  "Kilometre splits": "Kilometrų atkarpos",
  "Laps from the device": "Įrenginio ratai",
  "Demo activity: the recording is generated for trying out this screen.": "Demo veikla: įrašas sugeneruotas, kad galėtumėte išbandyti šį ekraną.",
  "Open details: {name}": "Atverti išsamiau: {name}",
  "Details and charts": "Išsamiau ir grafikai"
}
```

### App · Google Calendar

```json
{
  "Your planned workouts in Google Calendar, Apple Calendar or Outlook": "Suplanuotos treniruotės Google, Apple kalendoriuje ar Outlook",
  "Runn makes a private calendar link with every planned workout. Google Calendar subscribes to it and updates by itself when your plan changes (usually within a few hours).": "Runn sukuria privačią kalendoriaus nuorodą su visomis suplanuotomis treniruotėmis. Google Calendar ją prenumeruoja ir pats atsinaujina, kai planas pasikeičia (paprastai per kelias valandas).",
  "Create calendar link": "Sukurti kalendoriaus nuorodą",
  "Add to Google Calendar": "Pridėti į Google Calendar",
  "Apple Calendar / Outlook": "Apple kalendorius / Outlook",
  "Private calendar link": "Privati kalendoriaus nuoroda",
  "Google Calendar fetches the link from Google’s servers, so it works once Runn is online. On this computer you can already add it to Apple Calendar.": "Google Calendar nuorodą atsisiunčia iš Google serverių, todėl ji veiks, kai Runn bus internete. Šiame kompiuteryje jau dabar galite ją pridėti į Apple kalendorių.",
  "Anyone with the link can see your plan. If you shared it by mistake, make a new one; the old link stops working.": "Kas turi nuorodą, gali matyti jūsų planą. Jei ja netyčia pasidalijote, sukurkite naują – senoji nustos veikti.",
  "Make a new link? The old one stops working and calendars subscribed to it must be added again.": "Sukurti naują nuorodą? Senoji nustos veikti, ir ją prenumeruojančius kalendorius reikės pridėti iš naujo.",
  "Make a new link": "Sukurti naują nuorodą",
  "Turn off the calendar link? Subscribed calendars stop updating.": "Išjungti kalendoriaus nuorodą? Prenumeruojantys kalendoriai nustos atsinaujinti.",
  "Turn off": "Išjungti"
}
```

### App · Send plan to Garmin

```json
{
  "New": "Nauja",
  "Changed": "Pakeista",
  "Removed": "Pašalinta",
  "On watch": "Laikrodyje",
  "Garmin was already up to date.": "Garmin jau buvo atnaujintas.",
  "Some days could not be sent: {days}": "Kai kurių dienų išsiųsti nepavyko: {days}",
  "Send your plan to your Garmin watch": "Siųskite planą į savo Garmin laikrodį",
  "Connect Garmin and your planned workouts appear in Garmin Connect and on your watch.": "Prijunkite Garmin, ir suplanuotos treniruotės atsiras Garmin Connect bei jūsų laikrodyje.",
  "Garmin is up to date": "Garmin atnaujintas",
  "No planned workouts in the next 6 weeks.": "Per artimiausias 6 savaites suplanuotų treniruočių nėra.",
  "last sent {ago}": "paskutinį kartą siųsta {ago}",
  "never sent": "dar nesiųsta",
  "Hide details": "Slėpti išsamiau",
  "Show details": "Rodyti išsamiau",
  "Sending…": "Siunčiama…",
  "Send to Garmin": "Siųsti į Garmin",
  "was {title}": "buvo „{title}“",
  "Sent {n} changes to Garmin.": [
    "Į Garmin išsiųstas {n} pakeitimas.",
    "Į Garmin išsiųsti {n} pakeitimai.",
    "Į Garmin išsiųsta {n} pakeitimų."
  ],
  "{n} changes since the last send to Garmin": [
    "{n} pakeitimas nuo paskutinio siuntimo į Garmin",
    "{n} pakeitimai nuo paskutinio siuntimo į Garmin",
    "{n} pakeitimų nuo paskutinio siuntimo į Garmin"
  ],
  "{n} new": [
    "{n} nauja",
    "{n} naujos",
    "{n} naujų"
  ],
  "{n} changed": [
    "{n} pakeista",
    "{n} pakeistos",
    "{n} pakeistų"
  ],
  "{n} removed": [
    "{n} pašalinta",
    "{n} pašalintos",
    "{n} pašalintų"
  ],
  "{n} on your watch": [
    "{n} laikrodyje",
    "{n} laikrodyje",
    "{n} laikrodyje"
  ]
}
```

### App · Sync

```json
{
  "Some data couldn’t sync: {errors}": "Dalies duomenų sinchronizuoti nepavyko: {errors}",
  "Syncing…": "Sinchronizuojama…",
  "Sync now": "Sinchronizuoti",
  "Last synced {ago}": "Paskutinį kartą sinchronizuota {ago}"
}
```

### App · Wizards & data sources

```json
{
  "Connect Garmin": "Prijungti Garmin",
  "Overview": "Apžvalga",
  "Sign in": "Prisijungti",
  "Next": "Toliau",
  "Finish": "Baigti",
  "Back": "Atgal",
  "Connecting…": "Jungiamasi…",
  "Verify": "Patvirtinti",
  "Connect": "Prijungti",
  "Bring your Garmin runs, heart rate and recovery data into your training.": "Perkelkite savo Garmin bėgimus, pulso ir atsigavimo duomenis į treniruotes.",
  "Activities with distance, pace and heart rate": "Veiklos su atstumu, tempu ir pulsu",
  "Daily resting heart rate": "Kasdienis ramybės pulsas",
  "Your password goes to Garmin once to sign in and is never saved. We keep only a sign-in token, which you can remove any time by disconnecting.": "Slaptažodis vieną kartą perduodamas Garmin prisijungimui ir niekur nesaugomas. Saugome tik prisijungimo žetoną, kurį bet kada pašalinsite atsijungę.",
  "Use the email and password you use for the Garmin Connect app.": "Naudokite el. paštą ir slaptažodį, kuriuos naudojate Garmin Connect programėlėje.",
  "Garmin email": "Garmin el. paštas",
  "Garmin password": "Garmin slaptažodis",
  "Garmin sent a verification code to your email or phone. Enter it below.": "Garmin išsiuntė patvirtinimo kodą į jūsų el. paštą arba telefoną. Įveskite jį žemiau.",
  "Verification code": "Patvirtinimo kodas",
  "Garmin is connected": "Garmin prijungtas",
  "Signed in as": "Prisijungta kaip",
  "Your activities will appear in your training.": "Jūsų veiklos atsiras treniruotėse.",
  "You chose not to give access on Strava. You can try again whenever you like.": "Strava prieigos nesuteikėte. Galite bandyti dar kartą bet kada.",
  "The Strava sign-in took too long or was opened twice. Please try again.": "Prisijungimas prie Strava užtruko per ilgai arba buvo atvertas du kartus. Bandykite dar kartą.",
  "Strava sign-in did not finish. Please try again.": "Prisijungimas prie Strava nebaigtas. Bandykite dar kartą.",
  "Copied": "Nukopijuota",
  "Copy": "Kopijuoti",
  "One-time setup": "Vienkartinis nustatymas",
  "Connect Strava": "Prijungti Strava",
  "Opening Strava…": "Atidaroma Strava…",
  "Continue to Strava": "Tęsti Strava",
  "Strava needs this app registered once. It takes about a minute, and runners won't see this step again.": "Strava reikia vieną kartą užregistruoti šią programą. Tai užtrunka apie minutę, ir bėgikai šio žingsnio daugiau nematys.",
  "Open": "Atverkite",
  "and sign in.": "ir prisijunkite.",
  "Create an app with these details (anything else can be what you like):": "Sukurkite programą su šiais duomenimis (kitus laukus pildykite kaip norite):",
  "Website": "Svetainė",
  "Copy the Client ID and Client Secret from that page into the boxes below.": "Nukopijuokite iš to puslapio Client ID ir Client Secret į laukelius žemiau.",
  "Next, you'll sign in on Strava and approve access. Then Strava brings you straight back here.": "Toliau prisijungsite prie Strava ir patvirtinsite prieigą. Tada Strava grąžins jus čia.",
  "Read-only access to your activities. We can't post or change anything.": "Prieiga tik skaityti jūsų veiklas. Nieko negalime skelbti ar keisti.",
  "Disconnect any time here or in Strava's settings.": "Atsijungti galite bet kada čia arba Strava nustatymuose.",
  "Strava is connected": "Strava prijungta",
  "Your runs will appear in your training.": "Jūsų bėgimai atsiras treniruotėse.",
  "Connected": "Prijungta",
  "Not connected": "Neprijungta",
  "Could not load the MCP client.": "Nepavyko įkelti MCP kliento.",
  "MCP connection": "MCP ryšys",
  "problem": "problema",
  "checking…": "tikrinama…",
  "{n} tools": [
    "{n} įrankis",
    "{n} įrankiai",
    "{n} įrankių"
  ],
  "Use these to add your Garmin data to Claude or another MCP app.": "Naudokite juos, kad pridėtumėte Garmin duomenis prie Claude ar kitos MCP programos.",
  "Server URL": "Serverio URL",
  "Token": "Žetonas",
  "Hide": "Slėpti",
  "Show": "Rodyti",
  "Data sources": "Duomenų šaltiniai",
  "Connect once; new runs are imported automatically and matched to your plan.": "Prijunkite vieną kartą – nauji bėgimai importuojami automatiškai ir susiejami su planu.",
  "connected {ago}": "prijungta {ago}",
  "Runs, heart rate and recovery": "Bėgimai, pulsas ir atsigavimas",
  "Disconnecting…": "Atjungiama…",
  "Disconnect": "Atjungti",
  "Runs and routes": "Bėgimai ir maršrutai",
  "Could not reach the MCP server. Check the URL, that it is running with HTTP transport, and that it allows requests from this site (CORS).": "Nepavyko pasiekti MCP serverio. Patikrinkite URL, ar serveris veikia su HTTP perdavimu ir ar leidžia užklausas iš šios svetainės (CORS).",
  "The MCP server rejected the token.": "MCP serveris atmetė žetoną."
}
```

### App · Sign in / sign up

```json
{
  "Continue with Google": "Tęsti su Google",
  "Continue with Apple": "Tęsti su Apple",
  "not set up yet": "dar nenustatyta",
  "or with email": "arba el. paštu",
  "Sign-in was cancelled.": "Prisijungimas atšauktas.",
  "The sign-in took too long or was opened twice. Please try again.": "Prisijungimas užtruko per ilgai arba buvo atvertas du kartus. Bandykite dar kartą.",
  "This sign-in option is not set up yet.": "Šis prisijungimo būdas dar nenustatytas.",
  "Your email address with this provider is not verified, so it can’t be used to sign in.": "Jūsų el. pašto adresas pas šį teikėją nepatvirtintas, todėl juo prisijungti negalima.",
  "The provider didn’t share an email address. Please allow email access and try again.": "Teikėjas nepateikė el. pašto adreso. Leiskite prieigą prie el. pašto ir bandykite dar kartą.",
  "Sign-in didn’t work. Please try again or use email and password.": "Prisijungti nepavyko. Bandykite dar kartą arba naudokite el. paštą ir slaptažodį.",
  "Back to sign in": "Atgal į prisijungimą",
  "One last step": "Liko vienas žingsnis",
  "Signed in with Google as {email}": "Prisijungta su Google kaip {email}",
  "Signed in with Apple as {email}": "Prisijungta su Apple kaip {email}",
  "I'm a runner": "Esu bėgikas",
  "Connect Garmin or Strava, follow your plan, track your goal.": "Prijunkite Garmin ar Strava, sekite planą ir tikslą.",
  "I'm a trainer": "Esu treneris",
  "Manage runners, build plans, see who is on track.": "Valdykite bėgikus, kurkite planus, matykite, kam sekasi.",
  "Train with a plan.": "Treniruokitės pagal planą.",
  "Know if it’s working.": "Žinokite, ar jis veikia.",
  "Runs flow in from Garmin and Strava automatically": "Bėgimai automatiškai atkeliauja iš Garmin ir Strava",
  "Your plan, day by day, next to what you actually ran": "Jūsų planas kiekvienai dienai šalia to, ką iš tikrųjų nubėgote",
  "A live prediction for your goal race": "Nuolat atnaujinama tikslinių varžybų prognozė",
  "Predictions are estimates based on your training data.": "Prognozės yra įverčiai pagal jūsų treniruočių duomenis.",
  "Welcome back": "Sveiki sugrįžę",
  "Create your account": "Susikurkite paskyrą",
  "Sign in to see your training.": "Prisijunkite, kad matytumėte savo treniruotes.",
  "It takes less than a minute.": "Tai užtruks mažiau nei minutę.",
  "I am a": "Aš esu",
  "Your name": "Jūsų vardas",
  "Email": "El. paštas",
  "Password": "Slaptažodis",
  "(at least 8 characters)": "(bent 8 simboliai)",
  "Please wait…": "Palaukite…",
  "Create account": "Sukurti paskyrą",
  "New to Runn?": "Pirmą kartą Runn?",
  "Already have an account?": "Jau turite paskyrą?",
  "Create an account": "Susikurti paskyrą"
}
```

### App · Today

```json
{
  "Good morning": "Labas rytas",
  "Good afternoon": "Laba diena",
  "Good evening": "Labas vakaras",
  "Connect Garmin or Strava": "Prijunkite Garmin arba Strava",
  "Your runs will appear here automatically and be matched to your plan.": "Jūsų bėgimai atsiras čia automatiškai ir bus susieti su planu.",
  "at {pace}": "{pace} tempu",
  "Done:": "Atlikta:",
  "Not feeling it?": "Nesijaučiate gerai?",
  "Rest day": "Poilsio diena",
  "Nothing planned": "Nieko nesuplanuota",
  "Enjoy it, or check with your trainer.": "Mėgaukitės arba pasitarkite su treneriu.",
  "Recover well.": "Gerai atsigaukite.",
  "You marked today as “can’t train”": "Šiandieną pažymėjote „negaliu treniruotis“",
  "You marked today as “low intensity”": "Šiandieną pažymėjote „mažas intensyvumas“",
  "This week": "Ši savaitė",
  "This week’s adherence {pct}": "Šios savaitės plano laikymasis {pct}",
  "of {planned} {unit} planned": "iš suplanuotų {planned} {unit}",
  "{done} done · {missed} missed so far": "kol kas atlikta {done} · praleista {missed}",
  "Week at a glance": "Savaitės apžvalga",
  "Full calendar": "Visas kalendorius",
  "Recent activities": "Naujausios veiklos",
  "All activities": "Visos veiklos",
  "Your trainer": "Jūsų treneris",
  "Coach": "Treneris",
  "You’re coaching yourself": "Treniruojatės savarankiškai",
  "Manage": "Tvarkyti",
  "Get a coach": "Pasirinkti trenerį",
  "Your training": "Jūsų treniruotės",
  "Plan by {name}. Mark days you can’t train or want to take easy.": "Planą sudarė {name}. Pažymėkite dienas, kai negalite treniruotis ar norite lengvesnio krūvio.",
  "Plan by your Runn coach. Mark days you can’t train or want to take easy, then re-plan.": "Planą sudarė Runn treneris. Pažymėkite dienas, kai negalite treniruotis ar norite lengvesnio krūvio, tada perplanuokite.",
  "You’re self-coached: build your own plan and edit any day.": "Treniruojatės savarankiškai: susikurkite planą ir keiskite bet kurią dieną."
}
```

### App · Settings

```json
{
  "Profile": "Profilis",
  "Name": "Vardas",
  "Distance units": "Atstumo vienetai",
  "Kilometres": "Kilometrai",
  "Miles": "Mylios",
  "Max heart rate": "Maksimalus pulsas",
  "(optional, bpm)": "(neprivaloma, k./min.)",
  "Found automatically from your runs": "Nustatoma automatiškai pagal jūsų bėgimus",
  "Improves the fitness estimate. Leave empty to use the highest heart rate from your recent activities.": "Patikslina formos įvertį. Palikite tuščią – bus naudojamas didžiausias pastarųjų veiklų pulsas.",
  "Save": "Išsaugoti",
  "Saved": "Išsaugota",
  "Stop using the Runn coach? Your planned workouts stay in your calendar and you can edit them yourself.": "Nebenaudoti Runn trenerio? Suplanuotos treniruotės liks kalendoriuje, ir galėsite jas keisti patys.",
  "Remove the Anthropic API key from this app? The AI coach stops working until a new key is added.": "Pašalinti Anthropic API raktą iš programos? DI treneris neveiks, kol nebus pridėtas naujas raktas.",
  "Runn coach is on": "Runn treneris įjungtas",
  "Ask for a new plan any time on the Today or Calendar page. It is built from your recent runs.": "Naujo plano paprašykite bet kada puslapyje Šiandien arba Kalendorius. Jis sudaromas pagal naujausius bėgimus.",
  "Stop using Runn coach": "Nebenaudoti Runn trenerio",
  "Free · always on": "Nemokama · visada įjungta",
  "Built into Runn. Uses your last six weeks of volume, long runs, plan adherence and fitness to set the next weeks, with lighter weeks, a taper before races and paces from your current fitness. No account, no key, nothing leaves the app.": "Integruota į Runn. Pagal paskutinių šešių savaičių apimtį, ilgus bėgimus, plano laikymąsi ir formą sudaro kitų savaičių planą su lengvesnėmis savaitėmis, krūvio mažinimu prieš varžybas ir tempais pagal dabartinę formą. Jokios paskyros, jokio rakto – duomenys neišeina iš programos.",
  "Optional": "Pasirinktinai",
  "~{price} a plan": "~{price} už planą",
  "Claude reads the same data plus your notes and writes a more personal plan. Needs your own Anthropic account with billing.": "Claude skaito tuos pačius duomenis ir jūsų pastabas, todėl planas asmeniškesnis. Reikia savo Anthropic paskyros su atsiskaitymu.",
  "Using the Anthropic API key from the server’s environment.": "Naudojamas Anthropic API raktas iš serverio aplinkos.",
  "Anthropic API key saved.": "Anthropic API raktas išsaugotas.",
  "Replace key": "Pakeisti raktą",
  "Your trainer manages your plan and goal and can see your activities and availability.": "Jūsų treneris tvarko planą ir tikslą bei mato jūsų veiklas ir prieinamumą.",
  "Stop training with {name}? Your planned workouts stay in your calendar.": "Nebesitreniruoti su {name}? Suplanuotos treniruotės liks kalendoriuje.",
  "Leave trainer": "Palikti trenerį",
  "Human trainer": "Treneris žmogus",
  "Got an invite code from your trainer? They’ll manage your plan and see your training.": "Gavote kvietimo kodą iš trenerio? Jis tvarkys jūsų planą ir matys treniruotes.",
  "Invite code": "Kvietimo kodas",
  "Joining…": "Jungiamasi…",
  "Join": "Prisijungti",
  "No trainer? Runn writes your plan from your recent runs, fitness and goal. The Simple Runn program is free; an AI coach is optional.": "Neturite trenerio? Runn sudarys planą pagal jūsų naujausius bėgimus, formą ir tikslą. Paprasta Runn programa nemokama; DI treneris – pasirinktinai.",
  "Use Runn coach": "Naudoti Runn trenerį",
  "Or skip both and build and edit your own plan in the calendar.": "Arba praleiskite abu ir kurkite bei keiskite planą kalendoriuje patys.",
  "Runners enter this code in their settings to join your roster.": "Bėgikai įveda šį kodą savo nustatymuose ir prisijungia prie jūsų.",
  "Make a new code? The old one stops working; runners already on your roster stay.": "Sukurti naują kodą? Senasis nebeveiks; jau prisijungę bėgikai liks.",
  "New code": "Naujas kodas",
  "Profile & coach": "Profilis ir treneris",
  "Settings sections": "Nustatymų skiltys"
}
```

### App · Trainer

```json
{
  "Invite a runner": "Pakvieskite bėgiką",
  "Share your code. The runner enters it in Settings → Coach and appears here.": "Pasidalykite kodu. Bėgikas įves jį skiltyje Nustatymai → Treneris ir atsiras čia.",
  "{n} missed in the last 7 days": [
    "per 7 dienas praleista {n}",
    "per 7 dienas praleistos {n}",
    "per 7 dienas praleista {n}"
  ],
  "{n} can’t-train days ahead": [
    "artėja {n} diena be treniruočių",
    "artėja {n} dienos be treniruočių",
    "artėja {n} dienų be treniruočių"
  ],
  "{n} low days ahead": [
    "artėja {n} lengva diena",
    "artėja {n} lengvos dienos",
    "artėja {n} lengvų dienų"
  ],
  "Plan ends in {n} days": [
    "Planas baigiasi po {n} dienos",
    "Planas baigiasi po {n} dienų",
    "Planas baigiasi po {n} dienų"
  ],
  "No plan ahead": "Plano į priekį nėra",
  "All good": "Viskas gerai",
  "Your runners": "Jūsų bėgikai",
  "{n} runners": [
    "{n} bėgikas",
    "{n} bėgikai",
    "{n} bėgikų"
  ],
  "Loading your runners…": "Įkeliami bėgikai…",
  "No runners yet": "Bėgikų dar nėra",
  "Share your invite code above. Runners join from their Settings page and then show up here with their plan, progress and goal.": "Pasidalykite aukščiau esančiu kvietimo kodu. Bėgikai prisijungia per savo Nustatymus ir atsiranda čia su planu, pažanga ir tikslu.",
  "Runners": "Bėgikai",
  "On track for goal": "Pasieks tikslą",
  "Avg adherence (6 wk)": "Vid. laikymasis (6 sav.)",
  "Sort by": "Rikiuoti pagal",
  "Needs attention": "Reikia dėmesio",
  "Goal": "Tikslas",
  "Adherence": "Laikymasis",
  "Fitness": "Forma",
  "Attention": "Dėmesys",
  "Last run {date}": "Paskutinis bėgimas {date}",
  "pred. {time}": "progn. {time}",
  "No goal set": "Tikslas nenustatytas",
  "Runners’ Garmin and Strava data refreshes when you open the roster (at most every 30 minutes).": "Bėgikų Garmin ir Strava duomenys atnaujinami atvėrus sąrašą (ne dažniau kaip kas 30 minučių).",
  "Plan & calendar": "Planas ir kalendorius",
  "Progress & goal": "Pažanga ir tikslas",
  "Back to roster": "Atgal į sąrašą",
  "Remove {name} from your roster? Their data stays with them.": "Pašalinti {name} iš sąrašo? Bėgiko duomenys liks jam.",
  "Demo data": "Demo duomenys",
  "Data from {sources}": "Duomenys iš {sources}",
  "No data source connected": "Duomenų šaltinis neprijungtas",
  "Remove runner from roster": "Pašalinti bėgiką iš sąrašo",
  "Runner sections": "Bėgiko skiltys"
}
```

### App · Landing page

```json
{
  "How it works": "Kaip tai veikia",
  "Features": "Funkcijos",
  "Pricing": "Kainos",
  "FAQ": "DUK",
  "Start free": "Pradėti nemokamai",
  "Start": "Pradėti",
  "New: the free Simple Runn program": "Nauja: nemokama Paprasta Runn programa",
  "Runn turns your Garmin and Strava runs into a plan that adapts to you, and tells you honestly whether you’ll hit your goal time.": "Runn jūsų Garmin ir Strava bėgimus paverčia planu, kuris prisitaiko prie jūsų, ir sąžiningai parodo, ar pasieksite tikslinį laiką.",
  "See how it works": "Kaip tai veikia",
  "Free for runners": "Bėgikams nemokamai",
  "Garmin & Strava": "Garmin ir Strava",
  "Lithuanian & English": "Lietuvių ir anglų k.",
  "Next 4 weeks are ready": "Kitos 4 savaitės paruoštos",
  "Claude AI (optional)": "Claude DI (pasirinktinai)",
  "Phone & desktop": "Telefonas ir kompiuteris",
  "Works with what you already use": "Veikia su tuo, ką jau naudojate",
  "A plan that adapts to your life — not the other way round. Miss a day, feel tired, travel: Runn adjusts and keeps you honest about your goal.": "Planas, kuris prisitaiko prie jūsų gyvenimo, o ne atvirkščiai. Praleidote dieną, pavargote, išvykote – Runn prisitaiko ir sąžiningai rodo, kaip sekasi siekti tikslo.",
  "Sign in once. Every run is imported automatically and matched to your plan — on plan, partly, or off plan.": "Prisijunkite vieną kartą. Kiekvienas bėgimas importuojamas automatiškai ir palyginamas su planu – pagal planą, iš dalies ar ne pagal planą.",
  "Follow your plan": "Sekite planą",
  "Your trainer, the free Simple Runn program or the AI coach writes the weeks ahead. See them in a calendar next to what you actually ran.": "Ateinančias savaites suplanuoja jūsų treneris, nemokama Paprasta Runn programa arba DI treneris. Matykite jas kalendoriuje šalia to, ką iš tikrųjų nubėgote.",
  "Tell it how you feel": "Pasakykite, kaip jaučiatės",
  "Mark days you can’t train or want to keep easy. The plan bends around your life instead of breaking.": "Pažymėkite dienas, kai negalite treniruotis ar norite lengviau. Planas prisitaiko prie jūsų gyvenimo, o ne sugriūva.",
  "Know if you’ll make it": "Žinokite, ar pavyks",
  "Runn predicts your race time from fitness, heart rate, volume and how well you follow the plan — and explains why.": "Runn prognozuoja varžybų laiką pagal formą, pulsą, apimtį ir tai, kaip laikotės plano, – ir paaiškina kodėl.",
  "From first run to race day": "Nuo pirmo bėgimo iki varžybų dienos",
  "Everything a training plan should have been.": "Viskas, kuo treniruočių planas turėjo būti nuo pat pradžių.",
  "A coach in your pocket": "Treneris jūsų kišenėje",
  "No trainer? The free Simple Runn program builds your next weeks from your recent running. Want it more personal? Switch on the optional AI coach.": "Neturite trenerio? Nemokama Paprasta Runn programa sudarys kitų savaičių planą pagal pastaruosius bėgimus. Norite asmeniškiau? Įjunkite DI trenerį.",
  "Simple Runn program · free": "Paprasta Runn programa · nemokama",
  "AI coach · optional": "DI treneris · pasirinktinai",
  "You approve every plan": "Kiekvieną planą tvirtinate jūs",
  "Goal prediction": "Tikslo prognozė",
  "Predicted finish time and the chance of hitting your target, updated with every run.": "Prognozuojamas finišo laikas ir tikimybė pasiekti tikslą – atnaujinama po kiekvieno bėgimo.",
  "chance of 1:45": "tikimybė: 1:45",
  "Every run is matched to the plan: completed, partly, missed or excused.": "Kiekvienas bėgimas palyginamas su planu: atlikta, iš dalies, praleista ar pateisinta.",
  "Fitness from heart rate": "Forma pagal pulsą",
  "A fitness score from your heart rate and pace sets your training paces automatically.": "Formos balas pagal pulsą ir tempą automatiškai nustato jūsų treniruočių tempus.",
  "fitness score": "formos balas",
  "Bad day? Say so": "Prasta diena? Pasakykite",
  "Mark can’t-train or low-intensity days; plans move around them.": "Pažymėkite dienas be treniruočių ar mažo intensyvumo – planas prisitaikys.",
  "taps": "bakstelėjimai",
  "Plan and calendar in one place": "Planas ir kalendorius vienoje vietoje",
  "Runs imported from Garmin & Strava": "Bėgimai importuojami iš Garmin ir Strava",
  "Low days and days off in two taps": "Lengvos ar laisvos dienos – dviem bakstelėjimais",
  "Honest goal-race prediction": "Sąžininga tikslinių varžybų prognozė",
  "All your runners on one screen": "Visi jūsų bėgikai viename ekrane",
  "Sorted by who needs attention": "Surikiuoti pagal tai, kam reikia dėmesio",
  "Build and edit plans in minutes": "Planus sudarykite ir keiskite per kelias minutes",
  "See adherence, fitness and alerts": "Matykite plano laikymąsi, formą ir įspėjimus",
  "For runners": "Bėgikams",
  "Run your plan, not your spreadsheet.": "Bėkite pagal planą, ne pagal skaičiuoklę.",
  "Join as a runner": "Prisijungti kaip bėgikui",
  "For trainers": "Treneriams",
  "Coach more runners, with less guessing.": "Treniruokite daugiau bėgikų ir mažiau spėliokite.",
  "Join as a trainer": "Prisijungti kaip treneriui",
  "for runners and trainers": "bėgikams ir treneriams",
  "weeks planned ahead in one go": "savaičių suplanuojama vienu kartu",
  "minutes to connect Garmin": "minutės prijungti Garmin",
  "forever": "visada",
  "Everything you need to train with a plan.": "Viskas, ko reikia treniruotis pagal planą.",
  "Garmin & Strava sync": "Garmin ir Strava sinchronizavimas",
  "Plan calendar and availability": "Plano kalendorius ir prieinamumas",
  "Runner + AI coach": "Bėgikas + DI treneris",
  "per AI plan": "už DI planą",
  "Paid directly to Anthropic with your own key. Only when you ask for a plan.": "Mokama tiesiogiai Anthropic jūsų raktu. Tik tada, kai paprašote plano.",
  "Everything in Runner": "Viskas, kas yra „Bėgike“",
  "Plans that read your notes": "Planai, atsižvelgiantys į jūsų pastabas",
  "Re-plan any time": "Perplanuokite bet kada",
  "Cost shown on each plan": "Kaina rodoma prie kiekvieno plano",
  "during the beta": "beta laikotarpiu",
  "Manage your runners and their plans.": "Valdykite savo bėgikus ir jų planus.",
  "Unlimited runners": "Neribotas bėgikų skaičius",
  "Plan builder": "Planų kūrimas",
  "Attention alerts": "Dėmesio įspėjimai",
  "Progress and goals per runner": "Kiekvieno bėgiko pažanga ir tikslai",
  "Free to start. Fair to grow.": "Pradėti nemokama. Augti – sąžininga.",
  "No subscriptions, no card needed. The AI coach is the only thing that costs money, and you see the price every time.": "Jokių prenumeratų, kortelės nereikia. Mokama tik už DI trenerį, ir kainą matote kiekvieną kartą.",
  "Most personal": "Asmeniškiausia",
  "~$0.10–0.30": "~0,10–0,30 $",
  "€0": "0 €",
  "Is Runn really free?": "Ar Runn tikrai nemokamas?",
  "Yes. Runners and trainers use Runn for free. The optional AI coach uses your own Anthropic account and costs roughly $0.10–0.30 per plan; the Simple Runn program is always free.": "Taip. Bėgikai ir treneriai Runn naudojasi nemokamai. Pasirenkamas DI treneris naudoja jūsų Anthropic paskyrą ir kainuoja apie 0,10–0,30 $ už planą; Paprasta Runn programa visada nemokama.",
  "Which watches and apps work?": "Kokie laikrodžiai ir programėlės tinka?",
  "Anything that syncs to Garmin Connect or Strava. Connect one or both; duplicate runs are merged automatically.": "Viskas, kas sinchronizuojasi su Garmin Connect ar Strava. Prijunkite vieną ar abu – pasikartojantys bėgimai sujungiami automatiškai.",
  "How does the goal prediction work?": "Kaip veikia tikslo prognozė?",
  "It estimates your fitness (VDOT) from recent runs and heart rate, adds the expected gain until race day based on how well you follow the plan, and adjusts for weekly volume and long runs. It is an estimate, and it explains its reasons.": "Ji įvertina jūsų formą (VDOT) pagal pastaruosius bėgimus ir pulsą, prideda tikėtiną pagerėjimą iki varžybų pagal tai, kaip laikotės plano, ir pakoreguoja pagal savaitės apimtį bei ilgus bėgimus. Tai įvertis, ir ji paaiškina savo priežastis.",
  "Do I need a trainer?": "Ar man reikia trenerio?",
  "No. You can coach yourself, use the free Simple Runn program, or switch on the AI coach. If you have a trainer, enter their invite code and they manage your plan.": "Ne. Galite treniruotis savarankiškai, naudoti nemokamą Paprastą Runn programą arba įjungti DI trenerį. Jei turite trenerį, įveskite jo kvietimo kodą – jis tvarkys jūsų planą.",
  "Is my Garmin password stored?": "Ar saugomas mano Garmin slaptažodis?",
  "No. It is sent to Garmin once to sign in; Runn keeps only a sign-in token, which you can remove at any time by disconnecting.": "Ne. Jis vieną kartą perduodamas Garmin prisijungimui; Runn saugo tik prisijungimo žetoną, kurį bet kada pašalinsite atsijungę.",
  "Questions, answered.": "Atsakymai į klausimus.",
  "Your next race starts with this run.": "Kitos jūsų varžybos prasideda nuo šio bėgimo.",
  "Create a free account, connect your watch and get your first plan in minutes.": "Susikurkite nemokamą paskyrą, prijunkite laikrodį ir per kelias minutes gaukite pirmąjį planą.",
  "Mon": "Pr",
  "Tue": "An",
  "Wed": "Tr",
  "Thu": "Kt",
  "Fri": "Pn",
  "Sat": "Št",
  "Sun": "Sk",
  "Saturday": "Šeštadienis",
  "Good morning, Ieva": "Labas rytas, Ieva",
  "20 min tempo": "20 min. tempo",
  "34 of 50 km planned": "34 iš 50 suplanuotų km",
  "Vilnius Half · goal 1:45": "Vilniaus pusmaratonis · tikslas 1:45",
  "Predicted 1:43:20": "Prognozė 1:43:20",
  "Imported automatically": "Importuota automatiškai",
  "Your plan": "Jūsų planas",
  "Thursday, 14 May": "Gegužės 14 d., ketvirtadienis",
  "How do you feel?": "Kaip jaučiatės?",
  "Note": "Pastaba",
  "Slept badly, legs heavy": "Prastai miegojau, sunkios kojos",
  "Plan updated": "Planas atnaujintas",
  "Intervals → 5 km recovery run": "Intervalai → 5 km atsigavimo bėgimas",
  "Vilnius Half": "Vilniaus pusmaratonis",
  "Goal race prediction in Runn": "Tikslinių varžybų prognozė Runn programėlėje",
  "Today screen in Runn": "Runn ekranas „Šiandien“"
}
```

### App · Text the server saves into plans (shown via stored())

```json
{
  "Easy run + strides": "Lengvas bėgimas + pagreitėjimai",
  "Short easy run": "Trumpas lengvas bėgimas",
  "Progression run": "Greitėjantis bėgimas",
  "3 × 1 km at goal pace": "3 × 1 km tiksliniu tempu",
  "Full rest or light mobility.": "Visiškas poilsis arba lengvi tempimo pratimai.",
  "Conversational pace.": "Tempas, kuriuo galima kalbėtis.",
  "Very easy. Shorten it if your legs feel heavy.": "Labai lengvai. Sutrumpinkite, jei kojos sunkios.",
  "You asked for a low day: keep it relaxed, walk breaks are fine.": "Prašėte lengvos dienos: bėkite atsipalaidavę, galima pereiti į žingsnį.",
  "Keep it very easy and short, or skip it if you still feel off.": "Bėkite labai lengvai ir trumpai arba praleiskite, jei vis dar jaučiatės prastai.",
  "Morning run": "Rytinis bėgimas",
  "Track intervals": "Intervalai stadione",
  "Work trip": "Komandiruotė",
  "Legs heavy after the weekend": "Po savaitgalio sunkios kojos"
}
```

### App · Activity types from Garmin / Strava (looked up quietly)

```json
{
  "Running": "Bėgimas",
  "Run": "Bėgimas",
  "Trail running": "Bėgimas trasomis",
  "Trail run": "Bėgimas trasomis",
  "Treadmill running": "Bėgimas takeliu",
  "Track running": "Bėgimas stadione",
  "Virtual run": "Virtualus bėgimas",
  "Walking": "Ėjimas",
  "Walk": "Ėjimas",
  "Hiking": "Žygis",
  "Hike": "Žygis",
  "Cycling": "Dviratis",
  "Ride": "Dviratis",
  "Road biking": "Plento dviratis",
  "Mountain biking": "Kalnų dviratis",
  "Indoor cycling": "Dviratis viduje",
  "Virtual ride": "Virtualus dviratis",
  "Lap swimming": "Plaukimas baseine",
  "Open water swimming": "Plaukimas atvirame vandenyje",
  "Swim": "Plaukimas",
  "Strength training": "Jėgos treniruotė",
  "Weight training": "Jėgos treniruotė",
  "Yoga": "Joga",
  "Pilates": "Pilatesas",
  "Elliptical": "Elipsinis treniruoklis",
  "Rowing": "Irklavimas",
  "Indoor rowing": "Irklavimas treniruokliu",
  "Workout": "Treniruotė",
  "Cardio training": "Kardio treniruotė",
  "Activity": "Veikla"
}
```

### App · Later additions (Runn trainer, recovery, onboarding, landing)

```json
{
  "A couple of steps and you’re done. Every run is imported automatically and matched to your plan.": "Keli žingsniai ir viskas. Kiekvienas bėgimas importuojamas automatiškai ir palyginamas su planu.",
  "Get a plan from Runn or your own trainer": "Gaukite planą iš Runn arba savo asmeninio trenerio",
  "Runn writes the weeks ahead in seconds, anonymously. Or a personal trainer builds an individual plan just for you.": "Runn per kelias sekundes ir anonimiškai sudaro ateinančių savaičių planą. Arba asmeninis treneris sudaro individualų planą tik jums.",
  "Everything from your watch counts": "Įvertinami visi jūsų laikrodžio rodikliai",
  "Heart rate, resting pulse, HRV and recovery are taken into account for your next plan. Slept badly? Runn and your trainer will see it.": "Pulsas, ramybės pulsas, HRV ir atsigavimas įtraukiami į kitą planą. Blogai miegojote? Runn ir treneris tai matys.",
  "Run more, and faster": "Bėgsite daugiau ir greičiau",
  "Within a few months the results show: longer weeks, faster times and a new personal best.": "Po kelių mėnesių matysite rezultatą: ilgesnės savaitės, greitesni laikai ir naujas asmeninis rekordas.",
  "A modern training plan": "Modernus treniruočių planas",
  "Your predicted finish time next to your target, and how likely you are to make it. Updated after every run.": "Prognozuojamas finišo laikas šalia jūsų tikslo ir tikimybė jį pasiekti. Atnaujinama po kiekvieno bėgimo.",
  "Next week": "Kita savaitė",
  "{p} chance of reaching the goal": "{p} tikimybė pasiekti tikslą",
  "Your goal": "Jūsų tikslas",
  "72% chance to finish under your goal": "72 % tikimybė finišuoti greičiau nei tikslas",
  "Partly": "Iš dalies",
  "runs done as planned, 6 weeks": "bėgimų pagal planą, 6 sav.",
  "fitness score, 12 weeks": "formos balas, 12 sav.",
  "Fitness score rose from 41.2 to 45.2 in 12 weeks": "Formos balas per 12 savaičių pakilo nuo 41,2 iki 45,2",
  "Easy pace now 5:38/km instead of 6:05/km": "Lengvas tempas dabar 5:38/km vietoj 6:05/km",
  "Thursday": "Ketvirtadienis",
  "Normal": "Įprasta",
  "Easy 5 km": "Lengvai 5 km",
  "Intervals moved to Saturday": "Intervalai perkelti į šeštadienį",
  "Activities imported": "Importuotos veiklos",
  "Connected in 3 steps": "Prijungta per 3 žingsnius",
  "Connected in 2 steps": "Prijungta per 2 žingsnius",
  "Allow access": "Leisti prieigą",
  "Plan calendar in Runn": "Plano kalendorius Runn programėlėje",
  "Runn plan": "Runn planas",
  "≈ 10 seconds · anonymous": "≈ 10 sekundžių · anonimiškai",
  "Personal · made by a person": "Asmeniškai · sudaro žmogus",
  "I moved your long run to Saturday, so you can rest after the work trip. Keep Friday easy!": "Ilgą bėgimą perkėliau į šeštadienį, kad po komandiruotės pailsėtumėte. Penktadienį – lengvai!",
  "You choose: quick or personal": "Jūs renkatės: greitai ar asmeniškai",
  "Sleep": "Miegas",
  "5 h 10 min": "5 val. 10 min.",
  "Resting heart rate": "Ramybės pulsas",
  "You slept badly, so today is easier": "Blogai miegojote, todėl šiandien lengviau",
  "5 km recovery run": "5 km atsigavimo bėgimas",
  "Runn and your trainer both see it": "Tai mato ir Runn, ir jūsų treneris",
  "16 weeks": "16 savaičių",
  "Weekly distance grows from 14 to 36 km over 16 weeks": "Savaitės atstumas per 16 savaičių išauga nuo 14 iki 36 km",
  "Lighter every fourth week, so the body can adapt.": "Kas ketvirta savaitė lengvesnė, kad kūnas prisitaikytų.",
  "10 km time": "10 km laikas",
  "lower is faster": "mažiau – greičiau",
  "10 km time improves from 62:30 to 54:10": "10 km laikas pagerėja nuo 62:30 iki 54:10",
  "weekly distance": "savaitės atstumas",
  "on 10 km": "10 km distancijoje",
  "new 10 km best": "naujas 10 km rekordas",
  "Illustration: results depend on your training.": "Iliustracija: rezultatai priklauso nuo jūsų treniravimosi.",
  "{h} h": "{h} val.",
  "{h} h {m} min": "{h} val. {m} min.",
  "Recovered": "Gerai atsigauta",
  "A bit tired": "Juntamas nuovargis",
  "Not recovered": "Prastas atsigavimas",
  "Sleep, last {n} nights": "Miegas, paskutinės {n} naktys",
  "Dashed line: 7 hours": "Brūkšninė linija: 7 valandos",
  "score {v}": "balas {v}",
  "normally {v}": "paprastai {v}",
  "normally {low}–{high}": "paprastai {low}–{high}",
  "of 100": "iš 100",
  "Sleep and recovery": "Miegas ir atsigavimas",
  "No sleep data from last night yet. Wear your watch to bed and sync in the morning.": "Dar nėra praėjusios nakties miego duomenų. Miegokite su laikrodžiu ir ryte sinchronizuokite.",
  "Connect Garmin and Runn will take your sleep, resting heart rate and HRV into account.": "Prijunkite Garmin, ir Runn atsižvelgs į jūsų miegą, ramybės pulsą ir HRV.",
  "Watch shows I am not recovered": "Laikrodis rodo, kad neatsigavau",
  "Your trainer sees this too, and the next plan from Runn starts easier.": "Tai mato ir jūsų treneris, o kitas Runn planas prasidės lengviau.",
  "The runner sees this too. Consider an easier day.": "Tai mato ir bėgikas. Apsvarstykite lengvesnę dieną.",
  "Make today easy instead of “{title}”": "Šiandien lengviau vietoj „{title}“",
  "From Garmin, morning of {date}. Compared with the last four weeks.": "Garmin duomenys, {date} rytas. Palyginta su paskutinėmis keturiomis savaitėmis.",
  "Not recovered today": "Šiandien prastas atsigavimas",
  "A bit tired today": "Šiandien juntamas nuovargis",
  "Runn trainer": "Runn treneris",
  "Built by the Simple Runn program from your data.": "Sudaryta Paprastos Runn programos pagal jūsų duomenis.",
  "Written by the Runn trainer from your data.": "Sudarė Runn treneris pagal jūsų duomenis.",
  "The Runn trainer looks at your past performance, sleep and recovery, fitness and goal race, then writes the next weeks. You approve the plan before anything changes.": "Runn treneris įvertina jūsų ankstesnius rezultatus, miegą ir atsigavimą, formą ir tikslines varžybas, tada sudaro ateinančių savaičių planą. Prieš pakeitimus planą patvirtinate jūs.",
  "The Runn trainer looks at your past performance, sleep and recovery and fitness, then writes the next weeks. You approve the plan before anything changes.": "Runn treneris įvertina jūsų ankstesnius rezultatus, miegą, atsigavimą ir formą, tada sudaro ateinančių savaičių planą. Prieš pakeitimus planą patvirtinate jūs.",
  "Runn trainer · plan": "Runn treneris · planas",
  "{price} / month": "{price} / mėn.",
  "Cancel the Runn trainer? Insights, daily advice and Auto mode stop; your calendar stays as it is.": "Atšaukti Runn trenerį? Įžvalgos, dienos rekomendacijos ir automatinis režimas sustos; kalendorius liks toks, koks yra.",
  "Works next to your personal trainer: an extra pair of eyes on every run and every morning.": "Dirba kartu su jūsų asmeniniu treneriu: papildomos akys kiekvienam bėgimui ir kiekvienam rytui.",
  "Your AI running coach, every day.": "Jūsų DI bėgimo treneris kiekvieną dieną.",
  "per month": "per mėnesį",
  "Opening…": "Atidaroma…",
  "Get the Runn trainer": "Gauti Runn trenerį",
  "Test mode: no payment is taken on this development server.": "Bandomasis režimas: šiame kūrimo serveryje mokėjimas neimamas.",
  "Payments are not set up on this server yet.": "Šiame serveryje mokėjimai dar nenustatyti.",
  "Cancel any time. Secure payment by Stripe.": "Atšaukti galima bet kada. Saugus mokėjimas per Stripe.",
  "Active": "Aktyvus",
  "Included in the demo account.": "Įtraukta į demonstracinę paskyrą.",
  "Ends on {date}.": "Baigiasi {date}.",
  "{price} a month · renews on {date}": "{price} per mėn. · atsinaujina {date}",
  "{price} a month": "{price} per mėn.",
  "Manage or cancel": "Tvarkyti arba atšaukti",
  "Auto mode": "Automatinis režimas",
  "Every morning the Runn trainer reads your sleep and recovery and, if needed, changes today’s session by itself (easier, shorter, rest or moved to a better day). You get a note and can undo it.": "Kiekvieną rytą Runn treneris įvertina jūsų miegą ir atsigavimą ir, jei reikia, pats pakeičia šiandienos treniruotę (lengvesnė, trumpesnė, poilsis arba perkelta į tinkamesnę dieną). Gausite pranešimą ir galėsite atšaukti.",
  "{name} sees every change and can undo it too.": "{name} mato kiekvieną pakeitimą ir taip pat gali jį atšaukti.",
  "Go as planned": "Pagal planą",
  "Make it easier": "Lengviau",
  "Make it shorter": "Trumpiau",
  "Rest today": "Šiandien poilsis",
  "Move the session": "Perkelti treniruotę",
  "The Runn trainer is reading last night’s sleep and recovery…": "Runn treneris vertina praėjusios nakties miegą ir atsigavimą…",
  "Runn trainer · today": "Runn treneris · šiandien",
  "Auto mode changed it": "Pakeista automatiškai",
  "{title} moves to {date}": "„{title}“ perkeliama į {date}",
  "Change today’s session": "Pakeisti šiandienos treniruotę",
  "Keep my plan": "Palikti planą",
  "Undo, keep the original": "Atšaukti, grąžinti pradinę",
  "You kept your plan.": "Palikote savo planą.",
  "The runner kept the plan.": "Bėgikas paliko planą.",
  "The original session is back.": "Pradinė treniruotė grąžinta.",
  "Let it do this automatically (Auto mode)": "Leisti tai daryti automatiškai (automatinis režimas)",
  "Great session": "Puiki treniruotė",
  "Good session": "Gera treniruotė",
  "OK session": "Normali treniruotė",
  "Tough day": "Sunki diena",
  "Worth a look": "Verta atkreipti dėmesį",
  "Easy effort": "Lengvos pastangos",
  "Moderate effort": "Vidutinės pastangos",
  "Hard effort": "Didelės pastangos",
  "Very hard effort": "Labai didelės pastangos",
  "Get a coach’s read of every run: pacing, heart-rate drift, zones, cadence and what to do next.": "Trenerio įvertinimas kiekvienam bėgimui: tempas, pulso dreifas, zonos, kadencija ir ką daryti toliau.",
  "Runn trainer insights": "Runn trenerio įžvalgos",
  "Analyse again": "Įvertinti iš naujo",
  "Reading every data point of this run…": "Skaitomi visi šio bėgimo duomenų taškai…",
  "What to do next": "Ką daryti toliau",
  "Analysed {ago}": "Įvertinta {ago}",
  "The Runn trainer is reading your calendar…": "Runn treneris skaito jūsų kalendorių…",
  "A coach’s read of your calendar: past months, last week, recent days, sleep and what’s coming up.": "Trenerio žvilgsnis į jūsų kalendorių: praėję mėnesiai, praėjusi savaitė, paskutinės dienos, miegas ir kas laukia.",
  "Past three months": "Praėję trys mėnesiai",
  "Last week": "Praėjusi savaitė",
  "Recent days": "Paskutinės dienos",
  "Next two weeks": "Ateinančios dvi savaitės",
  "Runn trainer · calendar insights": "Runn treneris · kalendoriaus įžvalgos",
  "Less": "Mažiau",
  "More": "Daugiau",
  "Focus": "Dėmesys",
  "Days to watch": "Dienos, į kurias verta atkreipti dėmesį",
  "Written {ago}": "Parašyta {ago}",
  "Your calendar changed since then.": "Nuo to laiko kalendorius pasikeitė.",
  "Updating…": "Atnaujinama…",
  "Update": "Atnaujinti",
  "Reads last night’s sleep and recovery every morning and recommends your day": "Kiekvieną rytą įvertina praėjusios nakties miegą bei atsigavimą ir rekomenduoja dieną",
  "Auto mode: re-schedules today’s session for you, no approval needed": "Automatinis režimas: pats perplanuoja šiandienos treniruotę, be jūsų patvirtinimo",
  "Insights and advice on every run, from every data point your watch records": "Įžvalgos ir patarimai kiekvienam bėgimui iš visų laikrodžio užfiksuotų duomenų taškų",
  "Calendar insights: past months, last week, recent days and what’s ahead": "Kalendoriaus įžvalgos: praėję mėnesiai, praėjusi savaitė, paskutinės dienos ir kas laukia",
  "Writes your training plan from your past performance (if you have no personal trainer)": "Sudaro treniruočių planą pagal jūsų ankstesnius rezultatus (jei neturite asmeninio trenerio)",
  "New: the Runn trainer reads your sleep every morning": "Naujiena: Runn treneris kiekvieną rytą įvertina jūsų miegą",
  "The Runn trainer reads every run and every night of sleep, recommends your day, and writes your plan from your past performance. With a personal trainer, it works next to them as an extra.": "Runn treneris įvertina kiekvieną bėgimą ir kiekvieną naktį, rekomenduoja dieną ir sudaro planą pagal jūsų ankstesnius rezultatus. Jei turite asmeninį trenerį, dirba kartu su juo kaip priedas.",
  "Daily recommendation · Auto mode": "Dienos rekomendacija · automatinis režimas",
  "Insights on every run": "Įžvalgos kiekvienam bėgimui",
  "Join your personal trainer": "Prisijungimas prie asmeninio trenerio",
  "per month · cancel any time": "per mėnesį · atšaukti bet kada",
  "An AI running coach every day. On its own, or next to your personal trainer.": "DI bėgimo treneris kiekvieną dieną. Vienas arba kartu su jūsų asmeniniu treneriu.",
  "Daily recommendation from your sleep": "Dienos rekomendacija pagal miegą",
  "Auto mode re-schedules your day": "Automatinis režimas perplanuoja dieną",
  "Calendar insights": "Kalendoriaus įžvalgos",
  "Plans from your past performance": "Planai pagal ankstesnius rezultatus",
  "Runn is free for runners and trainers. The Runn trainer is the only paid extra: 8,90 € a month, cancel any time.": "Runn nemokamas bėgikams ir treneriams. Vienintelis mokamas priedas – Runn treneris: 8,90 € per mėnesį, atšaukti galima bet kada.",
  "Yes. Runners and trainers use Runn for free. The Runn trainer is an optional extra for 8,90 € a month: daily recommendations from your sleep, Auto mode, insights on every run and plans from your past performance.": "Taip. Bėgikai ir treneriai Runn naudojasi nemokamai. Runn treneris – pasirenkamas priedas už 8,90 € per mėnesį: dienos rekomendacijos pagal miegą, automatinis režimas, įžvalgos kiekvienam bėgimui ir planai pagal ankstesnius rezultatus.",
  "No. Choose a personal trainer (enter their invite code), the Runn trainer, or both. The Runn trainer works next to a personal trainer: your trainer writes the plan, the Runn trainer reads every run and night.": "Ne. Rinkitės asmeninį trenerį (įveskite jo pakvietimo kodą), Runn trenerį arba abu. Runn treneris dirba kartu su asmeniniu treneriu: treneris sudaro planą, o Runn treneris įvertina kiekvieną bėgimą ir naktį.",
  "Plan by your Runn trainer. Mark days you can’t train or want to take easy, then re-plan.": "Planą sudarė Runn treneris. Pažymėkite dienas, kai negalite treniruotis ar norite lengviau, ir perplanuokite.",
  "Welcome to Runn, {name}": "Sveiki atvykę į Runn, {name}",
  "How do you want to get your training?": "Kaip norite gauti treniruotes?",
  "Pick one, or both: the Runn trainer works next to a personal trainer as an extra.": "Rinkitės vieną arba abu: Runn treneris dirba kartu su asmeniniu treneriu kaip priedas.",
  "Personal trainer": "Asmeninis treneris",
  "With your trainer’s invite code": "Su trenerio pakvietimo kodu",
  "Your trainer writes your plan, sees your runs, sleep and availability, and adjusts as you go.": "Treneris sudaro planą, mato jūsų bėgimus, miegą ir užimtumą ir koreguoja eigoje.",
  "You train with {name}.": "Treniruojatės su {name}.",
  "Next: connect Garmin or Strava": "Toliau: prijunkite Garmin arba Strava",
  "Decide later, connect Garmin or Strava": "Nuspręsiu vėliau, prijungti Garmin arba Strava",
  "Go to the app": "Į programėlę",
  "Got an invite code from your trainer? They’ll write your plan and see your training.": "Gavote trenerio pakvietimo kodą? Treneris sudarys planą ir matys jūsų treniruotes.",
  "How you get your training": "Kaip gaunate treniruotes",
  "Train with a personal trainer, with the Runn trainer, or with both: the Runn trainer works next to your trainer as an extra.": "Treniruokitės su asmeniniu treneriu, su Runn treneriu arba su abiem: Runn treneris dirba kartu su jūsų treneriu kaip priedas."
}
```

### Server · General errors

```json
{
  "Please sign in.": "Prisijunkite.",
  "Only trainers can do this.": "Tai gali atlikti tik treneriai.",
  "Only runners can do this.": "Tai gali atlikti tik bėgikai.",
  "Runner not found.": "Bėgikas nerastas.",
  "You don't have access to this runner.": "Neturite prieigos prie šio bėgiko.",
  "Not found.": "Nerasta.",
  "Something went wrong on the server. Please try again.": "Serveryje įvyko klaida. Bandykite dar kartą.",
  "{field} is required.": "Užpildykite lauką „{field}“.",
  "{field} must be text.": "Laukas „{field}“ turi būti tekstas.",
  "{field} is too long.": "Laukas „{field}“ per ilgas.",
  "{field} must be a number.": "Laukas „{field}“ turi būti skaičius.",
  "{field} is too small.": "Lauko „{field}“ reikšmė per maža.",
  "{field} is too large.": "Lauko „{field}“ reikšmė per didelė.",
  "Name": "Vardas",
  "Email": "El. paštas",
  "Password": "Slaptažodis",
  "Title": "Pavadinimas",
  "Distance": "Atstumas",
  "Duration": "Trukmė",
  "Pace": "Tempas",
  "Notes": "Pastabos",
  "Note": "Pastaba",
  "Race name": "Varžybų pavadinimas",
  "Target time": "Tikslinis laikas",
  "Weeks": "Savaitės",
  "Training days": "Treniruočių dienos",
  "Long run day": "Ilgo bėgimo diena",
  "API key": "API raktas",
  "Invite code": "Kvietimo kodas",
  "Max heart rate": "Maksimalus pulsas",
  "Client ID": "Client ID",
  "Client Secret": "Client Secret",
  "Code": "Kodas",
  "Garmin email": "Garmin el. paštas",
  "Garmin password": "Garmin slaptažodis",
  "Sign-in": "Prisijungimas"
}
```

### Server · Accounts

```json
{
  "This sign-in link has expired. Please start again.": "Ši prisijungimo nuoroda nebegalioja. Pradėkite iš naujo.",
  "Enter a valid email address.": "Įveskite tinkamą el. pašto adresą.",
  "Use at least 8 characters for your password.": "Slaptažodį sudarykite bent iš 8 simbolių.",
  "An account with this email already exists. Sign in instead.": "Paskyra su šiuo el. paštu jau yra. Prisijunkite.",
  "Email or password is not right.": "Neteisingas el. paštas arba slaptažodis.",
  "The Runn coach is for runners.": "Runn treneris skirtas bėgikams.",
  "Leave your trainer first; the Runn coach replaces a human trainer.": "Pirmiausia palikite trenerį – Runn treneris pakeičia trenerį žmogų.",
  "No trainer has that invite code. Check it with your trainer.": "Tokio kvietimo kodo neturi nė vienas treneris. Pasitikslinkite pas savo trenerį."
}
```

### Server · Plans, availability, goals

```json
{
  "Your trainer manages your plan and goal.": "Jūsų planą ir tikslą tvarko treneris.",
  "You can't edit this runner's plan.": "Negalite keisti šio bėgiko plano.",
  "Pick a date range of up to 120 days.": "Pasirinkite ne ilgesnį kaip 120 dienų laikotarpį.",
  "Invalid date.": "Neteisinga data.",
  "Pick a workout type.": "Pasirinkite treniruotės tipą.",
  "Set a goal race first; the plan is built toward it.": "Pirmiausia nustatykite tikslines varžybas – planas sudaromas joms.",
  "Only the runner can set their availability.": "Prieinamumą gali nustatyti tik pats bėgikas.",
  "You can only change today or future days.": "Galite keisti tik šiandienos ir būsimas dienas.",
  "Pick “Can’t train” or “Low intensity”.": "Pasirinkite „Negaliu treniruotis“ arba „Mažas intensyvumas“.",
  "Pick a race date in the future.": "Pasirinkite būsimą varžybų datą.",
  "The race needs to be at least two weeks away to build a plan.": "Kad būtų galima sudaryti planą, iki varžybų turi likti bent dvi savaitės."
}
```

### Server · Integrations

```json
{
  "at {pace}/km": "{pace}/km tempu",
  "Open in Runn": "Atverti Runn",
  "Training": "Treniruotė",
  "Runn · {name}’s training plan": "Runn · {name} treniruočių planas",
  "Only the runner can manage their calendar link.": "Kalendoriaus nuorodą gali tvarkyti tik pats bėgikas.",
  "Activity not found.": "Veikla nerasta.",
  "Only the runner can send their plan to Garmin.": "Planą į Garmin gali siųsti tik pats bėgikas.",
  "Connect Garmin first.": "Pirmiausia prijunkite Garmin.",
  "Garmin sign-in page changed or is unavailable. Try again later.": "Garmin prisijungimo puslapis pasikeitė arba nepasiekiamas. Bandykite vėliau.",
  "The sign-in timed out. Please start again.": "Prisijungimo laikas baigėsi. Pradėkite iš naujo.",
  "Garmin verification page changed. Please start again.": "Garmin patvirtinimo puslapis pasikeitė. Pradėkite iš naujo.",
  "That code did not work. Check it and try again.": "Kodas netiko. Patikrinkite ir bandykite dar kartą.",
  "Your Garmin account is locked. Unlock it at connect.garmin.com, then try again.": "Jūsų Garmin paskyra užrakinta. Atrakinkite ją connect.garmin.com ir bandykite dar kartą.",
  "Garmin did not accept that email and password.": "Garmin nepriėmė šio el. pašto ir slaptažodžio.",
  "Garmin sign-in did not return a ticket. Try again.": "Garmin prisijungimas nepavyko. Bandykite dar kartą.",
  "Client ID should be a number and Client Secret a long code. Copy both from strava.com/settings/api.": "Client ID turi būti skaičius, o Client Secret – ilgas kodas. Nukopijuokite abu iš strava.com/settings/api.",
  "Strava did not recognise that Client ID and Client Secret.": "Strava neatpažino šių Client ID ir Client Secret.",
  "Strava is not set up yet.": "Strava dar nenustatyta.",
  "Strava is not connected.": "Strava neprijungta.",
  "Garmin is not connected.": "Garmin neprijungtas.",
  "Strava rejected the app credentials or the sign-in code.": "Strava atmetė programos duomenis arba prisijungimo kodą."
}
```

### Server · AI coach

```json
{
  "The AI coach is not set up yet. Add an Anthropic API key first.": "DI treneris dar nenustatytas. Pirmiausia pridėkite Anthropic API raktą.",
  "Anthropic rejected that API key. Check it and try again.": "Anthropic atmetė šį API raktą. Patikrinkite ir bandykite dar kartą.",
  "That key can't use {model}.": "Šiuo raktu negalima naudoti {model}.",
  "Couldn't reach Anthropic. Check your internet connection.": "Nepavyko pasiekti Anthropic. Patikrinkite interneto ryšį.",
  "Anthropic rejected the API key. Update it in Settings → Coach.": "Anthropic atmetė API raktą. Atnaujinkite jį skiltyje Nustatymai → Treneris.",
  "The AI coach is busy right now. Try again in a minute.": "DI treneris šiuo metu užimtas. Bandykite po minutės.",
  "Couldn't reach the AI coach. Check your internet connection.": "Nepavyko pasiekti DI trenerio. Patikrinkite interneto ryšį.",
  "The AI coach can't run yet: the Anthropic account behind your API key has no credit. Go to console.anthropic.com → Plans & Billing, add a payment method and buy some credit ($5 is plenty: one plan costs about {low}–{high}). Then try again, or use the free Simple Runn program meanwhile.": "DI treneris kol kas negali veikti: Anthropic paskyroje, kuriai priklauso jūsų API raktas, nėra kredito. Eikite į console.anthropic.com → „Plans & Billing“, pridėkite mokėjimo būdą ir nusipirkite kredito (užteks 5 $: vienas planas kainuoja apie {low}–{high}). Tada bandykite dar kartą arba kol kas naudokite nemokamą Paprastą Runn programą.",
  "Anthropic couldn’t take the request: {detail}": "Anthropic nepriėmė užklausos: {detail}",
  "The AI coach failed ({status}). Try again in a moment.": "DI treneriui nepavyko ({status}). Netrukus bandykite dar kartą.",
  "network": "ryšys",
  "The AI coach declined to write this plan. Try rewording your note.": "DI treneris atsisakė sudaryti šį planą. Pabandykite perrašyti pastabą.",
  "The plan came out too long. Try fewer weeks.": "Planas gavosi per ilgas. Pasirinkite mažiau savaičių.",
  "The AI coach sent back a plan the app could not read. Try again.": "DI treneris atsiuntė planą, kurio programa negalėjo perskaityti. Bandykite dar kartą.",
  "The AI coach returned an empty plan. Try again.": "DI treneris grąžino tuščią planą. Bandykite dar kartą.",
  "Removed the {day} session: you marked that day as can't train.": "Pašalinta {day} treniruotė: tą dieną pažymėjote „negaliu treniruotis“.",
  "Made {day} an easy recovery run: you asked for low intensity that day.": "{day} paversta lengvu atsigavimo bėgimu: tą dieną prašėte mažo intensyvumo.",
  "Keep it very easy and short, or skip it if you still feel off.": "Bėkite labai lengvai ir trumpai arba praleiskite, jei vis dar jaučiatės prastai.",
  "Run": "Bėgimas",
  "You can only use your own AI coach.": "Galite naudoti tik savo DI trenerį.",
  "Your trainer manages your plan. Leave your trainer to use the AI coach.": "Jūsų planą tvarko treneris. Norėdami naudoti DI trenerį, palikite trenerį.",
  "Turn on the Runn coach in Settings first.": "Pirmiausia įjunkite Runn trenerį Nustatymuose.",
  "Anthropic API keys start with “sk-ant-”.": "Anthropic API raktai prasideda „sk-ant-“.",
  "You can only see your own AI coach.": "Galite matyti tik savo DI trenerį.",
  "Your AI coach is already writing a plan.": "Jūsų DI treneris jau rašo planą.",
  "That plan no longer exists.": "Šio plano nebėra.",
  "That plan was already applied or discarded.": "Šis planas jau įrašytas arba atmestas."
}
```

### Server · Plan matching

```json
{
  "{pct}% over target": "{pct}% daugiau nei tikslas",
  "{pct}% short of target": "{pct}% trūko iki tikslo",
  "Marked as can’t train": "Pažymėta „negaliu treniruotis“",
  "Run on a rest day": "Bėgta poilsio dieną",
  "No run planned": "Bėgimas nebuvo suplanuotas",
  "Cross-training": "Kita veikla",
  "Matches the planned workout": "Atitinka suplanuotą treniruotę",
  "Different from the plan": "Skiriasi nuo plano"
}
```

### Server · Fitness & goal prediction

```json
{
  "Half marathon": "Pusmaratonis",
  "Marathon": "Maratonas",
  "Not enough recent runs (20+ minutes, last 6 weeks) to estimate fitness yet.": "Per mažai naujausių bėgimų (20+ min., per 6 savaites), kad būtų galima įvertinti formą.",
  "Current fitness score {now} vs {need} needed for the target (from {runs} recent runs, using heart rate).": "Dabartinis formos balas {now}, tikslui reikia {need} (pagal {runs} naujausius bėgimus, naudojant pulsą).",
  "Current fitness score {now} vs {need} needed for the target (from {runs} recent runs).": "Dabartinis formos balas {now}, tikslui reikia {need} (pagal {runs} naujausius bėgimus).",
  "{n} weeks to go: expected fitness gain +{gain} at {pct}% plan adherence.": [
    "Liko {n} savaitė: tikėtinas formos augimas +{gain}, kai plano laikomasi {pct}%.",
    "Liko {n} savaitės: tikėtinas formos augimas +{gain}, kai plano laikomasi {pct}%.",
    "Liko {n} savaičių: tikėtinas formos augimas +{gain}, kai plano laikomasi {pct}%."
  ],
  "{n} weeks to go: expected fitness gain +{gain} at {pct}% training consistency.": [
    "Liko {n} savaitė: tikėtinas formos augimas +{gain}, kai treniruočių reguliarumas {pct}%.",
    "Liko {n} savaitės: tikėtinas formos augimas +{gain}, kai treniruočių reguliarumas {pct}%.",
    "Liko {n} savaičių: tikėtinas formos augimas +{gain}, kai treniruočių reguliarumas {pct}%."
  ],
  "Plan followed {pct}% over the last 6 weeks.": "Per paskutines 6 savaites plano laikytasi {pct}%.",
  "No plan in the last 6 weeks, so consistency (weeks with 3+ runs) is used instead.": "Per paskutines 6 savaites plano nebuvo, todėl vertinamas reguliarumas (savaitės su 3+ bėgimais).",
  "Weekly volume {now} km now, plan builds to ~{plan} km (aim for {aim}+ km).": "Dabar per savaitę {now} km, planas didina iki ~{plan} km (siekite {aim}+ km).",
  "Weekly volume {now} km now (aim for {aim}+ km).": "Dabar per savaitę {now} km (siekite {aim}+ km).",
  "Longest run {now} km in the last 6 weeks, plan includes {plan} km (aim for {aim}+ km).": "Ilgiausias bėgimas per 6 savaites – {now} km, plane yra {plan} km (siekite {aim}+ km).",
  "Longest run {now} km in the last 6 weeks (aim for {aim}+ km).": "Ilgiausias bėgimas per 6 savaites – {now} km (siekite {aim}+ km)."
}
```

### Server · Plan generator (trainer's “Build plan”)

```json
{
  "Race day": "Varžybų diena",
  "Goal pace {pace}/km. Start controlled for the first few km.": "Tikslinis tempas {pace}/km. Pirmuosius kilometrus bėkite santūriai.",
  "Rest": "Poilsis",
  "Full rest or light mobility.": "Visiškas poilsis arba lengvi tempimo pratimai.",
  "Easy run (low day)": "Lengvas bėgimas (lengva diena)",
  "Easy run": "Lengvas bėgimas",
  "You asked for a low day: keep it relaxed, walk breaks are fine.": "Prašėte lengvos dienos: bėkite atsipalaidavę, galima pereiti į žingsnį.",
  "Conversational pace.": "Tempas, kuriuo galima kalbėtis.",
  "Very easy. Shorten it if your legs feel heavy.": "Labai lengvai. Sutrumpinkite, jei kojos sunkios.",
  "Long run": "Ilgas bėgimas",
  "Steady at {pace}/km; last 5 km at marathon pace {mp}/km.": "Tolygiai {pace}/km tempu; paskutinius 5 km – maratono tempu {mp}/km.",
  "Steady at {pace}/km.": "Tolygiai {pace}/km tempu.",
  "Tempo run": "Tempo bėgimas",
  "Warm up 2 km · {km} km at {pace}/km · cool down.": "Apšilimas 2 km · {km} km {pace}/km tempu · atvėsimas.",
  "Intervals": "Intervalai",
  "Warm up 2 km · {reps} × 1 km at {pace}/km with 2 min jog · cool down.": "Apšilimas 2 km · {reps} × 1 km {pace}/km tempu su 2 min. lėtu bėgimu · atvėsimas.",
  "Recovery run": "Atsigavimo bėgimas",
  "Race": "Varžybos"
}
```

### Server · Simple Runn program

```json
{
  "tempo and intervals": "tempo ir intervalai",
  "intervals": "intervalai",
  "sprints": "sprintai",
  "hill repeats": "įkalnės",
  "tempo runs": "tempo bėgimai",
  "{min} min tempo": "{min} min. tempo",
  "15 min easy, then {min} min at {at}, 10 min easy cool-down.": "15 min. lengvai, tada {min} min. {at}, 10 min. lengvas atvėsimas.",
  "comfortably hard effort (you could say a few words)": "pakankamai sunkiomis pastangomis (galėtumėte ištarti kelis žodžius)",
  "15 min easy warm-up, {reps} × 800 m at {at} with 400 m easy jog between, 10 min cool-down.": "15 min. lengvas apšilimas, {reps} × 800 m {at}, tarp jų 400 m lėtai, 10 min. atvėsimas.",
  "hard but controlled effort": "sunkiomis, bet kontroliuojamomis pastangomis",
  "{reps} × 30 s sprints": "{reps} × 30 s sprintai",
  "20 min easy, then {reps} × 30 s fast and relaxed (about 90% effort, not all-out) with 90 s walk or jog between. Easy cool-down. The pace shown is for the easy parts.": "20 min. lengvai, tada {reps} × 30 s greitai ir atsipalaidavus (apie 90 % pastangų, ne visomis jėgomis), tarp jų 90 s ėjimo ar lėto bėgimo. Lengvas atvėsimas. Nurodytas tempas – lengvoms dalims.",
  "{reps} × 60 s hills": "{reps} × 60 s įkalnės",
  "15 min easy to a steady hill, {reps} × 60 s uphill at hard effort, jog back down to recover. Easy cool-down. The pace shown is for the easy parts.": "15 min. lengvai iki tolygios įkalnės, {reps} × 60 s į kalną sunkiomis pastangomis, atgal žemyn lėtai atsigaunant. Lengvas atvėsimas. Nurodytas tempas – lengvoms dalims.",
  "Easy run + strides": "Lengvas bėgimas + pagreitėjimai",
  "Easy at {at}, then 6 × 20 s relaxed strides with full recovery.": "Lengvai {at}, tada 6 × 20 s atsipalaidavę pagreitėjimai su visišku atsigavimu.",
  "conversational effort": "tokiomis pastangomis, kad galėtumėte kalbėtis",
  "Conversational, {at}.": "Pokalbio tempu, {at}.",
  "you should be able to chat": "turėtumėte galėti kalbėtis",
  "Long run with {km} km at goal pace": "Ilgas bėgimas su {km} km tiksliniu tempu",
  "Easy at {at}, then the last {km} km at goal pace {gp}/km.": "Lengvai {at}, tada paskutinius {km} km tiksliniu tempu {gp}/km.",
  "Steady and relaxed, {at}.": "Tolygiai ir atsipalaidavus, {at}.",
  "This run takes over 75 minutes: take water and a gel.": "Šis bėgimas truks ilgiau nei 75 min.: pasiimkite vandens ir gelio.",
  "Easy at {at}, then the last {km} km at goal pace {gp}/km. Take water and a gel on runs over 75 minutes.": "Lengvai {at}, tada paskutinius {km} km tiksliniu tempu {gp}/km. Bėgdami ilgiau nei 75 min., pasiimkite vandens ir gelio.",
  "steady effort": "tolygiomis pastangomis",
  "Steady and relaxed, {at}. Take water and a gel on runs over 75 minutes.": "Tolygiai ir atsipalaidavus, {at}. Bėgdami ilgiau nei 75 min., pasiimkite vandens ir gelio.",
  "easy enough to talk": "pakankamai lengvai, kad galėtumėte kalbėtis",
  "3 × 1 km at goal pace": "3 × 1 km tiksliniu tempu",
  "15 min easy, 3 × 1 km at goal pace {gp}/km with 2 min jog, easy cool-down. Stay sharp, don't push.": "15 min. lengvai, 3 × 1 km tiksliniu tempu {gp}/km su 2 min. lėtu bėgimu, lengvas atvėsimas. Išlikite žvalūs, nepersistenkite.",
  "Progression run": "Greitėjantis bėgimas",
  "Start easy and get gradually faster; run the last 15 min around {at}.": "Pradėkite lengvai ir palaipsniui greitėkite; paskutines 15 min. bėkite maždaug {at}.",
  "a strong but steady effort": "stipriai, bet tolygiai",
  "Moved “{title}” from {from} to {to}: you can't train on {from}.": "„{title}“ perkelta iš {from} į {to}: {from} negalite treniruotis.",
  "No “{title}” on {day}: you marked it as can't train.": "{day} be „{title}“: pažymėjote „negaliu treniruotis“.",
  "{day} left free: you marked it as can't train.": "{day} palikta laisva: pažymėjote „negaliu treniruotis“.",
  "{day} is a short recovery run: you asked for low intensity.": "{day} – trumpas atsigavimo bėgimas: prašėte mažo intensyvumo.",
  "Short easy run": "Trumpas lengvas bėgimas",
  "Goal pace {gp}/km ({time}). Start a little slower than goal pace for the first km or two.": "Tikslinis tempas {gp}/km ({time}). Pirmą ar du kilometrus bėkite šiek tiek lėčiau nei tikslinis tempas.",
  "There are hardly any runs in the last six weeks, so this starts gently.": "Per paskutines šešias savaites bėgimų beveik nėra, todėl pradedama švelniai.",
  "You averaged {avg} km a week over the last six weeks, but only {last} km in the last two.": "Per paskutines šešias savaites vidutiniškai nubėgdavote {avg} km per savaitę, bet per paskutines dvi – tik {last} km.",
  "You averaged {avg} km a week over the last six weeks and {recent} km a week over the last two.": "Per paskutines šešias savaites vidutiniškai nubėgdavote {avg} km per savaitę, o per paskutines dvi – {recent} km per savaitę.",
  "You completed {pct}% of your planned sessions.": "Atlikote {pct}% suplanuotų treniruočių.",
  "There was no plan to compare against yet.": "Kol kas nebuvo plano, su kuriuo būtų galima palyginti.",
  "Your fitness score is about {vdot}, which puts your easy pace around {easy}/km.": "Jūsų formos balas apie {vdot}, todėl lengvas tempas – apie {easy}/km.",
  "Your fitness score is about {vdot}, up from {before} a month ago, which puts your easy pace around {easy}/km.": "Jūsų formos balas apie {vdot} (prieš mėnesį buvo {before}), todėl lengvas tempas – apie {easy}/km.",
  "Your fitness score is about {vdot}, down from {before} a month ago, which puts your easy pace around {easy}/km.": "Jūsų formos balas apie {vdot} (prieš mėnesį buvo {before}), todėl lengvas tempas – apie {easy}/km.",
  "Runs with heart rate or steady paces will let the program set exact paces; until then, go by feel.": "Bėgimai su pulsu ar tolygiu tempu leis programai nustatyti tikslius tempus; iki tol bėkite pagal pojūčius.",
  "This block starts around {start} km a week and peaks near {peak} km, with one or two speed sessions a week ({style}) and a long run up to {long} km.": "Šis ciklas prasideda nuo maždaug {start} km per savaitę ir pasiekia apie {peak} km, su viena ar dviem greičio treniruotėmis per savaitę ({style}) ir ilgu bėgimu iki {long} km.",
  "This block starts around {start} km a week and peaks near {peak} km, with one speed session a week ({style}) and a long run up to {long} km.": "Šis ciklas prasideda nuo maždaug {start} km per savaitę ir pasiekia apie {peak} km, su viena greičio treniruote per savaitę ({style}) ir ilgu bėgimu iki {long} km.",
  "This block is about {start} km a week, with one or two speed sessions a week ({style}) and a long run up to {long} km.": "Šis ciklas – apie {start} km per savaitę, su viena ar dviem greičio treniruotėmis per savaitę ({style}) ir ilgu bėgimu iki {long} km.",
  "This block is about {start} km a week, with one speed session a week ({style}) and a long run up to {long} km.": "Šis ciklas – apie {start} km per savaitę, su viena greičio treniruote per savaitę ({style}) ir ilgu bėgimu iki {long} km.",
  "You had a quieter couple of weeks, so it eases you back in before building.": "Pastarosios dvi savaitės buvo ramesnės, todėl prieš didinant krūvį pradedama švelniau.",
  "The last plan was hard to fit in, so this one is a little lighter. Hitting most sessions beats a few big ones.": "Ankstesnį planą buvo sunku įsprausti, todėl šis kiek lengvesnis. Geriau atlikti daugumą treniruočių nei kelias dideles.",
  "Every fourth week is lighter so the work can sink in.": "Kas ketvirta savaitė lengvesnė, kad organizmas spėtų prisitaikyti.",
  "It tapers into race day so you arrive fresh for {time} at {race}.": "Prieš varžybas krūvis mažinamas, kad į {race} atvyktumėte pailsėję ir siektumėte {time}.",
  "You're on track for {time} at {race}; consistency will keep you there.": "Jums sekasi siekti {time} {race}; reguliarumas padės to išlaikyti.",
  "{time} at {race} is within reach; steady weeks and the long runs matter most.": "{time} {race} pasiekiama; svarbiausia – tolygios savaitės ir ilgi bėgimai.",
  "{time} at {race} looks ambitious from your current fitness, so this block builds safely rather than chasing the target pace.": "Pagal dabartinę formą {time} {race} atrodo ambicinga, todėl šis ciklas formą stiprina saugiai, o ne vaikosi tikslinio tempo.",
  "Race week": "Varžybų savaitė",
  "Taper: less volume, stay sharp": "Krūvio mažinimas: mažiau apimties, išlaikykite žvalumą",
  "Lighter week to absorb": "Lengvesnė savaitė atsigauti",
  "Ease back in": "Švelni pradžia",
  "Settle into the routine": "Įsivažiavimas",
  "Warm-up days": "Pasiruošimo dienos",
  "Longest run of the block": "Ilgiausias ciklo bėgimas",
  "Build": "Krūvio didinimas"
}
```

### Server · Demo data

```json
{
  "Coach Demo": "Demo treneris",
  "Work trip": "Komandiruotė",
  "Legs heavy after the weekend": "Po savaitgalio sunkios kojos",
  "Track intervals": "Intervalai stadione",
  "Tempo": "Tempo bėgimas",
  "Morning run": "Rytinis bėgimas",
  "{h} h": "{h} val.",
  "{h} h {m} min": "{h} val. {m} min.",
  "{day}: easy instead of “{title}”, because your watch shows you are not recovered.": "{day}: lengvai vietoj „{title}“, nes laikrodis rodo, kad neatsigavote.",
  "Very easy and short. Sleep and recovery come first today.": "Labai lengvai ir trumpai. Šiandien svarbiausia miegas ir atsigavimas.",
  "Your watch shows you are not fully recovered today:": "Laikrodis rodo, kad šiandien nesate visiškai atsigavę:",
  "Could not read sleep and recovery data from Garmin.": "Nepavyko nuskaityti miego ir atsigavimo duomenų iš Garmin.",
  "Slept only {time}.": "Miegota tik {time}",
  "Poor sleep (score {score}).": "Prastas miegas (balas {score}).",
  "Resting heart rate {now} bpm, normally {usual}.": "Ramybės pulsas {now} k./min., paprastai {usual}.",
  "HRV {now} ms, below the usual {low}–{high}.": "HRV {now} ms, žemiau įprasto {low}–{high}.",
  "HRV is out of balance.": "HRV nesubalansuotas.",
  "Body Battery only reached {v}.": "Body Battery pasiekė tik {v}.",
  "The Runn trainer returned an empty plan. Try again.": "Runn treneris grąžino tuščią planą. Bandykite dar kartą.",
  "The Runn trainer is not available right now. Try again later.": "Runn treneris šiuo metu nepasiekiamas. Bandykite vėliau.",
  "The Runn trainer is busy right now. Try again in a minute.": "Runn treneris šiuo metu užimtas. Bandykite po minutės.",
  "Couldn’t reach the Runn trainer. Try again in a moment.": "Nepavyko susisiekti su Runn treneriu. Bandykite netrukus.",
  "The Runn trainer couldn’t answer this one. Try again.": "Runn treneris negalėjo į tai atsakyti. Bandykite dar kartą.",
  "The Runn trainer’s answer was incomplete. Try again.": "Runn trenerio atsakymas nepilnas. Bandykite dar kartą.",
  "You can only use your own Runn trainer.": "Galite naudoti tik savo Runn trenerį.",
  "Plans from the Runn trainer need the subscription ({price} € a month).": "Runn trenerio planams reikia prenumeratos ({price} € per mėn.).",
  "Your personal trainer writes your plan. The Runn trainer still gives you insights and daily advice.": "Planą sudaro jūsų asmeninis treneris. Runn treneris vis tiek teikia įžvalgas ir dienos patarimus.",
  "The Runn trainer is already writing your plan.": "Runn treneris jau rašo jūsų planą.",
  "Auto mode is for runners.": "Automatinis režimas skirtas bėgikams.",
  "You already have the Runn trainer.": "Runn trenerį jau turite.",
  "Only the runner can ask for a new recommendation.": "Naujos rekomendacijos gali paprašyti tik bėgikas.",
  "Only the runner can do that.": "Tai gali padaryti tik bėgikas.",
  "The Runn trainer is already working on this. Give it a moment.": "Runn treneris jau tuo užsiima. Palaukite akimirką.",
  "There is no recommendation for that day.": "Tai dienai rekomendacijos nėra.",
  "That recommendation was already handled.": "Ši rekomendacija jau apdorota.",
  "Nothing to change today.": "Šiandien nėra ką keisti.",
  "Changed by the Runn trainer: {reason}": "Pakeitė Runn treneris: {reason}",
  "Moved from {date} by the Runn trainer.": "Runn treneris perkėlė iš {date}.",
  "Rest day": "Poilsio diena",
  "There is nothing to undo.": "Nėra ką atšaukti.",
  "This needs the Runn trainer subscription ({price} € a month).": "Tam reikia Runn trenerio prenumeratos ({price} € per mėn.).",
  "Test subscriptions are only available on a development server.": "Bandomosios prenumeratos galimos tik kūrimo serveryje.",
  "The payment service is not available right now. Try again later.": "Mokėjimų paslauga šiuo metu nepasiekiama. Bandykite vėliau.",
  "Payments are not set up on this server yet.": "Šiame serveryje mokėjimai dar nenustatyti.",
  "There is no payment account to manage.": "Nėra mokėjimo paskyros, kurią būtų galima tvarkyti.",
  "Garmin is temporarily refusing sign-ins from this server. Wait a few minutes and try again.": "Garmin laikinai neleidžia prisijungti iš šio serverio. Palaukite kelias minutes ir bandykite dar kartą."
}
```
