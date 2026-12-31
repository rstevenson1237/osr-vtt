# OSR VTT

Draw a dungeon in the browser, then play it, alone or with others. It is one app with two ways to play:

- **On this device.** No account and no server: everything is kept in your browser. This is [solo_vtt](https://github.com/rstevenson1237/solo_vtt), brought in at 6fa208d.
- **In a room with others.** The same screen, kept on the network. The referee signs in with Google to open a room; everybody else joins by its link with only a name.

This is a working prototype of the interface. Expect it to change, and keep backups of anything you care about (campaign menu, "Download a backup").

## What it does

- Rooms, corridors, caves, walls, nine kinds of door, dungeon symbols, text and freehand, on squares
- Terrain, roads, rivers and sites, on hexes
- Room keys with notes, which can lead from one map to another
- Unexplored ground that opens up as the party walks, with walls and shut doors blocking the view and the way
- Party, foes and initiative by side or one by one, with sheet fields you choose
- Two sets of rules: D&D, or the Action Dice rules of setting_builder, with characters brought in from its Party page
- Maps from Dungeondraft, Dungeon Alchemist and others (`.dd2vtt`, `.df2vtt`, `.uvtt`), with their walls and doors
- A setting's regions, opened from its setting_builder site with every location keyed and its write-up in the notes; keys lead on to the regions next door
- The region's own time, under Action Dice: its Difficulty die, the Danger die, and its Events, Weather and Encounter tables, in days, watches or turns
- The setting's Bestiary and Named Creatures, picked from a list or stood on the map from the key that speaks of them
- Pictures on tokens
- 3D dice for everything the app rolls, thrown together when several people roll at once; random tables, a clock, torches and repeating checks, and a journal that collects all of it
- PNG pictures of a map, PDFs to print at a true scale such as one inch to a square, and backup files

## Run it

Needs Node 22.

```bash
npm ci
```
```bash
npm run dev
```

`npm test` runs the unit tests, `npm run build` then `npm run e2e` runs the browser tests, and `npm run check` checks types. Every pull request does all of that.

Merging to `main` runs the tests again, then puts the app at <https://rstevenson1237.github.io/osr-vtt/> and the rules in `firebase/` on the live Firebase project.

Rooms are tested with several browsers against the Firebase emulators, which need Java 25:

```bash
npm run build:emulators && npm run e2e:room
```

## One campaign with the book

A campaign opened from a [setting_builder](https://github.com/rstevenson1237/setting_builder) site shares its clock and its party with the book in the same browser, with no account. What either changes, the other shows. A campaign from before that is asked once which of the two is right. Once the book's campaign is in the cloud, the room is what they share, and the copy here stays as it was. "Keep a copy in this browser", in the room's campaign menu, brings the maps back.

## Rooms

- **What is kept apart.** Tokens, map items, hexes and explored cells are stored separately, so two people can change different things at once. When two people change the same thing, the last one holds.
- **Rolls** are shown to everybody, with the name of whoever rolled: the dice fall on every screen, and the Journal keeps the result. "Secret", beside the referee's Roll button, keeps the referee's own rolls, table results and region rolls to the referee until it is pressed again. Initiative always shows.
- **Undo** takes back what you drew yourself, and people you removed. It never moves a token or changes a turn, a sheet or the time. What somebody else has changed since is left as it is.
- **Reset the table**, on the referee's Party page, stands in for undo in play: it ends any fight and puts the party back at the way in.
- **Characters** are shared with [setting_builder](https://github.com/rstevenson1237/setting_builder), whose Party page can keep its campaign in a room. Each player has their whole sheet there; a token here shows and changes its main numbers. They are the same character, not copies. So is the clock. A room made there gets its table when the referee first opens it here: the campaign this browser has for that book, or a blank map.
- **The referee's records** in the book, such as notes and treasure, are in the room for the referee alone.
- **Who draws a map** is the referee's to choose, in the map menu. On the referee's map, which is how every map starts, the players see what they have explored. On the players' map they draw what the referee describes, on blank squares, or on hexes for open country. The referee keeps the map it is drawn from for themselves and follows on it with one marker for the party; tokens and fights are on the players' map. "Copy to the players' map" puts a picked room across, without its keys, traps and secret doors, lying from the party as it lies from the marker. Given back to the referee, a map is shown to everybody and the party comes to the marker. A map that a player adds is the players' own.
- **The referee** alone sees their own maps, unexplored ground, key notes and foes not yet found. They are only left off the players' screens, so somebody who digs through the page's data could find them.
- **What players hear of.** Their Maps menu names a map once the party has been to it. On a setting's towns and open country, lairs, ruins, and hidden and secret places stay off the players' maps until the referee ticks "Players can see this place" in Keys.
- **A setting's maps** are annotated, not edited: anybody can draw, write and put symbols on top, and nobody can change what is under them. They go to everybody as drawings, about 25 to 250 KB for a region, so nothing in them is lost.
- **A table set up from the book**, on its Campaign Log page, lists every map of the book at the top of the referee's Maps menu. Such a room takes no region files.
- **Joining early.** A player who comes before the referee has opened the table waits, and comes in when it opens. "Open on the table" in the book goes back into the room, for its referee, when that is where the setting was last played.
- **Map pictures** are packed to about 900 KB each, because Firestore holds 1 MiB in one document.
- **Where it is served.** Saved campaigns, the Party page's characters and setting_builder's region links all belong to `rstevenson1237.github.io`. Served from another address, the app would not find them.

## Where things are

| Path | What |
| --- | --- |
| `docs/ui.kdl` | The interface as a spec: regions, what each shows and when, and what was kept or cut from OSR VTT |
| `content/rules.kdl` | The rules a campaign can use, and their sheets. Action Dice follow setting_builder's `campaign/Designer_Notes.md`. |
| `content/*.kdl` | Tools, doors, symbols, sites, terrain, looks and starter tables. Edit these to change the app's content. |
| `src/map/` | Map files: what one holds, what it says in words, and how it is drawn on the table and on a page. It needs no browser. `npm run build:map` builds it as one file, `dist-map/osr-map.mjs`, which setting_builder keeps a copy of as `tools/osr-map.mjs`. It also draws dungeons by command and holds them to a brief: the `dungeon-design` skill says how. |
| `src/lib/muster.ts` | Puts newcomers on the map: heroes, foes and a setting's creatures |
| `src/lib/passing.ts` | What time rolls in a setting's region, by the same rules as setting_builder's `tools/site_assets/time.js` |
| `src/lib/scale.ts` | What a square or hex measures, and putting a map on squares of another size. A setting's maps keep the scale its `MAPS.md` states. |
| `src/lib/region.ts` | Opens a region's map file from a setting_builder site. Its format is set by setting_builder's `tools/tabletop.py`. |
| `src/lib/shelf.ts` | Reads the book's list of maps, `tabletop/index.json`, for a table set up from the book |
| `src/lib/lock.ts` | What may still change on a map from the book |
| `src/lib/veil.ts` | What the players may know of a map and of the campaign, besides what fog hides |
| `src/lib/parts.ts` | Takes a campaign apart into the pieces a room keeps, puts them together, and works out undo in a room |
| `src/lib/cloud.ts` | Firebase: signing in, making, joining and deleting rooms, and what the book keeps in them. `npm run build:cloud` builds it as one file, `dist-cloud/osr-cloud.mjs`, which setting_builder keeps a copy of as `tools/site_assets/osr-cloud.mjs`. |
| `src/lib/characters.ts` | What a token shows of its character, and what a change to either changes in the other |
| `src/lib/book.ts` | What the book keeps in this browser, as the table reads and changes it. Its shape is set by setting_builder's `tools/site_assets/referee.js`. |
| `src/lib/room.ts` | The room with its table, fetched only when somebody opens or joins one |
| `firebase/` | Who may read and change what in a room |
| `src/lib` | The model, geometry, dice, drawing and storage |
| `src/ui` | The screen |
| `scripts/shots.mjs` | Retakes the tour's pictures (`npm run shots` while `npm run preview` is running) |

## What comes from where

- [setting_builder](https://github.com/rstevenson1237/setting_builder): the model for the dice bar, tables and turn keeping.

See [NOTICES.md](NOTICES.md) for licences.
