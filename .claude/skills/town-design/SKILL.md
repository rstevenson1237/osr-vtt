---
name: town-design
description: Design a map of a town, a village, a castle or a settled cavern by command, from a brief that says what it must provide to a finished map file the person approves. Use to draw a settlement of any size, to change one that is drawn, or to learn from a map the person approved, corrected or drew.
---

# Designing settlements

Most things done in a settlement need no roll, so nothing in it is hard to find by accident. You design who sees a stranger arrive, where each errand is done, and where trouble gets in. The tools draw what you say, measure it, and hold it to the brief. The person approves the map, and nobody else does.

## The files

| File | What it is |
|---|---|
| the brief, KDL | `why`, the places, the ways between them, `must` and `wish`. `src/map/wards.ts` lists its words. setting_builder writes one with `python3 tools/mapfile.py brief BLOCK`. |
| the script, KDL | Your design: one command a line. `src/map/build.ts` lists the commands, `src/map/lay.ts` those for the ground, and `content/town.kdl` the kinds of building, wall, paving and ground. |
| the map, JSON | What the script draws, with your answers to the brief. This is what you hand back. |

    npm run build:map
    node dist-map/osr-map.mjs design MAP.kdl --brief BRIEF.kdl --out MAP.json    draws it and says what is wrong
    node scripts/look.mjs MAP.json MAP.png 1300x1000 --rulers                    the map, its squares numbered
    node dist-map/osr-map.mjs read MAP.json [CODE]                               what a visitor finds, in words
    node dist-map/osr-map.mjs change MAP.json 'COMMANDS'                         changes a map that has no script; `undo` takes it back

## The order of work

1. **Say why people live here**: a landing, a ford, a gate, a spring, a lord. That reason is the first thing on the map, and the main street runs to it.
2. **Lay the ground**: water, slope, woods, fields. Leave room outside the walls for what feeds the place.
3. **Draw the wall** round the ground people chose, or shut the cavern in with `ground="solid"`. A wall follows a slope or a shore. A lord's wall is straight.
4. **Run the main street** from gate to gate or from gate to landing, then the lanes that leave it and come back to it.
5. **Set the places** along the streets, those of one errand together. Lay a yard, a garden or a burial ground where one belongs.
6. **Hide what is hidden**: a cellar, a passage, a second gate. Put it under or behind what the person who made it holds.
7. **Fill with homes last.** `homes` lines a street and keeps clear of all that is there.
8. **Run `design` and mend** until nothing is wrong. Look at the picture, then `read` it: the walk from door to door and who sees whom are what the write-ups say.
9. **Answer each `must`** in one sentence that points at the map. Check any number you give against the map.
10. **Show the person the pictures and the map file.** Change what they ask for in the script, and draw it again.

## Groups of places that make play

- **A waterfront**: a landing outside the wall, with an inn and a market just inside. Whoever comes by water is seen before stepping ashore.
- **A market**: open ground on the main street, with a bed, a bargain and a guild round it. Everyone passes, so news and trouble start here.
- **A gate yard**: a gate, its watch and an inn. A stranger is stopped, looked over and lodged in one place.
- **A seat of power**: the ruler's house, its guard and its shrine, close together with no home between. A second wall, a rise or a fenced yard says who may go in.
- **A row of trades**: a few shops within one short walk, so a party buys, hires and mends without a search.
- **Lanes of homes**: where people sleep, away from the gate and the noise. A raid hurts them first.
- **A back way**: a small gate, a stream or a drain, out of sight of the watch. It is how trouble gets in and a party gets out.
- **An abandoned end**: ruins and an empty hall past the last lit street. What nobody speaks of is kept there.

## What makes a settlement play well

- From the way in, a stranger sees one or two places and a street to follow, and comes first to a place where someone speaks.
- The errands of an ordinary visit lie on one street. The ruler, the secret and the danger are off it.
- A walk between two places passes a third, so there is always someone to meet or avoid.
- Lanes make loops. A chase needs two ways to turn, and so does a quarrel.
- What is guarded can be seen into from somewhere, and what is hidden is next to something people use every day.
- The dangerous place is far from the welcome one.

## What makes a map read well

- The shape says what it is before the codes are read: a ring by a shore, a square on a hill, streets round a lake.
- In a village streets bend and roofs lean. In a castle or a planned quarter both are straight.
- A roof's size says what it is: a home is about 25 by 20 feet, an inn 40 by 30, a hall 50 by 40.
- Homes stand close along a street with space behind them. A street without homes needs a reason.
- The main street is the widest, a lane is half as wide, and a path is unpaved.
- Name the two to four streets that people would name.
- A few signs of work say what people do: boats drawn up, carts, a well, garden beds, fields outside.
- Leave some ground empty. A wall holds more than its houses.

## Look for these: no check finds them

- Does a door face a street or a yard, and not a wall or another roof's back?
- Does the street reach the door of every place a stranger goes?
- Would the watch stand where it does, and can it see the gate?
- Is there water to drink and room for a cart to turn?
- Does any street stop for no reason, or run on past the last thing on it?

## Learning

- `examples/README.md` says what each approved map teaches. A map the person approves goes in there, as its brief and its script, with such a line.
- What the person corrects becomes a rule above, stated for every map. Change a rule that is there before adding one.
- A map the person drew is read for its streets and what stands on them. What it teaches becomes a rule, never a copy.
- A fault you had to find by eye twice, and that can be measured, belongs in `src/map/streets.ts` or `src/map/wards.ts`.
