# RUNN native build and physical acceptance

## Status

There is no claim of uninterrupted, field-verified background tracking. The web recorder was removed; recording exists only in the native build. A native debug or simulator build, when green, establishes compilation and packaging, not physical-device acceptance. Do not remove the field-test gate or advertise “Multi-Band” based on a toggle or on reported `±m`.

## Build and install

Use Node 24, JDK 21, Android SDK 36/Android Studio for Android, and Xcode 26+ on macOS for iOS. The mobile app uses Capacitor 8.5.3 and bundles the same RUNN frontend; it does not point the privileged WebView at the live website. Existing account and recording endpoints use RUNN's HTTPS origin. Release metadata and signing identities must be set by the project owner.

1. From repository root: `npm ci && npm run build`.
2. From `native/`: `npm install --ignore-scripts --no-audit --no-fund`.
3. Android: `npm run prepare:android`, then `cd android && ./gradlew :app:assembleDebug`. Install `app/build/outputs/apk/debug/app-debug.apk` on an authorized device using `adb install -r` or Android Studio. A release APK/AAB uses the project's signing process, not the debug artifact.
4. iOS: `npm run prepare:ios`, then open `ios/App/App.xcodeproj`. Select the authorized team and physical device, use the app's registered bundle ID, and build/run with Xcode. The Core Location recorder does not implement a separate iOS Live Activity with lock-screen pause/finish actions; that part is still open. For installs beyond development devices, use the project's provisioning and TestFlight process. The unsigned simulator artifact cannot be installed on a real iPhone.
5. Native CI uploads a debug APK and unsigned simulator build when available. Run it from the exact approved commit. Authentication, cookie persistence, session replacement, permissions, suspension, network loss and UI still need device tests. Browser OAuth/partner redirects are not certified by native compilation; existing web integrations remain unchanged.

## Phone test matrix

On Android 13+, RUNN asks once about the optional workout notification. It is
needed to see the workout notification's controls, not to record. Allow precise
location while using the app and start the workout with RUNN visible. No
"Allow all the time" location permission is required and the app does not ask
for a battery-optimization exemption. With notifications off, open RUNN for
workout controls. Android still requires the location foreground service to
supply its service notification.

For each test record phone/OS, app build, permissions (precise vs approximate), route reference, competing app/control device, screen state, elapsed and moving time, actual GNSS timestamps, maximum unexplained gap, total distance/relative error, splits, battery start/end and temperature. Compare matched conditions; don't interpret a competitor's distance as survey truth. Use a known-distance route with open sky and a measured route with urban/canopy segments when available. Never infer route distance inside a tunnel.

| Test | Pass criteria before release |
| --- | --- |
| 60 min locked, Android and iPhone | No unexplained recording pause, points continue when the OS exposes position; lock time represented. |
| 120 min locked, Android and iPhone | Same; record battery consumption against a baseline and competing app. |
| App switch and incoming call | Native activity remains alive in normal background; lifecycle unchanged except explicit controls. |
| Offline, then reconnect | Local raw/processed records survive; Android's network-constrained native WorkManager uploads using the authenticated owner; iOS retries when the authenticated app becomes active and can submit. One saved activity, no lost queue on transient error. Test app background separately. |
| Tunnel/GPS loss | Gap visible; after reacquisition no straight-line bridge, fabricated split or massive speed jump. |
| Battery saver and reduced accuracy | Correct status, no false claim of precise fix; document OEM/OS restrictions. |
| Android notification permission denied | Clean install on Android 13+, allow precise location, choose **Don't allow** for notifications; recording starts and persists through lock, in-app pause/resume/finish work after unlocking, and no notification prompt repeats on a second workout. Enable notifications in Settings then repeat: Android drawer actions should now be available, subject to OS lock-screen visibility settings. |
| Android precise location denied | Clean install or revoke precise location, grant only approximate location and start; recording must refuse clearly without creating a live workout. Then grant precise location and repeat. |
| Lock-screen actions | Android notification pause/resume/finish, no duplicated services. iOS check system indicator; if no native lock-screen UI, mark this acceptance item blocked, not passed. |
| Crash, kill and restart | Reopen to durable checkpoint or paused state as supported; no reconstruction of unmeasured activity. Force-stop is separate from system interruption. |
| Account change and deletion | No cross-account access/upload; native storage retains pending records until acknowledgement or explicit discard. |

Android may report used-in-fix constellation and carrier frequencies where the receiver exposes them. Those observations do not prove which inputs were used for a fused location fix. iOS does not expose per-fix carrier frequency through Core Location. Local measurements remain distinct from processed points; numerical drift limits are quality heuristics, not validated device accuracy promises. Optional auto-pause must not translate GPS loss into false movement or intentionally acquire user location outside an active workout.

Native reference: [Capacitor 8.5.3](https://github.com/ionic-team/capacitor/releases/tag/8.5.3), [Android location foreground services](https://developer.android.com/develop/background-work/services/fgs/service-types#location), [Core Location background updates](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background).
