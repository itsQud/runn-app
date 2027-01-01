# Runn paleidimas nemokamai Oracle Cloud „Always Free“

Runn veiks jūsų nemokamame Oracle serveryje visą parą, su savo domenu ir automatiniu HTTPS.
Didžiąją darbo dalį atlieka skriptas `deploy/oracle/setup.sh`.

Užtruks apie 30–45 minutes. Didžioji laiko dalis tenka Oracle registracijai.

## 1. Oracle paskyra

1. Užsiregistruokite oracle.com/cloud/free. Reikės kortelės patvirtinimui: „Always Free“ resursai nieko nekainuoja.
2. Pasirinkite **Home region** arčiausiai jūsų, pavyzdžiui, Frankfurtą ar Stokholmą. Vėliau jo pakeisti nebegalėsite.

## 2. Serverio sukūrimas

1. Console → **Compute → Instances → Create instance**.
2. **Image:** Canonical **Ubuntu 24.04**.
3. **Shape:** **Ampere (VM.Standard.A1.Flex)**, 1 OCPU ir 6 GB RAM, pažymėta „Always Free eligible“.
   Jei rašo „Out of capacity“, pabandykite vėliau arba rinkitės **VM.Standard.E2.1.Micro** (taip pat nemokamas, Runn užteks).
4. **SSH keys:** spauskite „Save private key“ ir išsaugokite failą, pavyzdžiui, `oracle-runn.key`.
5. **Create**. Kai būsena taps „Running“, užsirašykite **Public IP address**.

## 3. Prievadai 80 ir 443 (Oracle pusėje)

1. Instance puslapyje atidarykite **Subnet**, tada **Default Security List** ir pasirinkite **Add Ingress Rules**.
2. Source CIDR `0.0.0.0/0`, IP Protocol TCP, Destination port range `80,443`, tada **Add**.

Pačiame serveryje šiuos prievadus atidarys skriptas.

## 4. Domenas

Pas savo domeno registratorių (pavyzdžiui, Hostinger → Domains → DNS) pridėkite įrašą:

| Type | Name | Value |
|---|---|---|
| A | `@` (arba `app`) | serverio Public IP |

DNS pasikeitimas gali užtrukti nuo kelių minučių iki valandos.

## 5. Prisijungimas prie serverio

Mac terminale:

```bash
chmod 600 ~/Downloads/oracle-runn.key
```

```bash
ssh -i ~/Downloads/oracle-runn.key ubuntu@JŪSŲ_IP
```

## 6. Prieiga prie GitHub kodo (saugykla privati)

Serveryje sukurkite raktą, kuris galės tik skaityti kodą:

```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519 && cat ~/.ssh/id_ed25519.pub
```

Nukopijuokite išvestą eilutę. Tada GitHub → `itsQud/runn-app` → **Settings → Deploy keys → Add deploy key** → įklijuokite (palikite „Allow write access“ nepažymėtą).

Patikrinkite:

```bash
ssh -o StrictHostKeyChecking=accept-new -T git@github.com
```

Turi parašyti „successfully authenticated“.

## 7. Diegimas

Serveryje paleiskite (vietoj `runn.jusu-domenas.lt` įrašykite savo domeną):

```bash
git clone --branch main git@github.com:itsQud/runn-app.git /tmp/runn-setup && bash /tmp/runn-setup/deploy/oracle/setup.sh runn.jusu-domenas.lt
```

Skriptas įdiegia Node.js 24 ir Caddy, atidaro prievadus, nukopijuoja kodą į `/opt/runn`, jį sukompiliuoja ir paleidžia kaip
paslaugą, kuri pati pasileidžia iš naujo po klaidos ar serverio perkrovimo.

## 8. Raktai

```bash
sudo nano /etc/runn.env
```

Įrašykite bent `ANTHROPIC_API_KEY` ir `ANTHROPIC_WORKSPACE_ID` (tuos pačius, kaip `.env.local`). Išsaugokite (Ctrl+O, Enter, Ctrl+X) ir perkraukite:

