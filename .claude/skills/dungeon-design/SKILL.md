---
name: dungeon-design
description: Design a dungeon map by command, from a brief that says what it must provide to a finished map file the person approves. Use to draw a dungeon, cave, ship or level of any size, to change one that is drawn, or to learn from a map the person approved, corrected or drew.
---

# Designing a dungeon

You decide where everything goes. The tools draw what you say, measure it, and hold it to the brief. The person approves the map, and nobody else does.

## The files

| File | What it is |
|---|---|
| the brief, KDL | `why`, the places, the ways between them, `must` and `wish`. It never says where a thing goes. `src/map/brief.ts` lists its words. setting_builder writes one with `python3 tools/mapfile.py brief MAP`. |
| the script, KDL | Your design: one command a line. `src/map/design.ts` lists the commands. |
| the map, JSON | What the script draws, with your answers to the brief. This is what you hand back. |

    npm run build:map
    node dist-map/osr-map.mjs design MAP.kdl --brief BRIEF.kdl --out MAP.json    draws it and says what is wrong
    node scripts/look.mjs MAP.json MAP.png 1400x1000 --rulers                    a picture, its squares numbered
    node dist-map/osr-map.mjs read MAP.json [CODE]                               what a visitor finds, in words
    node dist-map/osr-map.mjs layouts                                            ready arrangements of rooms
    node dist-map/osr-map.mjs change MAP.json 'COMMANDS'                         changes a map that has no script; `undo` takes it back

## The order of work

1. **Say the level in a sentence.** Read `why`. Who holds it, what they guard, what the party wants, and what stands between them.
2. **Draw the graph first.** List the ways, and count the loops. Pick the room most ways meet in, and make it the one that is contested or watched.
3. **Fix what is already fixed.** A stair or shaft that meets another map stands at the point the brief gives. Set it down first and design outward.
4. **Give each group of rooms a shape.** Start from a layout where one fits. Set the groups apart, then join them.
5. **Place rooms by the square.** Rooms that share a wall need only a door. Leave two squares of rock or more where a wall should feel thick or hide something.
6. **Join, furnish, check, look.** Clear every fault, then look at the picture. A map with no faults can still be a poor one.
7. **Answer each `must`** in one sentence that points at the map. Check any number you give against the map.
8. **Show the person the picture and the map file.** Change what they ask for in the script, and draw it again.

## What makes a level play well

- One loop or more for every nine places, unless the brief's ways allow none. A single lair may be a tree.
- Two ways or more into every group of rooms, and one of them hidden, locked or hard.
- The short way is watched. The long way round is quieter and costs time.
- What a level is about lies far from the way in, by walking distance. `must apart=` measures it.
- A border between two powers is a way that one side can shut or see.
- A hidden door has a reason to be there: someone uses it, and the rock on the plan leaves room for it. Two rooms that share a wall hide a door best.
- Dead ends hold something. A long passage leads somewhere worth the walk.
- Two ways or more off a large level, far apart, each in a different group's hands.

## What makes a map read well

- Each kind of place has its own outline. Built rooms are square and close. Caves differ in size, bend and pinch. Give a cave its own `points` with `rough="yes"`, for `shape="cave"` alone gives ovals.
- Rooms of one kind repeat, such as cells and bunks. Other rooms do not.
- A passage in rock bends at points you choose: `via="5.6,1.8 5,3.2" straight="yes" rough="yes"`. One that only wanders looks like a corridor with torn edges.
- A bend hides a room from the one before it better than distance does.
- Inside a hull, a tower or any shell, draw the shell first. Cut the rooms from it side to side, so that every wall inside runs from wall to wall of the shell.
- An alcove is an `add` to its room. A cell or pen inside a room is `wall` lines with a `gate`.
- Put in a symbol only where the brief names one or the room's use needs one. A symbol says what is there: a cold hearth is not a brazier.
- Draw a split or a fallen floor as `area gap`, from wall to wall where it parts a room. A shaft symbol is one hole, and a visitor walks round it.
- Keep symbols off the middle of a room, where its code stands, and out of the line between its doors.

## Look for these: no check finds them

- Does the outline say what the place is, with the codes covered?
- Is any part of the page the same as another by accident?
- Do two passages run side by side for no reason?
- Does a passage graze the corner of a room it does not enter?
- Is the way in where the eye goes first?
- Would a referee know, from the map alone, which way an alarm runs?

## Learning

- `examples/README.md` says what each approved map teaches. A map the person approves goes in there, as its brief and its script, with such a line.
- What the person corrects becomes a rule above, stated for every map. Change a rule that is there before adding one.
- A map the person drew is read for its shapes and its graph. What it teaches becomes a rule or a layout in `content/layouts.kdl`, never a copy.
- A fault you had to find by eye twice, and that can be measured, belongs in `src/map/brief.ts`.
