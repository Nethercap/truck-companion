# Truck Dash native app for Android

A real Android app: Kotlin, Jetpack Compose and MapLibre Native, with its own
interface and no WebView. It's the app that goes to Google Play, with the package
`com.trucksimdash.app`, in place of the Trusted Web Activity in [`../android/`](../android/)
(still in the repo, no longer uploaded). Betas handed out on GitHub keep their own id,
`com.trucksimdash.app.nativa`, so they install next to the Play app; debug builds are
`com.trucksimdash.app.debug`.

## What it does today

| | |
|---|---|
| **Dashboard** | The web's Modern panel (the trip ribbon with where to rest and refuel, and cards that start with the conclusion: arriving early or late, enough fuel, the worst wear), with the turn and the command buttons next to it; or, under Settings, the app's detailed one: speed gauge with the limit, gear, RPM, cruise, warning lights, fuel, GPS distance and time, rest, consumption, current job with pay in your currency, tolls and fines of the session, truck and wear; the delivery card with what the job earned and cost, and a coach job's stops and passengers |
| **Commands** | The 12 buttons of the web panel, up to 3 of your own with any key, and remapping the keys; they press the key on the PC, and their state comes from the game |
| **Connection** | Pairing code through the relay, or directly over the local network; reconnects by itself, and keeps going with another app in front (Moonlight, for example), with a notification showing the next turn, speed and speed limit (the speed is also the status bar icon) |
| **Floating window** | Android's picture-in-picture: the map, the next turn and your speed on top of another app, from a map button or on leaving the app |
| **Your map** | The same vector maps as the web with road shields, the Atlas, bus terminals, car parking and car-only fuel, truck with smooth movement, trail, follow or heading-up with or without 3D, other drivers and TruckersMP players. The turn panel, the buttons and the mini-HUD can be moved and resized ("Move the buttons" in Settings); after moving the map by hand it follows the truck again in 10 seconds |
| **Navigation** | Route to the job, turn instructions, lanes, spoken directions with a choice of voice, volume and timing, nearest fuel or rest, search (with the Atlas and bus terminals where the map has them), waypoints (long-press the map) with the next one's distance and arrival, fastest or shortest, DLCs you don't own, every highway exit, rest warning, the same stop suggestions as the web, which ferry or train to take and its port, a coach job's next stop and timetable, following the game's GPS read from the save (its waypoints as stops, the F5 save warning, places at that distance when the app can't follow it), reporting a navigation problem |
| **With your other devices** | Waypoints, route settings and which device speaks are shared with the session, also over the local network. The app feeds the in-game overlay and your route on the live map, like a dashboard tab |
| **Convoy** | Create or join one, members on the map and in cards, chips at the map's edge for those off screen, quick messages, follow the leader and see their route, kick, share your pay; watching one with its code or link, no game needed |
| **Maps without internet** | Download a map and its road network: the tiles come from a file, and routes keep working |
| **Maps built on the PC** | What "Build my map" built, read from the client over the local network |
| **Demo** | The web's demo drive, with no PC or game |
| **Live map** | Drivers sharing their position on each map, their routes, follow one |
| **Stats** | Totals by game, driving per day, money by currency, records, most used, achievements, logbook with notes and corrections, map of everything driven, year in review to share as an image with the map of the year, any trip as an image with its route, following other drivers, their profiles, and public profiles with no account |
| **Settings** | Share position, route and nickname, units, clock, map override, keep the screen on, mini-HUD contents, route color, navigation zoom (fixed at the level you pick, north up or heading up, or automatic with the speed), 3D view, truck size, fading the map buttons, real base map, lite mode, pay in your currency, the panel link and the OBS overlay for other devices |

The 8 languages of the web. Phone in portrait or landscape.

## What's missing to match the web

- The other styles of the web's panel (`docs/dash/`: classic, European, digital and American)
  and the truck dashboard around the map: only the Modern one is here. A second device can open
  that panel: Settings copies its link.
- Moving each map button on its own: here the buttons move and resize as one block, and so do
  the turn panel and the mini-HUD.
- Google's review: the store listing, the Data safety form and the foreground service
  declaration (`connectedDevice`, with a video) are filled in the Play Console and still
  have to pass it.

Not tried yet: a real phone, the real game, a real account, and hearing the voice (the
emulator here runs without sound). The rest was checked on an emulator, with a fake PC and
local copies of the relay and the account API. That copy of the API is older than
production: following and the stats routes are the ones most worth trying with a real
account, and sending a navigation report was only tried against a stand-in.

On purpose, not like the web:

- The cab view is for mods that copy a PC window onto the truck's GPS screen: it stays on
  the page. The dark-buttons setting is gone because the buttons here are always dark.
- A map built on the PC goes with the flat background instead of measuring whether its
  cities fall on real land, and it can only be read over the local network: with a pairing
  code the page tries `127.0.0.1`, and a phone never gets there.
- Showing the turn in the mini-HUD isn't offered: the turn panel is always on the map.
- The navigation zoom applies with north up too: the map here always guides, there is no
  separate navigation mode. The 3D view is kept by the app (on by default, as the map here was
  always tilted with the heading) and uses the web's tilt.

## How navigation works

The routing and the turn instructions are thousands of carefully measured lines in
`docs/app/pure.js` and `app.js`, checked against real routes by `tools/check_avisos.js`
and `tools/simular_navegacion.js`. Writing them again in Kotlin would create a second
copy that drifts away with every fix, so the app runs that same code in QuickJS, and only
draws the result.

`tools/armar_motor.js` builds one JS file at compile time, into the APK's assets and
never into git:

1. `motor/puente.js`, a fake browser: timers, `fetch`, audio, an empty DOM.
2. proj4, pmtiles (for the port of each ferry, read from one tile of the map), `variants.js`,
   `pure.js` and the translations.

The Modern panel is the exception: `docs/dash/dash.js` goes into the motor for its constants,
`tableroModerno()` in `conduccion.js` writes what its `render()` puts on the page, already as
sentences, and Kotlin lays it out (`ui/TableroModerno.kt`, with the colours and sizes of
`dash.css`). A change to that panel on the web has to be made in `tableroModerno()` too.
3. The declarations of `app.js` that are needed, found by following names from the
   `RAICES` list and what the next two files use; the web isn't touched.
4. `convoy.js`, whole.
5. `motor/conduccion.js`, the API that `nav/MotorNav.kt` calls.

A new rule in the web reaches the app at the next build. Renaming something the motor
depends on fails the build. All of it runs on its own thread with a big stack, so a slow
route never touches the interface. On the emulator: about 10 to 25 ms per telemetry
message, a few seconds for the first route of a map, and about 60 MB of memory.

Without a JIT the same code runs many times slower than in a browser, and what costs nothing
there can take over here: a route across the whole map is seconds of QuickJS on a fast PC, and
everything waits behind it, also the search. So nothing expensive may run on every telemetry
message. `createBusyGate` and `createOffRouteRetry` in `pure.js` space out what repeats, and
the map shows "Calculating the route" while the engine is stuck on one thing. Measure long
routes (Ketchum to Peoria is 2,400 km), not only the demo route, which is 670 km.

**The catch:** the code that writes to the page runs against a fake DOM, and that never
fails. Something new the web shows on the page does not appear in the app until
`navegacion()` in `conduccion.js` returns it and the interface draws it. New buttons are
the same: each one is a function of `motor`.

## How it talks to the rest

- **Relay**: `/ws/live/<code>`, as one more device of the session. It sends what a
  dashboard tab would: `nav_hud` when the overlay is on, `live_route` when sharing, the
  route plan, the route settings, the voice device and the convoy. Trips aren't sent from
  here: the PC client saves them, and the app only keeps a local list like the web's.
- **Local network**: `ws://<pc>:27766`, the same protocol, plus the plan-only connection
  to the relay when the client passes one. This is why the app allows cleartext traffic
  (`res/xml/red.xml`); everything else is https/wss.
- **Maps**: `.pmtiles` from R2 with range requests, sending a trucksim-dash.com Referer
  (`core/Red.kt`). The tools secret is never in the app: an APK can be opened. The motor's
  `fetch` takes a `rango` too (`FuenteRangos` in `conduccion.js`): `nav/Pedazos.kt` reads that
  piece with Range, or from the downloaded map, for the tile with a ferry's port.
- **Account**: the device link flow of the PC client (`/auth/device`). You approve it on
  the website, and the token stays encrypted with a key from the Android Keystore. The
  app never sees a password. The token works for trips and following; changing the name
  or deleting the account stays on the website, with its cookie.

## Building

You need a JDK 17 or newer (the one inside Android Studio works), the Android SDK, and
`node` on the path (it builds the navigation engine). Tell Gradle where the SDK is with
`ANDROID_HOME` or in `local.properties`.

```bash
./gradlew :app:testDebugUnitTest
```

```bash
./gradlew :app:assembleRelease
```

```bash
adb install -r app/build/outputs/apk/release/app-universal-release.apk
```

Besides the universal APK there is one per architecture (`app-arm64-v8a-release.apk` is
the one for almost any phone). Without `TD_KEYSTORE` in the environment, they are signed
with the debug key:
fine to try on a phone, not for Play. The debug build also adds a card in Settings to
point the app at a local relay and a local account API.

## Beta

Handing the APK to testers, without Play. `BETA.md` is the text for them.

```bash
powershell -ExecutionPolicy Bypass -File tools/armar_beta.ps1
```

It builds with `TD_BETA=1`, which keeps the beta's id and the label "Truck Dash Beta".
The first time, it creates a signing key in your user folder. It asks for the password each
time and never stores it. It leaves the APKs, named with the version, in `app/build/beta/`.
Keep a copy of the key: installed apps only update from the same key, and a different one means
uninstalling, which loses the settings and the linked account. Raise `versionCode` and
`versionName` in `app/build.gradle.kts` for each beta.

If the app closes by itself, the next launch offers a report to share before anything else starts,
so a crash during startup can still be reported (`core/Fallos.kt`). There's no server behind it:
the tester sends the file. Names in its stack traces are readable because R8 doesn't obfuscate.

A GitHub release for a beta has two traps. Its tag can't start with `v`, which would build the
Windows client and announce it on Discord. And it can't become "latest", because the website's
download button points at `releases/latest/download/TruckDash-windows.zip`.

```bash
gh release create android-0.2.3 --target main --prerelease --latest=false --title "Truck Dash Beta 0.2.3" --notes-file BETA.md app/build/beta/*.apk
```

## Google Play

The Play build is the release bundle without `TD_BETA`: package `com.trucksimdash.app`, label
"Truck Dash". `tools/armar_play.ps1` builds it signed with the upload key (by default the beta
key in your user folder, `-Clave` and `-Alias` for another one), checks the package, the version
and that no location permission crept back in, and leaves
`app/build/play/TruckDash-<version>-<code>.aab`. It asks for the password and never stores it:

```bash
powershell -ExecutionPolicy Bypass -File tools/armar_play.ps1
```

Play App Signing keeps the key that signs what phones install. The upload key only proves the
bundle is yours, and if it's lost Play can register a new one. Play rejects a `versionCode` it
has already seen for the package: raise it in `app/build.gradle.kts` (or pass `TD_VERSION_CODE`)
for each upload. The beta has another id, so its codes don't collide with Play's.

Two things the Play build depends on:

- ABI splits are off when Gradle builds a bundle. With them AGP 9 refuses to build one
  (issuetracker 402800800), and Play already serves each phone its own architecture. APKs keep
  their splits, so build a bundle in a Gradle run of its own.
- MapLibre brings `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` for its location
  component, which the app doesn't use (the truck comes from the telemetry, never from the
  phone's GPS). The manifest removes them with `tools:node="remove"`; without that, Play lists
  the app as asking for location.

The R8 mapping travels inside the bundle, so Play can read the crash traces.

## Testing

Unit tests run on the JVM. What's ported from the web is checked against the web itself,
and what the client sends against the client itself:

```bash
node android-native/tools/generar_golden.js --check
```

```bash
python android-native/tools/generar_telemetria.py --check
```

CI runs both when `app.js`, `pure.js`, `livemap.js` or `client/client.py` change. If one
fails, regenerate it (the same command without `--check`) and port the change to Kotlin.

The navigation engine is tested in Node, with real map data and a truck along the demo
route. One scenario per feature; CI runs it too:

```bash
node android-native/tools/probar_motor.js
```

Node runs V8, and the app runs QuickJS, with a different math library and no `Intl`. With
`--guion` that same run is recorded message by message with a fake clock, and
`MotorGuionTest` repeats it inside Android and compares every step. It needs an emulator
or a phone, so CI doesn't run it. Run it after touching `motor/` or updating QuickJS.

Record the scripts in a folder of your choice:

```bash
node android-native/tools/probar_motor.js --guion guion
```

Install both APKs from `android-native/`:

```bash
./gradlew :app:installDebug :app:installDebugAndroidTest
```

Run the test once. It fails asking for the scripts, and that creates the app's folder:

```bash
adb shell am instrument -w -e class com.trucksimdash.app.MotorGuionTest com.trucksimdash.app.debug.test/androidx.test.runner.AndroidJUnitRunner
```

Upload them, and run the same command again:

```bash
adb push guion/. /sdcard/Android/data/com.trucksimdash.app.debug/files/guion/
```

It reports timings and memory in logcat under the tag `GuionMotor`.

To see the app working without the game, `tools/pc_falsa.py` drives a truck along the
demo route using the real client's `build_payload`:

```bash
python android-native/tools/pc_falsa.py --lan
```

In the emulator, connect by local network to `10.0.2.2`. With `--relay` it talks to a
local relay instead, `--overlay` makes it ask for `nav_hud`, `--poco` runs low on fuel and
rest, `--viejo` reports an old client and `--plan-relay` passes a relay over the local
network; see the top of the script.

## Layout

```
app/src/main/java/com/trucksimdash/app/
  core/        network, tolerant JSON, preferences, token vault, formats
  telemetria/  messages and session state (pure), the socket (SesionRepo)
  mapa/        projections, map catalog, style, MapLibre control
  nav/         the QuickJS bridge (MotorNav), map file cache, navigation state, voice
  vivo/        public live map
  cuenta/      account link and stats API
  ui/          Compose screens
motor/         puente.js and conduccion.js, what surrounds the web's code in the engine
tools/         armar_motor.js, probar_motor.js, generar_golden.js, generar_telemetria.py, pc_falsa.py
```
