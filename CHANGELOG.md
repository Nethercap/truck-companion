# Changelog

Changes to the Truck Dash client, newest first. Each release on GitHub
shows its own section from this file. The web app at trucksim-dash.com
updates on its own and is not versioned here.

## 1.5.54 (2026-12-29)

- Build my map: junctions crossed by tram tracks or hidden roads no longer get turns that the game
  does not have. Rebuild your map to get this.
- TruckersMP: ProMods is detected on its ProMods server. The game's log has no mod list there, so
  the dashboard loaded the map without ProMods and kept recalculating the route.
- Follow the in-game GPS: if you haven't answered whether Truck Dash may read your latest save,
  Setup now asks at the top. The question used to wait until Setup was closed, so if you left it
  open while you played (building your map, for example), it only showed up after you quit the
  game, and the dashboard didn't follow a pin you set on the in-game map.
- The dashboard now knows whether this setting is on. When the in-game GPS has a route the
  dashboard can't follow (no job, and the setting is off or unanswered), it tells you where to
  turn it on.
- LAN mode works even when this PC can't reach trucksim-dash.com (an antivirus that checks
  HTTPS, a VPN or a DNS filter can block it). Truck Dash now carries its own copy of the dashboard
  page and the map's places, and uses it when it can't download a newer one. Before, without an
  earlier copy, LAN mode didn't start at all. The voices aren't in that copy.
- If the site can't be reached, LAN mode no longer waits for each file to time out before it
  starts.
- Discord: closing the game now clears your trip from your Discord profile with the message meant
  for that. Before, the profile could keep saying you were playing Truck Dash while it ran in the
  background. Showing your trip is still off unless you tick it in Setup.
- In-game overlay: "Fuel and rest stops" in Setup is now called "Bar: when to refuel and rest". It
  marks the stretch of your route where you should stop, not where the stations are; for the
  distance to those, tick "Nearest fuel and rest".
- Setup: if your game keeps its folder somewhere other than Documents (the `-homedir` launch
  option), you can now point Truck Dash to it with "Choose log folder", next to "Re-read mods".
  Your mods, latest save and controls are then read from there.

## 1.5.53 (2026-12-17)

- Build my map: the map you build also marks the traffic lights and level crossings of each
  junction, so the dashboard shows the next one under the turn ("Traffic light in 200 m"), as it
  does with the maps it downloads.
- In-game overlay: under the turn and its lane arrows, the next traffic light and level crossing
  with how far they are, as on the dashboard. The dashboard sends them; the setting that turns
  them off there turns them off here too.
- In-game overlay: it can go on another monitor. In Setup, press Move and drag it off the game;
  it stays where you leave it instead of snapping back. It still shows only while the game is in
  front, and if that monitor is unplugged it goes back to the game.
- In-game overlay: the shortcut that shows and hides it can be any key. In Setup, click the
  shortcut and press what you want: an F key on its own, or a letter or number with Ctrl, Alt or
  Shift. The game sees the key too: F8 and F9 do nothing in ETS2 and ATS by default, F11 does.

## 1.5.52 (2026-12-15)

- Build my map: a mod with a photo album file (viewpoints) that the map builder couldn't read
  stopped the whole build, right after "parsed ... mileage targets". Poland Rebuilding 3.0.1 does
  this, most likely because of a line with no value, which the game accepts. Now its viewpoints
  are read from the text and the build goes on. The same goes for the mileage signs,
  achievements and special transport routes of a mod: if one can't be read, the build log
  names the file and the mod, and the map is built without it.
- Build my map: a new option in Setup, "Keep using my built map when my mods change, until I
  build it again". Changing any mod (even one that doesn't touch the map, like a traffic pack
  update) made Truck Dash stop using the map you built until you built it again. With the
  option on, it keeps the last map you built, Setup says it was built with other mods, and
  "Build it again" makes a new one when you want. If the dashboard sees your truck off that map,
  Truck Dash offers to build it again, as before.

## 1.5.51 (2026-12-08)

- Build my map: roundabout prefabs are marked in the map you build (by the name of the prefab),
  so the dashboard announces "take the 2nd exit" also at small roundabouts it didn't recognize
  before, like three-arm ones or those with a hidden road on one arm. Build the map again to get it.
- Build my map: the map you build keeps the length the game gives each ferry and train crossing,
  so on bus line jobs the dashboard can follow the in-game GPS when it takes a different ferry.
  Build the map again to get it.
- Virtual companies: when your company has an event in the next 24 hours, the dashboard shows it
  on a card with a countdown, a button that sets the route to the meeting point and one that opens
  the event convoy. Windows reminds you 30 minutes before it starts. Events you answered "Can't go"
  to are left out.

## 1.5.50 (2026-11-27)

- Build my map: the build log now lists the roads whose lanes the builder doesn't recognize
  (lane types a map mod defines itself), with the lanes of each road look. Those roads were
  missing from the map: in a player's build with 77 ATS mods, most of the roads in Alberta,
  Saskatchewan, northern BC, Yukon, New Brunswick, Nova Scotia and the North Shore of Quebec.
  The web map already draws them now, as local roads, with the map you built before; the list
  in the log tells us which of them are highways, so they can be drawn as such.
- Virtual companies (beta): if your account is in one, Setup and the tray menu have a "Jobs for"
  selector (the company or personal), and the dashboard shows it as a chip on the trip card that you
  can tap. It also tells you when you take a job while in Personal.
- Virtual companies: while you drive for your company, you show up on its live map, also in LAN
  mode. In Personal you don't show up on any map.

## 1.5.49 (2026-11-25)