```bash
sudo systemctl restart runn
```

Atidarykite `https://runn.jusu-domenas.lt`. Pirmą kartą HTTPS sertifikatas gaunamas per kelias sekundes.

## 9. Kasdienis naudojimas

- **Atnaujinti į naujausią kodą** (po kiekvieno push į GitHub):

  ```bash
  bash /opt/runn/deploy/oracle/update.sh
  ```

  Prieš atnaujinant skriptas padaro duomenų bazės kopiją.
- **Žurnalas:** `journalctl -u runn -f`
- **Duomenys:** `/var/lib/runn/runn.db`. Kasdienės kopijos (14 paskutinių) saugomos `/var/lib/runn/backups/`.
  Kartą per savaitę parsisiųskite kopiją į savo kompiuterį (komanda vykdoma Mac terminale):

  ```bash
  scp -i ~/Downloads/oracle-runn.key "ubuntu@JŪSŲ_IP:/var/lib/runn/backups/*" ~/Downloads/
  ```

  Kopijų failai priklauso `runn` vartotojui. Jei `scp` neleidžia jų skaityti, serveryje pirmiau paleiskite `sudo chmod -R a+r /var/lib/runn/backups`.

## 10. Kitų paslaugų adresai

Google, Apple ir Stripe adresai tokie patys, kaip aprašyta [DEPLOY-hostinger.md](DEPLOY-hostinger.md), 5 skyriuje.
Raktus įrašykite į `/etc/runn.env` ir paleiskite `sudo systemctl restart runn`.

## 11. Automatinis diegimas

Sujungus PR į `main`, GitHub paleidžia testus (`.github/workflows/ci.yml`), o jiems praėjus prisijungia prie serverio ir įdiegia tą commitą.
Prieš diegimą padaroma duomenų bazės kopija (`before-update-….db`, laikoma 20 naujausių). Jei nauja versija nepasileidžia, serveris grįžta į ankstesnę, o GitHub rodo klaidą.

Paruošiama vieną kartą:

1. Sukurkite atskirą raktą tik diegimui: `ssh-keygen -t ed25519 -N '' -C github-deploy -f deploy-key`
2. Serveryje, diegiančio vartotojo `~/.ssh/authorized_keys`, pridėkite eilutę. Su šiuo raktu galima paleisti tik diegimą:
   `restrict,command="/opt/runn/deploy/oracle/ci-deploy.sh" ssh-ed25519 AAAA… github-deploy`
3. GitHub → **Settings → Secrets and variables → Actions → Secrets**:
   - `DEPLOY_SSH_KEY`: privatus raktas (visas `deploy-key` failas), tada failą ištrinkite
   - `DEPLOY_TARGET`: `vartotojas@serverio-adresas`
   - `DEPLOY_KNOWN_HOSTS`: serverio rakto eilutė iš savo `known_hosts` failo, kurioje įrašytas tas pats adresas
4. Skiltyje **Variables** pridėkite `DEPLOY_ENABLED` = `true`.

Laikinai sustabdyti: `DEPLOY_ENABLED` pakeiskite į `false`. Atšaukti prieigą: ištrinkite eilutę iš `authorized_keys`.

## Jei kas neveikia

| Problema | Ką daryti |
|---|---|
| Svetainė neatsidaro | Patikrinkite 3 žingsnį (Security List) ir ar domenas rodo į IP: `dig +short runn.jusu-domenas.lt` |
| „502“ klaida | Neveikia Runn: `journalctl -u runn -n 50` |
| HTTPS klaida | `journalctl -u caddy -n 50`; dažniausiai DNS dar neatsinaujino |
| Oracle išjungė serverį | Oracle kartais sustabdo labai mažai naudojamus nemokamus serverius. Paskyrą pavertus „Pay As You Go“ (nemokami resursai vis tiek nieko nekainuoja), to nebedaro. |
