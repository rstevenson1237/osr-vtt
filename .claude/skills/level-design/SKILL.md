---
name: level-design
description: Design a dungeon level on the app itself - lay its rooms and ways by command, read back what was drawn, look, mend, stand in it as the party would, and hand it to a book. Use when a setting's region needs a level, or a level needs changing.
---

# Designing a level

You draw on the app's own map, with `scripts/design.mjs` running your commands and showing you the result. The map is the design: what
the report says is read off what is drawn, and Robert can open `campaign.json` in the app and move a wall before you go on.

```bash
npm run build
node scripts/design.mjs FOLDER commands.js        # from empty ground
node scripts/design.mjs FOLDER more.js --on       # on what is there, changed by hand or not
```

`src/lib/design.ts` holds every command. The unit is a square, x to the right and y down; `origin` is the corner a book counts its feet from.

## Order

1. **Ask.** `table.ask(...)` with what the level must hold. A setting_builder region's is `python3 tools/level.py ask CODE`. The report
   then names every room, way and door that is missing, wrong or extra.
2. **Zone it.** Before any room, say who holds which ground, what divides it (a cleft, a river, a wall), and what a party sees first.
   Give each zone a shape of its own, so that a player knows by the walls which one they are in.
3. **Lay the landmarks**: the one great room, the divide, the ways off the map. Then what hangs on each. A row, a ring or a court is a loop in the script.
4. **Join them.** Rooms that share a wall take a door; others get a passage. Give `from` and `to` when the wall matters, `line` when the
   course is the point: a slant, a long way round.
5. **Read the report, then the picture.** Mend every fault first. Then look for what the report cannot say, below. Two or three rounds is usual.
6. **Furnish** with `mark`, `rock`, `wall` and `pen`: only what a player could use, hide behind or ask about.
7. **Stand in it.** `table.stand(code)` with `--on --fog` pictures what the party sees from there, in a copy of the folder. Do it at each way in and each landmark.
8. **Hand over** `level.json` once the report has no faults and Robert has seen the picture.

## What to look for

- Loops: about one for every five to nine rooms, and one that goes through each zone's border twice. A dead end is a choice: it holds something.
- A way round each guarded place, slower, hidden or worse.
- Long views into danger, and none into a secret.
- A passage that hugs a room for no reason, or enters a round room at its shoulder: give it a `from` or a `line`.
- Rooms all boxes, or all one size.
- Ground left empty: a void the map shows is a place players look for a secret.