- Coach jobs with more than 16 legs: all the stops are there, up to 65. The plugin kept 16 legs
  (the base game allows 9), so on a job of 30 stops, like the ones on HaulMP, the dashboard said
  16 and from stop 18 on it kept sending you back to stop 17. The plugin in your game is replaced
  on its own the next time Truck Dash runs with the game closed; until then, the total is right
  and past stop 17 it just doesn't know the next stop. Trips of a linked account keep every
  stop too.

## 1.5.48 (2026-11-25)

- Update now: with Truck Dash left open since before a new release, the update failed every
  time with "Downloaded file does not match the published SHA-256" until Truck Dash was
  restarted: it downloaded the newest version but checked it against the checksum of the one
  it had seen at startup. It now asks for the latest version again when you click the button,
  and the version Setup offers stays current while Truck Dash is open. The relay now sends the
  download of that exact version, so earlier versions of the client no longer fail like this
  either.
- When an update failed, Setup didn't say so: it stayed on "Downloading update..." with the
  button greyed out, and looked frozen. It now shows the error, and you can try again.
- "Check for updates" now says when there is a new version, even with the update bar already
  showing. Before, the button seemed to do nothing.
- Build my map: with version 1.5.47, a protected map mod (Beyond by Terramaps in a player's log)
  could stop the whole build at "parsing usa sector files", where before it was only missing
  from the map. The mod now opened, but most of its files still couldn't be read, and the
  builder stopped at the first sector it couldn't find. Now:
  - A sector that can't be read is skipped, with the name of its mod in the build log.
  - Files compressed with the two methods the builder didn't support are read: 872 of that
    mod's files said "unsupported compression type 2".
  - Entries the builder rejected are read a second time, the way other tools read them.
  - The build log now says how many entries were read that way, and why each skipped one was
    left out. We still don't have the files to test with, so please send us the build log.

## 1.5.47 (2026-11-24)

- Build my map: mods packed in parts are now read: a "base" folder, plus "dlc_" folders for the
  DLCs you own, the way the game loads them. The builder only looked at the top of the mod, so
  ATS Expansion (and any mod packed like that) was missing from the map without a word about it.
- Build my map: more map mods are no longer skipped whole with "incorrect header check" in the
  build log. Two causes are fixed: mods packed without compression, and the junk entries that
  packers add against extraction tools, which the game never reads (a folder listing stored
  without its folder mark is also read now). In a player's log with 77 mods this hit all four
  files of Beyond by Terramaps and two fix mods of the map combos; we don't have those files to
  try, so if yours is still skipped, please send us the build log.
- Build my map: definition files with /* */ comments are read (two Alaska ferries and the British
  Columbia signs of ProMods Canada were skipped because of one), and so are states and provinces
  of mods whose name or time zone is written directly (Florida, Alberta, Quebec and others).
- Setup: a map you already built has a "Build it again" button. Until now it stayed the same as
  long as your mods did, so there was no way to get the missing parts with a newer version. The
  dashboard loads the new map on its own.
- Follow the in-game GPS: saves of Steam Cloud profiles are now found. The game keeps them in Steam's
  own folder, not in Documents, and Truck Dash only looked in Documents: with this turned on it
  never found a save and did nothing, without saying so. It still only reads the newest save, and
  the log now says when there is none to read.
- Build my map: at some motorway interchanges, turning left onto the motorway and coming back
  from it by the loop were stored as one two-way road, drawn as the loop. On the D1 at Ostrava
  (ETS2) the route to Brno was drawn along the loop, to the right and the wrong way, and the
  fork with the ramp to the north wasn't announced, so the truck took the ramp to the north.
  Each direction now keeps its own path. Maps built with an earlier version keep routing as
  before until they are rebuilt.
- The truck buttons (hazards, lights, wipers, engine, parking brake and the rest of the button
  box) now reach the game through SCS's official input SDK, in the Truck Dash plugin, instead of
  key presses. They work without a key assigned in the game and whatever your keyboard layout
  is, and with the game in front Truck Dash no longer touches the window focus. With the game in
  the background it brings the game to the front first, as before. If the plugin isn't updated
  yet (it updates itself with the game closed) or the game isn't taking SDK input, the buttons
  keep using the keys. Custom buttons are still key presses, and the plugin can press only these
  13 buttons.
- When a button does go by key: an action with no key in the game is no longer sent with Truck
  Dash's default key, which can belong to something else (Beacon opened the infotainment for a
  player who has the beacon only on the wheel), and the key is now the one of the game that is
  open, not the one of whichever game's controls changed last.
- LAN mode: the new voice packs, which also say when to take a ferry or a train, are downloaded
  ahead with the rest of the page, so the voice works on your Wi-Fi without internet too.

## 1.5.46 (2026-11-23)

- LAN mode: when this PC can't download the latest dashboard page from trucksim-dash.com, Setup
  now says so in the "Same Wi-Fi" section, with the reason and the date of the copy that phones
  and tablets on your Wi-Fi keep getting. Before, that copy silently stayed old: since November
  16 a player's PC got "SSL: WRONG_VERSION_NUMBER" on every download (something on the PC or the
  network was blocking the site), and their tablet kept the dashboard from that day.
- The dashboard page on the LAN address says it too, with a button that opens trucksim-dash.com
  with your pairing code, instead of "restart the Truck Dash client", which didn't help.

## 1.5.45 (2026-11-17)

- ProMods is detected only from its own packages (files starting with "promods" or "cnx-pm",
  names starting with "ProMods"). A mod that only mentions it, such as "Real life currency
  exchange ratio - ProMods version", made the dashboard load the ProMods map for players who
  don't have it: the route went off the road every few hundred meters around Valencia, and a
  bus in Iceland showed up on the other side of the island. The relay and the web already
  correct this for older clients when the list of mod names reaches them.

