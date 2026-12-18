# Runn paleidimas Hostinger „Node.js web apps“

Runn yra vienas Node.js serveris. Jis rodo svetainę, atsako į `/api` užklausas ir laiko duomenis viename SQLite faile.
Šios instrukcijos skirtos Hostinger **Business** arba **Cloud** planui su „Node.js web apps“ funkcija.

## 0. Prieš pradedant

- Kodas turi būti GitHub saugykloje (`itsQud/runn-app`), o visi pakeitimai turi būti įkelti (commit ir push).
- Reikia domeno, pavyzdžiui `runn.lt`. Jį galima įsigyti Hostinger arba prijungti esamą.
- Turėkite po ranka Anthropic API raktą ir darbo erdvės ID (tuos pačius, kaip `.env.local`).

## 1. Duomenų aplankas (svarbiausia)

Duomenų bazė **neturi būti programos aplanke**, nes jį kiekvienas diegimas gali perrašyti.

1. Atidarykite hPanel → **File Manager**.
2. Namų aplanke (šalia `domains/`) sukurkite aplanką, pavyzdžiui, `runn-data`.
3. Užsirašykite pilną kelią, pavyzdžiui, `/home/u123456789/runn-data`. Jis matomas File Manager viršuje.

## 2. Programos sukūrimas

1. hPanel → **Websites** → **Add website** → **Node.js Apps**.
2. Pasirinkite **Import Git repository**, prijunkite GitHub, pasirinkite `runn-app` ir šaką `feature-dashboard-ui-10296059230059215463` (arba tą, į kurią sujungsite pakeitimus).
3. Nustatymai:

   | Laukas | Reikšmė |
   |---|---|
   | Node.js version | **24.x** |
   | Install command | `npm install` |
   | Build command | `npm run build` |
   | Start command | `npm start` |
   | Output / entry | jei klausia, nurodykite `server/index.ts` arba palikite numatytąjį, nes paleidžia `npm start` |

## 3. Aplinkos kintamieji (Environment variables)

Būtini:

| Kintamasis | Reikšmė |
|---|---|
| `APP_ORIGIN` | `https://jūsų-domenas.lt` (be `/` gale) |
| `RUNN_DATA_DIR` | 1 žingsnio kelias, pavyzdžiui `/home/u123456789/runn-data` |
| `ANTHROPIC_API_KEY` | jūsų raktas |
| `ANTHROPIC_WORKSPACE_ID` | `wrkspc_…` (reikia, jei raktas asmeninis `sk-ant-usr-…`) |

Pagal poreikį:

| Kintamasis | Kam |
|---|---|
| `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET` | Runn trenerio prenumerata (8,90 €/mėn.). **Be jų viešame serveryje prenumeratos įjungti negalima.** |
| `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` | Strava prijungimas |
| `WHOOP_CLIENT_ID`, `WHOOP_CLIENT_SECRET` | WHOOP prijungimas (žr. `docs/WHOOP.md`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | „Tęsti su Google“ (kaip gauti: `docs/SOCIAL-SIGNIN.md`) |
| `APPLE_SERVICES_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | „Tęsti su Apple“ |

`NODE_ENV=production` nustatyti nereikia, nes jį nustato `npm start`. `PORT` nustato Hostinger.

## 4. Diegimas ir patikra

1. Paspauskite **Deploy** ir palaukite, kol baigsis `npm run build`.
2. Atidarykite `https://jūsų-domenas.lt`. Turi atsidaryti pagrindinis puslapis.
3. Užsiregistruokite kaip bėgikas. Turi atsidaryti „Kaip norite gauti treniruotes?“.
4. **Patikrinkite, ar duomenys išlieka:** paspauskite **Redeploy** ir vėl prisijunkite tuo pačiu vartotoju.
   Jei paskyros nebėra, `RUNN_DATA_DIR` nustatytas neteisingai arba Hostinger tą aplanką išvalo. Tokiu atveju parašykite, ir perkelsime duomenų bazę kitur.
5. Patikrinkite, ar `runn-data` aplanke atsirado `runn.db`. Po minutės turi atsirasti ir `backups/runn-YYYY-MM-DD.db`.

## 5. Adresai, kuriuos reikia nurodyti kitur

Pakeiskite `jūsų-domenas.lt` savo domenu:

- **Strava** (strava.com/settings/api): „Authorization Callback Domain“ = `jūsų-domenas.lt`
- **Google** (console.cloud.google.com → Credentials): Authorized redirect URI = `https://jūsų-domenas.lt/api/auth/oauth/google/callback`
- **Apple** (Services ID): Return URL = `https://jūsų-domenas.lt/api/auth/oauth/apple/callback`
- **Stripe** (Developers → Webhooks): endpoint `https://jūsų-domenas.lt/api/stripe/webhook`, įvykiai `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`

## 6. Atsarginės kopijos

Serveris kasdien įrašo duomenų bazės kopiją į `runn-data/backups/` ir laiko paskutines 14.
Kartą per savaitę parsisiųskite naujausią kopiją į savo kompiuterį per File Manager. Jei sugestų Hostinger diskas, kopijos serveryje irgi dingtų.

## 6a. Ištrinti visas paskyras ir palikti tik dvi demo

Jei viešame serveryje yra senų ar bandomųjų paskyrų, o reikia palikti tik `demo-coach@demo.com` ir `demo-user@demo.com`:

1. hPanel → Node.js programa → **Environment variables** → pridėkite `RUNN_RESET_ACCOUNTS` su šiandienos data, pavyzdžiui `2026-12-03`.
2. **Save** ir **Redeploy**.
3. Paleisdamas serveris vieną kartą ištrins **visas** paskyras su visais jų duomenimis ir sukurs dvi demo paskyras.
   Prieš tai jis padaro kopiją `runn-data/backups/runn-before-reset-….db`. Žurnale (**Logs**) bus eilutė `RUNN_RESET_ACCOUNTS: … accounts deleted`.
4. Kintamąjį galite palikti: su ta pačia reikšme serveris paskyrų antrą kartą netrins. Kad vėl ištrintų, reikia įrašyti naują reikšmę.

## 7. Ko nedaryti

- Demo paskyras `demo-coach@demo.com` ir `demo-user@demo.com` (slaptažodis `demo`) serveris sukuria pats pirmo paleidimo metu. `npm run seed` paleisti nereikia.
  Slaptažodis viešas, todėl Runn treneris šioms paskyroms viešame serveryje išjungtas, kad niekas nenaudotų jūsų Anthropic kreditų.
  Jei vis tiek norite rodyti demonstraciją su Runn treneriu, nustatykite `RUNN_DEMO_TRAINER=1` ir sekite išlaidas Anthropic konsolėje.
- Nekelkite `.env.local` į GitHub. Raktai laikomi tik Hostinger aplinkos kintamuosiuose.

## Žinoma rizika

„Node.js web apps“ yra valdoma platforma: Hostinger gali perkrauti programą. Ryto automatinio režimo užduotis veikia pačiame serveryje,
todėl perkrovimas jos neišjungia, nes ji pasileidžia iš naujo kartu su serveriu. Jei pastebėtumėte, kad programa „užmiega“ ir rytais neveikia,
patikimesnis variantas būtų Hostinger VPS.
