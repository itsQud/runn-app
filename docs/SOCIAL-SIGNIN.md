# „Tęsti su Google“ ir „Tęsti su Apple“

Prisijungimas per Google ir Apple Runn kode jau įdiegtas. Mygtukai prisijungimo puslapyje atsiranda patys, kai serveris gauna raktus.
Reikia tik susikurti raktus pas Google ir Apple ir įrašyti juos:

- kompiuteryje: į `.env.local`, tada iš naujo paleisti `npm run dev`;
- Hostinger: hPanel → jūsų Node.js programa → **Environment variables**, tada **Redeploy**.

Žemiau `DOMENAS` reiškia jūsų adresą, pavyzdžiui `https://runn.lt`, o kompiuteryje `http://localhost:5173`. Jis turi sutapti su `APP_ORIGIN`.

---

## Google (nemokama, apie 10 min.)

1. Atidarykite <https://console.cloud.google.com/> ir prisijunkite Google paskyra.
2. Viršuje pasirinkite **Select a project → New project**, įrašykite pavadinimą `Runn` ir paspauskite **Create**.
3. Meniu **APIs & Services → OAuth consent screen** (arba **Google Auth Platform → Branding**):
   - **App name:** `Runn`, **User support email:** jūsų el. paštas;
   - **Audience:** **External**;
   - **Contact email:** jūsų el. paštas → **Create**.
   - **Data access → Add or remove scopes:** pažymėkite `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` → **Save**.
   - Kol programa yra būsenos **Testing**, prisijungti gali tik **Test users** sąraše esantys žmonės. Kad galėtų visi, **Audience** puslapyje paspauskite **Publish app**. Šiems trims leidimams Google patikros nereikia.
4. **Clients** (arba **Credentials → Create credentials → OAuth client ID**):
   - **Application type:** **Web application**, **Name:** `Runn web`;
   - **Authorized JavaScript origins:** `DOMENAS`;
   - **Authorized redirect URIs:** `DOMENAS/api/auth/oauth/google/callback`.
     Galite įrašyti kelis adresus, pavyzdžiui ir `http://localhost:5173/api/auth/oauth/google/callback`, ir `https://runn.lt/api/auth/oauth/google/callback`;
   - **Create**.
5. Nukopijuokite du raktus:

   ```
   GOOGLE_CLIENT_ID=…apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-…
   ```

Google prisijungimas veikia ir kompiuteryje (`localhost`).

---

## Apple (reikia Apple Developer narystės, 99 $/metus)

Apple priima tik `https` domenus, todėl išbandyti galima tik tada, kai Runn veikia internete (Hostinger), o ne `localhost`.

1. <https://developer.apple.com/account> → **Membership details** → nukopijuokite **Team ID** (10 simbolių). Tai `APPLE_TEAM_ID`.
2. **Certificates, Identifiers & Profiles → Identifiers → +**:
   - pasirinkite **App IDs → App**, **Description:** `Runn`, **Bundle ID:** `lt.runn.app` (arba kitas jūsų pasirinktas);
   - sąraše pažymėkite **Sign in with Apple** → **Continue → Register**.
3. Vėl **Identifiers → +**, šįkart pasirinkite **Services IDs**:
   - **Description:** `Runn web`, **Identifier:** `lt.runn.web`. Tai `APPLE_SERVICES_ID`;
   - **Register**, tada atidarykite jį, pažymėkite **Sign in with Apple** ir paspauskite **Configure**:
     - **Primary App ID:** 2 žingsnyje sukurtas `Runn`;
     - **Domains and Subdomains:** `runn.lt` (be `https://`);
     - **Return URLs:** `https://runn.lt/api/auth/oauth/apple/callback`;
   - **Next → Done → Continue → Save**.
4. **Keys → +**:
   - **Key Name:** `Runn sign in`, pažymėkite **Sign in with Apple → Configure** ir pasirinkite App ID `Runn` → **Save → Continue → Register**;
   - **Download** atsisiunčia failą `AuthKey_XXXXXXXXXX.p8`. Jį galima atsisiųsti **tik vieną kartą**, todėl išsaugokite saugiai;
   - **Key ID** (10 simbolių) yra `APPLE_KEY_ID`.
5. Raktai:

   ```
   APPLE_SERVICES_ID=lt.runn.web
   APPLE_TEAM_ID=XXXXXXXXXX
   APPLE_KEY_ID=XXXXXXXXXX
   APPLE_PRIVATE_KEY=-----BEGIN PRIVATE KEY-----\nMIGT…\n-----END PRIVATE KEY-----
   ```

   `APPLE_PRIVATE_KEY` yra `.p8` failo turinys vienoje eilutėje, eilučių lūžiai pakeisti į `\n`.
   Kompiuteryje vietoj jo galite nurodyti kelią iki failo: `APPLE_PRIVATE_KEY_FILE=/kelias/AuthKey_XXXXXXXXXX.p8`.

---

## Patikra

1. Atidarykite `DOMENAS/#/login`. Turi matytis mygtukai „Tęsti su Google“ ir (arba) „Tęsti su Apple“.
   Jei mygtuko nėra, serveris rakto nemato: patikrinkite kintamojo pavadinimą ir paleiskite serverį iš naujo.
2. Spauskite mygtuką ir prisijunkite. Naujas žmogus pasirenka, ar jis bėgikas, ar treneris. Tada atsidaro programa.
3. Jei grįžtate į prisijungimo puslapį su klaida, serverio žurnale (Hostinger: **Logs**) ieškokite eilutės `[oauth:google]` arba `[oauth:apple]`.
   Dažniausia priežastis yra `redirect_uri_mismatch`: adresas Google ar Apple nustatymuose turi sutapti su `DOMENAS/api/auth/oauth/…/callback` simbolis į simbolį.

Raktų nekelkite į GitHub ir nesiųskite pokalbiuose.

---

## Production name TODO

When Runn moves to its production name/domain: ask Paulius for the new privacy contact email (now `info@runn.holymoly.tech` in `public/privacy.html`), and update the Google Cloud project "Runn" (Branding: home page, privacy policy link, authorized domain; Clients: origins and redirect URIs).