## 1.5.44 (2026-11-16)

- Coaches (ETS2), Build my map: a bus stop built on a street (most of them outside the big
  stations) now records the point of its street next to the sign, and the route ends there,
  driving past the stop on that street. Before, a stop beside a fast road could end at a
  turnaround or a side street up to 160 m away, sometimes after a long loop. Maps built with an
  earlier version keep routing as before until they are rebuilt.
- Build my map: the RTC map mods no longer stop the build after the whole map was read ("error
  validating material/ui/map/road/road_rtc_kazflag.mat" in the build log): their road shield icon
  lists its image in a way the builder didn't expect. Any other icon file the builder can't read
  is now skipped with a warning, keeping the icon without its image, instead of stopping the build.

## 1.5.43 (2026-11-15)

- Follow the in-game GPS: Truck Dash can now take you where your in-game GPS is going: a pin you
  placed on the game map, an Atlas stop in Road Trip, or the trailer of the job you just picked in
  the Freight Market. With a job, waypoints you add in the game's GPS (a fuel stop on the way)
  become stops on your route. The game's telemetry only says how far the route is, so Truck Dash
  reads your latest save to see where it goes. It only reads it and never changes or writes your
  saves; it updates whenever the game saves (an autosave, or F5 if you want it right away). The
  first time, Truck Dash asks whether you want it, and you can turn it on or off any time in Setup.

## 1.5.42 (2026-11-14)

- Build my map: companies from map mods whose icons point to their image from the game's root
  folder (Mapa BR Brasil 6.2 does this for all 75 of its companies) are no longer left out of the
  map. A job to one of them went to the city centre with "we don't have this business on our map".
  A company whose icon image can't be found at all now stays on the map too, without its logo. ETS2
  maps built with an earlier version are offered for rebuilding once; ATS maps are not affected.

## 1.5.41 (2026-11-14)

- Coaches (ETS2), Build my map: maps built on your PC now include the bus stations, so a bus stop
  in a city routes to the station instead of the city centre (the maps on our site already have
  them). An ETS2 map built with an earlier version is offered for rebuilding once; ATS maps are
  not affected.
- Build my map: older map mods built with version 22 prefabs (Mapa BR Brasil, for one) no longer
  lose those pieces. The map builder skipped them, so bridges, junctions, gas stations and freight
  yards of those mods were missing from the map (about 1,600 of them in Mapa BR Brasil 6.2). The
  same one-time rebuild of ETS2 maps covers it.
- Coaches (ETS2), your account: a bus job now reaches your account with all its stops, each with
  its scheduled and actual times and the passengers who got on and off. Your stats show bus jobs
  apart from truck jobs, with their passengers and lines, and the trip shows every stage. Bus jobs
  saved with 1.5.40 still count as truck jobs.

## 1.5.40 (2026-11-13)

- In-game overlay: two new things it can show, both off until you tick them in Setup. **Heading**
  (N, NE, E...) comes from the game itself, so it works without the dashboard open, and is true
  north like the map, not the game's grid. **Road number** (I-80, US-6) is the road you are on, as
  the dashboard reads it from the signs around you: like the next turn, it needs the dashboard open,
  and only ATS has it because ETS2 signs don't carry route numbers.
- Coaches (ETS2): bus jobs now reach your account and the dashboard. The game sends a bus job as a
  list of stops instead of a destination city, and the telemetry plugin now keeps that list (each
  stop's name, timetable and passengers). Your account saves the trip from the first stop to the
  last. The dashboard routes to the next stop and shows its scheduled arrival in game time and the
  passengers on board: a viewpoint stop of a tourist job is routed to exactly, and a stop in a city
  goes to the city centre for now, because bus stations aren't in our map data yet. The client puts
  the new plugin in the game folder when it sees the game closed, so restart the game once after
  updating.

## 1.5.39 (2026-11-12)

- Coaches (ETS2): finishing a bus job now counts as a delivery. The game ends bus jobs with an event
  of its own, which the telemetry plugin didn't know: the dashboard showed no delivery summary and the
  trip stayed open in your account. The client updates the plugin in the game folder by itself the
  next time it starts with the game closed. The plugin also writes the details of each bus job (stops,
  times, passengers) to the game's `game.log.txt`, to help us add more coach support: if you drive
  coaches, sending us that file after a job helps.
- Windows: TruckDash.exe is now built with a PyInstaller bootloader compiled on GitHub's runner,
  instead of the stock one that every PyInstaller program shares, and with exact dependency versions
  checked by hash. It should get fewer antivirus false positives: Microsoft Defender flagged 1.5.37
  as `Trojan:Script/Sabsik.EN.A!ml` while it was being downloaded. The program itself doesn't change.
- Build my map: going straight through a roundabout that the game builds as one piece, the route is
  now drawn around the right side of it in both directions; before, one of the two directions was
  drawn the wrong way round. A few of these roundabouts are now also announced as roundabouts. This
  applies to maps built from this version on: a map you already built keeps working as it did.
- Build my map: Setup now always shows "Your map mods" for each game it found. Without mods it says it
  found none in your last session and which file it reads them from (`game.log.txt`, which the game
  writes when you load your profile), instead of showing nothing. A new **Re-read mods** button reads
  that file again right away, instead of waiting up to 10 seconds.
- Build my map: with an older game version (seen with ETS2 1.53), Setup found none of your mods and
  never offered to build the map, even with map mods active: those versions write the mods to the
  game's log in another way. They are now read too.
- Accounts: a job left open while the truck stood still for more than about an hour and a half
  stopped saving. Every 30 seconds parked added an empty piece to the trip's route, the account
  server refused the route once it had more than 200 pieces, and from then on the rest of the trip
  and its delivery were lost. Standing still now adds nothing. The server has also been fixed to keep
  a trip whose route is too long, so older versions don't lose trips this way anymore.

## 1.5.38 (2026-11-07)

- The dashboard no longer stays on "In the menu" while you drive with some trucks or trailers. If
  the game reported a number that isn't one (a mod truck can report an endless fuel range), the
  client sent it in a form the website could not read, and every update was lost: no speed and no
  map, on every device. And a truck or trailer name of 64 letters or more, or one cut in the middle
  of an accented letter, stopped the client from reading the game at all. Both now go through.
- Build my map: when the dashboard can't find your job's destination on the map, Setup and the tray
  now offer to build it and name the place, even if your truck is still inside the map.
- Build my map: if you open the game while the map is being built, the build now stops and tells
  you, instead of competing with the game for up to 7 GB of memory. Quitting Truck Dash stops it
  too, and a cancelled build no longer leaves gigabytes of temporary files on the disk.
- Build my map: maps from very large mod lists can now be built. The map builder wrote and read each of
  its working files as one piece, and one over 512 MB stopped the build with `parser.mjs failed` after
  all the reading, however much memory the PC had. The map it builds doesn't change, so the maps you
  already have stay as they are. If a build still reaches a fixed size limit, Setup now says the map is
  too big for the builder.
- The log now records each change in the job the game reports (job or none, the trailer, and whether
  the in-game GPS has a route), to help with reports about routes that don't appear.
- Build my map: the map builder can use more memory on PCs with more than 12 GB of RAM, up to 24 GB
  and always leaving 4 GB for the system. Before it was 8 GB on every PC, and a profile with many map
  mods could run out of it. If it still runs out, Setup now says so and what to try, instead of
  "parser.mjs failed". `build.log` records the PC's memory and the limit used, and a build that fails
  no longer leaves gigabytes of temporary files on the disk.

## 1.5.37 (2026-11-06)

- In-game overlay: a new line shows how far the nearest fuel station and rest area are by road, with
  or without a route, so you can see it with nothing to press (handy when you stream the game with
  Moonlight or only have one screen). It comes from the dashboard, so keep it open on your phone, a
  tablet or this PC. Turn it on or off in Setup, Show, "Nearest fuel and rest".

- Build my map: map mods saved in the map format of an older game version build complete. The
  builder only knew the format of game 1.59 and later, and it dropped every older map file it could
  not read, with its roads, ferries and cities, without stopping the build. With ETS2 1.58 and
  ProMods 2.81 whole regions went missing, and a route to Istanbul showed over 10,000 km. A map you
  already built has to be built again: Setup offers it after this update.

## 1.5.36 (2026-11-04)

- Report a problem: when "Build my map" failed, the report also brings the end of `build.log`
  (under "Map builder log"), with the error that stopped the build. Until now it only said
  "parser.mjs failed", and we had to ask you for the file. As before, you see and can edit
  everything before you post it.

- Build my map: the 56 new Road Trip atlas places of ATS 1.62 show their names. Until now they
  showed codes like "poi_ar1_01".

- Map mods: ATS Expansion (Sineptorro) is detected from your active mods, and the app loads its map
  (alone, or with Coast to Coast). Until now the app showed the plain ATS map with it.

- LAN mode: the client keeps a copy of the new map library the website uses (MapLibre 5), so the
  map on your phone still loads when the PC has no internet.

- LAN mode: the dashboard on your phone or tablet gets the three new truck styles (European,
  Digital and American). With an older client, the style menu there shows only Modern and Classic.

- Build my map: it no longer stops with "parser.mjs failed" when the file name of one of your mods
  has a comma in it (like "FREE-TM DAF 2021 XF, XG & XG+ Multicolor Skin"). The name was cut at
  the comma and the builder looked for a file that doesn't exist.

- Build my map: when the build stops, the error is easier to find in `build.log`. Each file of
  your mods that the builder skips now takes one line with the reason, instead of some 27 lines
  with the whole file and a stack trace. With a lot of mods the log grew past the 25,000 lines
  that sites like mclo.gs keep, and the error that stopped the build was cut off.

- Build my map: it no longer stops at "parsing locale files" when one of your mods has a
  translation file the builder can't read (one with German quotes, „...“, instead of `"`). That
  file is skipped and named in `build.log`, and the map is built without its translations.

- Build my map: files the builder can't parse at all, and empty ferry files, also take one line
  each in `build.log`. A profile with many map mods wrote over 6,000 of them, about 37 lines
  each, and the log still passed 200,000 lines.

- Build my map: it reads map mods packed with scrambled headers, which it used to skip as a format
  it didn't know: Project Russia, NNMap, M12 Vostok, Altai Map and any other packed the same way.
  Their roads, cities and companies are now on the map you build, on your PC and your local network.

- Linux (Proton): the client's README explains why the tray icon can be missing (the game running
  on Wine's Wayland driver or inside gamescope) and how to reach Setup without it: launch Truck
  Dash again and it opens the window of the copy already running.

## 1.5.35 (2026-10-25)

- TruckersMP: the players around you show up on your dashboard's map, with their name and where
  they're heading, while you play on TruckersMP. They come from TruckersMP's own client (their
  Client SDK), only you see them, and you can hide them in Settings. The client installs the new
  plugin on its own the next time the game is closed.

- Fixed: on some PCs the game never loaded the telemetry plugin. It didn't show the "Advanced
  SDK features" dialog, and Setup kept saying the plugin is in place but the game hasn't loaded
  it, however many times you restarted the game. The plugin needed the Microsoft Visual C++
  Redistributable, which Windows doesn't include; it now carries what it needs. The client
  replaces the plugin on its own the next time the game is closed.

- Fixed: the game crashed every time you quit it, because of the Truck Dash telemetry plugin
  (`truckdash-telemetry.dll`). The client replaces the plugin on its own the next time the game
  is closed. The `scs-telemetry.dll` that other apps install has the same bug; Truck Dash never
  touches that file.

- LAN mode: the dashboard on the same Wi-Fi now shares waypoints, the voice device (which device
  speaks the directions) and the route settings (fastest or shortest, map DLC) with your other
  devices, like the dashboards opened with the pairing code already do.

- Setup: "Build my map" is now there whenever you play with mods, not only after the dashboard
  sees your truck off the map. Before, it only showed up after that, and not again after
  restarting the client, so there was no way to build the map for a newer version of a map mod
  than ours.
- Build my map: player garages no longer show up as fuel stations on the map. Every garage, owned
  or not, had a fuel stop that the nearest-fuel button could pick, but only your own garages
  upgraded to large have a pump, and Truck Dash can't tell which garages are yours. Maps built
  before keep them until you build them again.
- Build my map: road pieces that meet end to end are joined into one road, so the dashboard, which
  now draws roads at their in-game width, shows clean corners and road ends instead of overlapping
  square tips (where the two lanes of a roundabout entrance meet, for example). Maps built before
  look the same as always until you build them again.
- Maps built on your PC ("Build my map"): junctions are built without the shortcuts that let a
  route turn around inside them, like the ones that sent you back across the highway after a
  missed exit where a divided road becomes a single two-way road. The dashboard already avoids
  those on maps built with older versions; with this one it knows exactly where they are.
- Maps built on your PC: a path through a junction is no longer shorter than the road drawn on
  the map (sharp turns measured along the lane came out short), and junctions the game data
  doesn't describe no longer let a route go the wrong way down a one-way road.
- Build my map: it no longer stops with "unexpected end of file" on some mods packed in the
  older .scs format (common in big map combos). Those mods are now read the way the game reads
  them, and a mod that still can't be read is skipped, with its name in the log, instead of
  stopping the whole build.

## 1.5.34 (2026-10-21)

- LAN mode: "Share my position" (the public live map) can now be turned off, or on, from the
  dashboard on the same Wi-Fi. Before, the box was greyed out there and only the dashboard opened
  with the pairing code could change it. The box now shows whether your session is really sharing,
  and the dashboard on the same Wi-Fi never turns sharing on unless you tick it.
- LAN mode: the client's local page server (the web copy and the maps built on the PC) only shares
  its files with trucksim-dash.com and the client's own pages. Web pages from anywhere else can no
  longer read them, and can no longer open the Setup window.
- Discord status: after a job ends (or is cancelled by calling a tow truck), your profile no longer
  keeps showing the old job's route and cargo.
- Quit (in the tray icon's menu) hides the in-game overlay right away and always closes the client.
  Before, the tray icon went away but the client could keep running for a while, with the overlay
  still in the game.
- A new version downloaded to a different folder now takes over "Start with Windows". Before,
  Windows kept starting the old copy, with its own overlay and settings, and opening the new one
  just showed the old one's window. If the old copy is running, the new one now says where it is so
  you can quit it.
- With no dashboard open, the in-game overlay now says which key hides it (Ctrl+Shift+O by
  default).
- In-game overlay: with fatigue turned off in the game, the route bar no longer marks a rest stop
  at the very start of the route ("stop now"). It now shows no rest stop, like the dashboard.

## 1.5.33 (2026-10-19)

- The README in the download thanks the people who have sent code to Truck Dash.
- Build my map reads map mods that ship their list of cities (or companies, cargo...) in the
  obfuscated format some mods use, like Mapa BR Brasil. Before, the build stopped with
  "parser.mjs failed". A list it still can't read (an encrypted one) is now skipped with a note in
  the log, and the map is built without what that list adds.
- LAN mode: the client's local data connection only answers the dashboard pages the client serves
  itself (the dashboard and the `/dash/` panel, opened by the PC's address, `localhost` or its name).
  Web pages from anywhere else, even in a browser on the same PC, can no longer connect to it.
- LAN mode: dashboard files left read-only in the client's web cache (an unofficial mod does this
  so they are never replaced) no longer keep LAN mode on an old copy mixed with new files. The
  client updates them like the rest.
- The download (zip on Windows, tarball on Linux) now includes the license (`LICENSE.txt`) and
  `THIRD-PARTY-NOTICES.txt`, with the license of every library inside the program. The README
  says where the source code is.
- When the game is running but its telemetry plugin doesn't load and Windows Smart App Control is
  on, Setup and the dashboard now say that Smart App Control is the likely cause (the plugin isn't
  digitally signed yet) instead of asking you to restart the game.
- LAN mode (phone or tablet on the same Wi-Fi) starts off on a new install: turn it on in Setup or
  from the tray menu's "Same Wi-Fi address". Until then the client only answers this PC, so
  Windows no longer asks about the firewall, or for an administrator password, to people who never
  use it. Installs that already used the client keep it on. Either way, Setup can now turn it off
  again.
- Build my map reads the cities, ferries and companies of the EAA map. Before, the map built with
  EAA came out without cities, because EAA writes city and ferry names as plain text and names its
  company and cargo entries in a different way. Thanks to pauloo27, who found it and wrote the fix.

## 1.5.32 (2026-10-17)

- License: from this version Truck Dash is under the GNU AGPL v3 instead of MIT. Nothing changes for
  using it; forks that publish a modified version, or run it as a service, have to publish their
  source too. The telemetry plugin stays MIT. Earlier versions stay under MIT.
- In-game overlay: the lane arrows from the dashboard show up under the next turn at junctions with
  several lanes, with the ones for your turn in blue.
- In-game overlay: a new route bar (Setup, Show, Fuel and rest stops) from where you are to your
  destination. An orange stripe marks the stretch where you should fill up before the tank runs dry,
  and a purple one where you should stop to sleep. No stripe means you get there without stopping.
- In-game overlay: the arrival on the game clock follows the clock format chosen in the dashboard's
  Settings (24-hour or 12-hour), the same as the real arrival next to it.
- Build my map: tight curves inside junctions, like the loops of a cloverleaf, get more points, so
  the route on your own map follows them instead of cutting a corner.
- LAN mode downloads the new voice packs, which can also say the sixth, seventh and eighth exit at
  roundabouts.
- Build my map saves the travel time of each road piece to a tenth of a second, so the route on
  your own map no longer cuts through a side arm of a junction (which also gave a wrong "turn left"
  where the road goes straight).
- Build my map also saves where each city's area is. Inside cities the game counts distance at a
  smaller scale, and with this the dashboard's distances and turn instructions on your own map
  match the game's GPS in town too.
- Build my map marks where a lane you are driving in ends as an exit (on a freeway, the right lane
  that becomes exit only), so on your own map the dashboard says "keep left" there with the lane
  arrows, like the game's GPS.
- Build my map (ATS): road names keep the plate under the shield, so a business route reads
  "US-20 Bus" instead of "US-20" (also Alt, Bypass, Truck and historic routes), and shields
  drawn in other styles (guide signs, state versions) are no longer skipped.
- Build my map also saves the logo of every company on your map, including the ones your mods add,
  so the dashboard's map and company search show them on your own map too. Maps built with an
  older version still show the logos of the base game and the supported mods.
- Build my map reads mods packed in the older .scs format (HashFS v1), like the EAA map or RusMap.
  Before, they were skipped as "invalid" and the map came out without them. Encrypted files inside
  a mod are still skipped.
- Build my map: a standalone map that replaces Europe (like Grand Utopia) is built on its own, and a
  map mod that ships a standalone map next to the connected one (RusMap) no longer stops the build.

## 1.5.31 (2026-10-13)

- In-game overlay: an opacity slider, and any size from 50 to 200 % instead of three fixed
  ones. In Move mode you can also resize it by dragging its bottom-right corner or with
  the mouse wheel.
- In-game overlay: two new things to show, your cruise control speed (only while it is
  on, in green like the OBS overlay) and the gear you are in.
- Build my map also saves which lane of each junction leads to each exit, so the
  dashboard's lane arrows work on your own map too.
- Build my map (ATS): fuel pumps that only cars can use (the car canopies the Road Trip
  update made usable) are kept apart from the truck ones. Driving a truck, your own map
  and "nearest fuel" leave them out, so they no longer send you to a station a truck
  can't get into.
- Setup shows a QR code next to your pairing code: scan it with your phone's camera and the
  dashboard opens already connected, without typing the code. It works over the internet, so
  the phone doesn't need to be on the same Wi-Fi.
- Build my map: wide streets (three or more lanes each way) keep the straight-ahead
  link through intersections. Without it, the route on your own map could loop into a
  side street and back instead of going straight.
- Build my map: cities that only have companies (some Coast to Coast, Russian and
  ProMods ones) now get a name, so you can search for them on your own map too.
- Build my map: cities that share a name (three Jacksons with Coast to Coast) show their
  state in the city search on your own map ("Jackson, WY").
- Same Wi-Fi (LAN) mode without internet now shows city and country names on the map. The
  letters used to come from an outside server, so offline the map had no names.
- Same Wi-Fi (LAN) mode: the classic dashboard style and the new voice lines (new job,
  low fuel, rest soon) work without internet too.

## 1.5.30 (2026-10-10)

- In-game overlay: with the dashboard open on two devices at once (this PC and your
  phone, say), the overlay sticks to one of them instead of jumping between their
  distances and units. If that one stops sending, it switches to the other.
- In-game overlay: when the game has a route but no dashboard is open, the overlay says
  where the next turn comes from (the dashboard, on your phone, a tablet or this PC)
  instead of leaving that space blank. Speed, limit, distance left and the game clock
  arrival keep working without it.
- Truck Dash no longer opens a new dashboard tab every time it starts if one is already
  connected (the tab from last time, or your phone).
- If the game crashes or freezes, Truck Dash notices within a few seconds: it stops
  counting driving time for your account and goes back to waiting for the game.
- While the game is loading, Setup and the dashboard say "waiting for the game" instead
  of "the plugin is missing, restart the game".
- A browser tab, a folder or another program with "American Truck Simulator" or "Euro
  Truck Simulator 2" in its title is no longer mistaken for the game.
- LAN mode: if Windows has your network set to Public (the usual reason a phone on the
  same Wi-Fi can't connect), Setup says so and opens the network settings to change it to
  Private.
- Build my map no longer stops when one of your mods can't be read (an encrypted or
  unusual .scs, usually not a map at all): it skips that mod and builds the map with the
  rest.
- The "your truck went off the map" offer in Setup goes away when your map mods change,
  instead of staying for the whole session.
- In a Convoy session the dashboard and the overlay show the convoy's game clock
  instead of your single player one, so game time arrivals match what everyone sees.
- LAN mode keeps a local copy of the new voice guidance, which now also tells you which
  exit to take at roundabouts.
- Linux (Proton): Setup says why the in-game overlay is not there (it is Windows only for
  now) instead of leaving its section out without a word.
- The log file no longer grows without limit and no longer lists the titles of your other
  windows; it keeps the last few megabytes. Settings are saved safely, so a power cut
  while saving can't lose your pairing code or linked account.

## 1.5.29 (2026-10-09)

- In-game overlay (Windows): a small panel over the game with your speed and the speed
  limit, the next turn and next city, distance left, and your arrival time both in real
  time and on the game clock. The turn and the real arrival come from the dashboard
  (phone, tablet or this PC); speed, limit and the game clock arrival work without it.
  It lets clicks through, never takes focus from the game and hides when the game is not
  in front. Off by default: turn it on in Setup, from the tray menu or with Ctrl+Shift+O
  from inside the game (you can pick another shortcut). It has its own section in Setup:
  a corner or anywhere you drag it with Move, its size and what it shows. With voice
  guidance on in the dashboard, the dashboard also speaks the turns while the overlay is
  on. Needs the game in a window or in borderless fullscreen.
- You can pick the client's language in Setup, Options (it follows Windows by default).
  Setup and the tray menu switch right away.
- Linux (Proton): Setup finds your games in Steam's Linux libraries (also on other
  drives and with the Flatpak Steam), without the game having to be running first.

## 1.5.28 (2026-10-09)

- Build my map: if your truck drives off the map Truck Dash knows (a map mod we don't
  have on our servers), Setup offers to build that map on your PC from the game and your
  active mods. Close the game first; it takes about 5 minutes. The map shows on that PC
  and on your Wi-Fi (LAN mode). The builder is a separate, optional download.
- The client tells the dashboard which map DLCs you have (it looks at the DLC files in the
  game folder), so routes avoid the states and countries you don't own. You can still pick
  them by hand in the dashboard: Settings, DLCs.
- If your truck is outside the map Truck Dash knows (a map mod we don't support yet),
  the client lets the dashboard report which mods you have active, so we can see which
  maps people want. Only then, once per map, and with nothing that identifies you.
- LAN mode also keeps the voice guidance files, so spoken directions work on the
  local network without internet.
- In ATS, when you drive a car the dashboard shows the parking spots cars can use,
  instead of the truck rest areas you can't park at.
- The client recognizes Western and Eastern Canada Expansion (with or without their
  Coast to Coast connections), so the dashboard loads the matching map by itself.

## 1.5.27 (2026-10-06)

- Accounts are here, optional and free. Link a Truck Dash account from "Setup & status"
  and every job you drive is saved: the route on a map, distance, pay, fuel and time,
  with your logbook, stats, countries and achievements at trucksim-dash.com/account.
  Sign in with Discord, Google or email. Nothing is saved until you link it.
- "My account" in the tray menu, and a one-time notice for existing users.
- The "Setup & status" window scrolls when it doesn't fit the screen, so the buttons at the
  bottom are always reachable on small laptops.
- "Support Truck Dash" in the tray menu, for anyone who wants to buy me a tea on Tecito.
  It is optional and does not unlock anything.
- Accounts: closing the game in the middle of a job no longer loses the driving since the
  last save of the trip (up to two minutes of distance, route and fuel).
- Accounts: cancelling a job records the penalty the game charged, instead of showing the
  pay that was offered and never collected.
- Accounts: special transport jobs, and jobs you continue after reopening the game, get an
  approximate total time instead of none.
- Accounts: sessions and trips record which map mods were active.
- Accounts: when the accounts server answers with an error, the log says which one. Sending
  is retried as before.

## 1.5.26 (2026-10-05)

- European Grand Utopia (the mod that adds the Grand Utopia archipelago to
  the Europe map) is now recognised on its own. Before, the dashboard
  loaded the standalone Grand Utopia map, a different map altogether; now
  it loads Europe with the archipelago, on vanilla or ProMods, with its
  cities, companies and ferries for routing.
- Accounts (still switched off): a job that disappears without a delivery
  or cancellation (loading another save, going back to the menu) stops
  adding to its trip. Before, the trip stayed open and took the driving,
  and even the truck, that came after.
- Accounts (still switched off): a jump in the route (a quick job taking
  you to the company, a ferry or train arrival, fast travel) is no longer
  drawn as a straight line you drove.

## 1.5.25 (2026-10-03)

- Every delivery, cancellation, toll, fine, ferry and train now counts. The
  telemetry plugin flips a switch on each of these events instead of sending
  a pulse, and Truck Dash only noticed the switch going on: the second
  delivery of a game session, and every other toll or fine, went unseen. The
  dashboard's session totals and the "job delivered" notice missed them too.
- Accounts (still switched off): Link account opens the browser with the
  code already filled in. You confirm there, after checking that the code
  matches the one in Truck Dash, instead of typing it.
- Accounts (still switched off): closing and reopening Truck Dash in the
  middle of a trip no longer resets its distance and route.

## 1.5.24 (2026-10-03)

- Proton: "Open dashboard" now always shows the address, copied, in case
  the browser does not open. Wine starts the Linux browser without waiting
  for it, so the client cannot tell whether it worked.
- Linux: the ready-made ATS launcher pointed at the wrong Proton prefix
  (Steam app ID 270800 instead of 270880), so the client could not see the
  game. Fixed in `client/linux/truckdash-ats.desktop` and the README.
- Linux: the README explains how to combine the Truck Dash launch options
  line with your own (mangohud, `PROTON_LOG`, DLL overrides), and that Lutris
  and protontricks put the client on a different wineserver than the game.
- Groundwork for optional accounts, still switched off: fixes from a test
  drive in both games (linking from Setup, trips that never opened, the
  currency, sleep time, a cancelled job that stayed open) and the speed of
  each point of the route, for the speed map of a trip.

## 1.5.23 (2026-09-30)

- Linux (Proton): clicking Open dashboard could close Truck Dash on the spot,
  with no error. The browser is now opened from a separate helper process, so
  Truck Dash keeps running even if that step fails. If no browser opens, a
  small window shows the dashboard address, already copied to the clipboard.
  Thanks to RXTransit for the report, the video and the log (issue #12).

## 1.5.22 (2026-09-30)

- Works alongside Trucky again. Since 1.5.21 Truck Dash replaced the game's
  `scs-telemetry.dll` with its own build; Trucky ships that same file, checks
  it, and refused to start with "[SECURITY] Package file replaced on disk".
- The telemetry plugin is now installed under its own name,
  `truckdash-telemetry.dll`, next to any `scs-telemetry.dll`, and publishes
  its own shared memory block. Truck Dash never writes `scs-telemetry.dll`
  again, and both plugins run at the same time.
- If you saw the Trucky error: after updating Truck Dash, repair or reinstall
  Trucky once so it puts its own file back.

## 1.5.21 (2026-09-29)

- Jobs taken with a car in ATS 1.61 now show up like any other job:
  destination, route, income and delivery. Truck Dash ships its own build of
  the telemetry plugin, based on RenCloud's, open source and built by GitHub
  Actions.
- Fixed: with Truck Dash opened before the game, the dashboard could stay on
  "Waiting for the game" forever (Spanish, French, Portuguese and Polish, and
  English while reconnecting). The tray icon text was longer than Windows
  allows.
- The log file notes each status change and the vehicle you are driving.

## 1.5.20 (2026-09-29)

- Ready for winget. When installed with winget the client no longer updates
  itself: the update notice shows `winget upgrade Nethercap.TruckDash` with a
  button to copy it. The zip from GitHub keeps updating itself as before.

## 1.5.19 (2026-09-29)

- Connects even when a system wide proxy or ping booster gets in the way. The
  connection is tried the way Windows says first and, if that fails with a
  proxy involved, directly. Same for pairing codes and updates. The log says
  which way it connected. Thanks to DotFX on Reddit.

## 1.5.18 (2026-09-28)

- New option in Setup to stop Truck Dash from opening the dashboard in the
  browser on the PC you play on. Under gamescope on Linux that window took
  keyboard focus away from the game. Thanks to RXTransit.
- Groundwork for optional accounts, switched off: nothing is sent anywhere.

## 1.5.17 (2026-09-27)

- New dashboard panel: speed, gear and rpm, fuel and range, rest and
  deadline, damage and session totals, on a second device at
  trucksim-dash.com/dash or over the map on the one you have.
- It tells you whether you arrive before the deadline, whether the fuel
  lasts, and whether you will have to sleep on the way. Cargo damage shows
  while you drive.
- The client sends AdBlue, oil pressure, brake temperature, retarder, engine
  brake, trailer wear and live cargo damage.
- LAN mode serves the panel too, and Setup explains that LAN needs ports 27765
  and 27766. Thanks to The20thDoctorWho.
- Fixed: on LAN without internet the app was missing map variants, convoy and
  the live map.

## 1.5.16 (2026-09-26)

- Linux: Truck Dash could quit on its own mid session. Closing with the game
  now waits until the telemetry memory has been gone for a minute, so menus,
  pauses and fuel stops no longer count. Thanks to The20thDoctorWho.

## 1.5.15 (2026-09-25)

- Setup no longer lists leftover folders of uninstalled games, shows the
  folder when you have two copies of a game, and lets you remove folders you
  added by hand.
- Fixed: "Add game folder..." did nothing.
- Linux (Proton): Truck Dash closes when the game closes, so Steam no longer
  stays on "Running". A Setup checkbox, on by default only under Proton.
  Thanks to Kesh and The20thDoctorWho.

## 1.5.14 (2026-09-25)

- The button box finds the game window by its executable, not its title, so
  TruckersMP, map mods, the game language and Proton no longer break it.
- Proton: the same game no longer appears twice in Setup.
- The README documents running the client under Proton on Linux.

## Earlier releases

- 1.5.13 (2026-09-24): the truck's heading comes from the game instead of
  being guessed.
- 1.5.12 (2026-09-23): the auto update no longer hangs on "installing"
  (issue #5).
- 1.5.11 (2026-09-23): Discord Rich Presence.
- 1.5.10 (2026-09-22): only one instance at a time.
- 1.5.9 (2026-09-22): the dashboard link keeps working, bookmark it once.
- 1.5.8 (2026-09-22): never registers startup from a temporary folder.
- 1.5.7 (2026-09-22): readable LAN QR code, fewer antivirus false positives.
- 1.5.6 (2026-09-21): TruckersMP map variant, custom buttons in the button
  box.
- 1.5.5 (2026-09-21): detects Coast to Coast, ProMods Canada, Reforma and
  Grand Utopia.
- 1.5.4 (2026-09-20): detects RusMap.
- 1.5.3 (2026-09-19): high beams button.
- 1.5.1 (2026-09-18): map mods detected automatically from the game log.
- 1.5.0 (2026-09-18): smoother motion, telemetry at 4 Hz through the relay
  and 10 Hz on LAN.
- 1.4.4 (2026-09-18): says exactly why a running game sends no telemetry.
- 1.4.3 (2026-09-18): clean relaunch after an auto update.
- 1.4.1 (2026-09-18): a delivery was counted again after every reconnect.
- 1.3.1 (2026-09-17): LAN mode and demo mode.
- 1.3.0 (2026-09-17): one click plugin install, Setup window, live status,
  auto update and autostart.
- 1.2.x (2026-09-15): real keybinds read from the game, wipers, button box
  fixes.
- 1.1.0 (2026-09-15): truck button box and key remapping.
- 1.0.x (2026-08-31 to 2026-09-09): first releases, waypoints and job
  deadline.
