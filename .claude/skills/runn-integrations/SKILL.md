---
name: runn-integrations
description: Use when changing how Runn connects to or imports from Garmin, Strava, Suunto, WHOOP, Oura, the iCalendar feed, Stripe or Google/Apple sign-in.
---

# Runn integrations

## Read first

| Service | Doc | Code |
|---|---|---|
| Garmin (unofficial, garth-style sign-in; MCP server per runner) | `README.md` notes, `docs/AUTOMATIC-TRAINING-HISTORY.md` for the official-API direction | `server/garmin/` |
| Strava (OAuth) | `README.md#configuration` | `server/strava.ts` |
| Suunto (OAuth + webhooks) | `docs/SUUNTO.md` | `server/suunto.ts`, `server/suuntoWebhook.ts` |
| WHOOP (OAuth, API v2) | `docs/WHOOP.md` | `server/whoop.ts` |
| Oura (OAuth, API v2) | `README.md#configuration` | `server/oura.ts` |
| Merging activities across services | `README.md` | `server/activities.ts`, `server/activityDetails.ts` |
| Sleep, HRV, recovery | `README.md` | `server/wellness.ts`, `server/wellnessRetry.ts` |
| Calendar feed (iCal) | `README.md` | `server/calendarFeed.ts` |
| Google / Apple sign-in | `docs/SOCIAL-SIGNIN.md` | `server/oauth.ts`, `src/pages/auth/SocialSignIn.tsx` |
| Stripe subscription | `README.md` (Payments) | `server/subscription.ts` |
| Env vars for all of these | `docs/product/SETUP.md`, `.env.example` | |

## Rules

- Every service is optional. Without its keys the feature hides or says it is not set up; nothing else breaks.
- Store tokens only, never passwords. Tokens live in the SQLite database, never in logs or the repo.
- The same workout from two services is shown once. Keep the existing source-priority rules in `server/activities.ts`.
- A missing day in an incomplete sync is unknown, not a rest day. Do not treat missing recovery data as good recovery.
- Garmin endpoints are unofficial and can change; fail soft and keep errors readable.
- The adaptive coach pilot must not read provider data (see `docs/ADAPTIVE-COACH.md`).
- Respect each provider's rate limits and terms; do not add scraping or background calls beyond the existing daily job without saying so in the PR.
- New env vars go in `.env.example` and in the table in `docs/product/SETUP.md`.
