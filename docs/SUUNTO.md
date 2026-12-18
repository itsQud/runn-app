# Suunto

Runners connect Suunto in **Settings → Data sources**. Runn then imports their workouts, sleep and
Suunto "Resources" (shown where Garmin shows Body Battery), and the activity drawer shows the
recording (heart rate, speed, altitude, cadence, power, route).

Until the server has the Suunto keys below, the Suunto card says "coming soon" and nothing else changes.

## What Suunto requires (only the app owner can do this)

Suunto's Cloud API is for **companies and organisations only**, not personal use.

1. Apply to the **Suunto partner program** at <https://www.suunto.com/partners> (choose *Suunto Cloud API*).
   Approval takes about two weeks and ends with a signed API agreement.
2. Create an account on the **Suunto API Zone** <https://apizone.suunto.com> and subscribe to the
   **Developer API**. Your subscription key is in your profile under *Your subscriptions*.
   The Developer API allows only **10 calls a minute and 200 a week for the whole app**: enough to test
   with a few runners, not for real use.
3. In the API Zone profile, **OAuth settings**: set an app name, a client secret, and the redirect URI
   `{APP_ORIGIN}/api/suunto/callback` (for example `https://runn.example.com/api/suunto/callback`).
   The Client ID is generated.
4. In the same settings, **notifications (webhooks)**: set the notification URL
   `{APP_ORIGIN}/api/suunto/webhook` and a notification secret. Suunto then pushes new workouts,
   sleep and Resources as soon as the watch syncs. It needs a public https address, so it works once
   the app is online.
5. When it works, subscribe to the **Production API** and fill in Suunto's content form. Suunto then
   grants production access and lists Runn in the Suunto app's partner services.

## Server settings

```
SUUNTO_CLIENT_ID=          # OAuth settings → Client ID
SUUNTO_CLIENT_SECRET=      # OAuth settings → the client secret you set
SUUNTO_SUBSCRIPTION_KEY=   # Your subscriptions → primary key
SUUNTO_WEBHOOK_SECRET=     # OAuth settings → notification secret
```

## How it works

- `server/suunto.ts`: sign-in (OAuth), tokens (refreshed one at a time; kept through Suunto's
  occasional false "invalid_grant" answers, and the runner is asked to reconnect only after 5 failures
  in a row), API calls with the subscription key, and webhook signature checks.
- `server/suuntoWebhook.ts`: `POST /api/suunto/webhook`. Answers at once (Suunto waits only 2 seconds),
  then saves the workout or the night. Runners are matched by their Suunto username.
- Sync (button, after connecting, and the morning job) makes three requests per runner: the workout
  list (first time 4 months, then 2 weeks), sleep and Resources (first time 4 weeks, then 3 days).
  Suunto asks partners not to poll, so nothing else runs on a timer.
- The same run recorded by Garmin and Suunto shows once (Garmin's numbers first, then Suunto's, then Strava's).
- Sleep and recovery: when Garmin is connected too, Garmin's numbers are used. From Suunto, "resting
  heart rate" is the lowest heart rate asleep and HRV is the night's average.
- Suunto documents few of its workout stream formats; `parseSuuntoWorkout` follows what other
  partner apps see. Check a real recording once a runner has connected.
