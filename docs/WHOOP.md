# WHOOP setup

Runn reads WHOOP through WHOOP's official developer API (v2) with OAuth. One WHOOP app serves every
runner: the server holds its Client ID and Secret, and runners only sign in to WHOOP and allow access.

## 1. Create the WHOOP app

1. Sign in at <https://developer-dashboard.whoop.com> with a WHOOP account (create a Team when asked).
2. **Create App** and fill in:
   - **Name / logo / contact email:** what runners see on WHOOP's consent screen.
   - **Privacy policy URL:** required by WHOOP; use the Runn privacy page.
   - **Redirect URL:** `https://<your-domain>/api/whoop/callback`
     (for local development also add `http://localhost:5173/api/whoop/callback`, or whatever `APP_ORIGIN` is).
   - **Scopes:** `read:profile`, `read:recovery`, `read:sleep`, `read:cycles`, `read:workout`,
     `read:body_measurement`. Runn also asks for `offline` so it gets a refresh token.
3. Copy the **Client ID** and **Client Secret**.

## 2. Configure the server

Set these environment variables (Hostinger: Node.js app → Environment variables) and restart:

```
WHOOP_CLIENT_ID=...
WHOOP_CLIENT_SECRET=...
```

Then Settings → Data sources → WHOOP → **Connect** works for every runner.

## 3. Before going public

A new WHOOP app works for a limited number of members (WHOOP's developer limit for apps that are not
yet approved). For more runners, submit the app for WHOOP's review in the developer dashboard.

## What is imported

| WHOOP | Runn |
|---|---|
| Sleep (main sleep, not naps) | Sleep time, deep / REM / light / awake, sleep score (= WHOOP sleep performance %) |
| Recovery | Resting heart rate, HRV (RMSSD), recovery % (not used while WHOOP is still calibrating) |
| Cycle | Day strain (0–21) on the day the cycle started |
| Workouts | Activities: sport, time, duration, distance, heart rate, elevation, calories |

With Garmin connected too, Garmin's sleep, resting heart rate and HRV win (the two measure HRV
differently, so they are not mixed) and WHOOP adds recovery and strain. A WHOOP workout recorded at
the same time as a Garmin or Strava one is merged into it. WHOOP's API has no second-by-second
recording, so WHOOP-only workouts have no charts in the activity drawer.

Disconnecting in Runn also revokes Runn's access on WHOOP's side.
