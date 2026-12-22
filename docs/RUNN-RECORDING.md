# RUNN GPS recording

## Browser recorder: removed

The browser recorder was removed on 22 December 2026, because a browser stops GPS when the screen locks or the page is hidden. The website shows no Record button, and `#/record` opens Activities. The same frontend inside the Capacitor app (`isNativeRecordingPlatform()`) still shows Record and uses `NativeRecordActivity`.

Kept for the phone apps: `native/`, `src/lib/activityRecorder.ts`, `src/lib/nativeRecording.ts` and the owner-only `/api/recordings`, which lists summaries, fetches one track, stores bounded tracks with exact retry protection, and deletes. Recordings saved from the browser stay in `activity_recordings`; the website has no screen for them, so requests for a copy or deletion are handled by email (see the privacy policy). The privacy policy must describe phone recording again before an app is released.

Recordings are a separate history, not imported activities, so a phone route isn't duplicated. There are no provider or coach sends, shared feed or public maps, and no guessed heart rate, altitude or calories.

## Native work still required

- Android: signed app with an explicitly started location-type [foreground service](https://developer.android.com/develop/background-work/services/fgs/service-types#location), visible ongoing notification, precise-location selection and pause/finish actions. Use [high accuracy](https://developers.google.com/android/reference/com/google/android/gms/location/LocationRequest), no default always-on tracking. Supported [GnssStatus](https://developer.android.com/reference/android/location/GnssStatus) may identify carrier frequencies used by satellites; it doesn't prove the fused fix used them.
- iOS: signed app using a user-started [Core Location background session](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background), location background mode and full-accuracy handling. Device and OS choose GNSS frequencies. Keep restricted or reduced accuracy explicit. A PWA or thin WebView alone cannot supply either native background service.
- Store track locally through screen lock, backgrounding and loss of data connection; sync only after explicit save. Reuse shared validation and owner-only API. Verify on physical hardware (Android and iPhone, urban canyon and open sky, mapped route, screen lock, app switch, battery saver, permissions revoked and offline). Measure observed interruptions and distance error; don't promise coverage after force-stop, across all devices, or call a reported accuracy estimate measured multiband accuracy.

References: [W3C Geolocation](https://www.w3.org/TR/2026/REC-geolocation-20260324/), [W3C Wake Lock](https://www.w3.org/TR/screen-wake-lock/), [OSMF tile policy](https://operations.osmfoundation.org/policies/tiles/), [Strava recording](https://support.strava.com/en-us/articles/15402137-how-do-i-record-an-activity-on-strava), [Nike Run Club](https://www.nike.com/nrc-app).
