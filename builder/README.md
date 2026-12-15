# Truck Dash map builder

The optional tool behind **Build my map** in the Truck Dash client. When your
truck drives off the map Truck Dash knows (a map mod that is not on our
servers, or a combination we don't publish), the client can build that map
on your own PC from the game and your active mods. The map stays on your PC
and your local network.

It is a separate download from the client: the client fetches
`TruckDash-MapBuilder-<version>.zip` from its own release the first time you
use it, checks it against the release's `SHA256SUMS.txt`, and keeps it in
`%LOCALAPPDATA%\TruckDash\map-builder\`.

## License

**GPL-3.0-or-later** (see [LICENSE](LICENSE)). The builder is
[truckermudgeon/maps](https://github.com/truckermudgeon/maps), which is GPL,
with [truckdash.patch](truckdash.patch) applied on top. The rest of Truck
Dash (client, relay, web) is under the AGPL-3.0 license of the repository
(MIT up to commit `a990dcd`): the client only downloads and runs the builder
as a separate program.

## What the patch changes

- Mods can be read as they come (a folder, a HashFS v1 or v2 `.scs` or a
  ZIP `.scs`, also one with its headers scrambled, starting with `AEM!`),
  without extracting them first. A zlib entry cut short before
  its end (some protected mods) is read up to its stated size, as the game
  does, and a mod that still can't be read is skipped with its name in the
  log instead of stopping the build.
- Mods packed with protection against extraction tools are read as the game
  reads them. Their junk entries (marked as zlib over data that isn't, with
  metadata types or compressions that don't exist), which the game never
  opens, are skipped one by one instead of dropping the whole mod with
  "incorrect header check". A folder listing stored as a plain file, without
  the folder mark, is read as a folder when it has the exact shape of a
  listing. A salt in the header is used for the hashes, as in HashFS v1.
  An entry that still doesn't fit is read again the way TruckLib reads it
  (the metadata type says folder or file, extra metadata is ignored, and the
  metadata may sit right after its headers whatever its index says), and is
  kept only if it is plausible: a known compression and its data inside the
  file. The build log counts the entries read that way and, by reason, the
  ones skipped.
- Compression types 2 (deflate without the zlib header) and 4 (zstd) are read.
- A sector that a folder listing names but that can't be read is skipped with
  the name of the mod that lists it, instead of stopping the build.
- HashFS v2 mods packed without compression are read. The header gives the
  metadata table as a count of 4-byte values; taken as bytes, the stored table
  looked compressed and the mod was dropped with that same message.
- Mods packed in parts are read part by part (`partes-de-mod.ts`): `base/`
  always and `dlc_<name>/` only if that DLC is in the game folder. As in the
  game, the top of such a mod isn't read. ATS Expansion comes like this.
- `/* */` comments in .sii files, and countries whose localized name or time
  zone is missing or written as plain text.
- Map sectors in older formats are read with the layout of their version
  (898 to 906, the game versions before 1.59; from 880 on, if they have no
  items). Mods keep the format of the game they were made with. A sector that
  still can't be read is skipped with its name in the log.
- The mods can be given in a file, one per line (`@list.txt` instead of a
  comma-separated list): that is how the client passes them, so a mod with
  a comma in its file name stays whole. A builder from before this doesn't
  work with the current client.
- A standalone map from a mod (its own `.mbd` and sector folder, with no
  sectors added to `europe`/`usa`) is parsed instead of the game's map; with
  two `.mbd` files the game's one wins if the mod adds sectors to it.
- CityHash64 in TypeScript, so it runs on Windows without native modules.
  Without `gdeflate`, icon images are skipped; their names still count, so
  companies and weigh stations are kept.
- Vector tiles (`.pmtiles`) written in TypeScript instead of tippecanoe,
  with the same layers and zoom filter as the maps on our servers.
- The parser's JSON files and the generator's GeoJSON are written and read in
  pieces, so they can pass the 512 MB of a string in node. The files stay the
  same, byte for byte.
- Flags of prefab navigation curves, map projection fixes for standalone
  maps, and schema fixes for some mods.
- The `@include` lists in `def/` (cities, companies, cargo...) are read with
  the same 3nK de-obfuscation as the other `.sii` files, and one that still
  can't be read is skipped with a warning instead of stopping the build.
- The files in `def/` that only add to the map (the photo album of
  viewpoints, mileage signs, achievements, special transport routes) are
  skipped with a warning naming the mod when they can't be read, instead of
  stopping the build: the `viewpoints.sui` of Poland Rebuilding 3.0.1 did
  (most likely a line with no value, which the game accepts because it reads
  line by line). The viewpoints of an album that can't be parsed are read
  from its text (`album-flexible.ts`), so they keep their names.
- A translation file from a mod (`locale/*/local_module.*.sii`) that can't
  be read is skipped with a warning naming the mod, instead of stopping the
  build. One with German quotes („...“) instead of `"` did.
- An icon's image path in its `.mat` is read the way the game reads it: from
  the game's root when it starts with `/`, otherwise from the `.mat`'s folder.
  An icon whose image can't be found still counts, without the image. A
  company with no icon is left out of the map, and Mapa BR Brasil 6.2 lost
  all 75 of its companies that way.
- An icon `.mat` that gives its image as a list (`texture[]:`, the road shield
  `road_rtc_kazflag.mat` of the RTC mods) takes the first one. An icon `.mat`
  that can't be read at all is skipped with a warning naming it, and its icon
  still counts without the image, instead of stopping the build after all the
  sectors were parsed.
- Roads whose lanes have names the generator doesn't know (lane types a mod
  defines itself) come out with road type `unknown`. The log counts them by
  road look, with their lanes. The web draws them as local roads.

## Building it

```bash
builder/build.sh [output folder]
```

It clones truckermudgeon/maps at the pinned commit, applies the patch,
installs the dependencies without native builds and bundles three programs
with esbuild (`parser.mjs`, `generator.mjs`, `tiles.mjs`) plus the
generator's `resources/`. The release workflow (`.github/workflows/build-client.yml`,
job `map-builder`) runs this and adds the official `node.exe`, checked
against nodejs.org's `SHASUMS256.txt`.

For development, point the client at a local build with the
`TRUCKDASH_MAP_BUILDER` environment variable.
