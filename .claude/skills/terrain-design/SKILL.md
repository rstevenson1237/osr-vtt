---
name: terrain-design
description: Design a map of open country by command, from a brief that says what it must provide to a finished map file the person approves. Use to draw an island, a wilderness, a desert or a stretch of country of any size, to change one that is drawn, or to learn from a map the person approved, corrected or drew.
---

# Designing country

You decide where everything goes, and the ground is made for what happens on it. The tools draw what you say, measure it, and hold it to the brief. The person approves the map, and nobody else does.

## The files

| File | What it is |
|---|---|
| the brief, KDL | `why`, the regions, the places, the ways between them, `must` and `wish`. `src/map/bounds.ts` lists its words. setting_builder writes one with `python3 tools/mapfile.py brief SHEET`. |
| the script, KDL | Your design: one command a line. `src/map/lay.ts` lists the commands, and `content/terrain.kdl` the kinds of ground. |
| the map, JSON | What the script draws, with your answers to the brief. This is what you hand back. |

    npm run build:map
    node dist-map/osr-map.mjs design MAP.kdl --brief BRIEF.kdl --out MAP.json    draws it and says what is wrong
    node scripts/look.mjs MAP.json MAP.png 1400x1500 --regions --rulers          the sheet, its squares numbered
    node scripts/look.mjs MAP.json D.png 1300x1300 --part D --square 0.5         one region, larger, from the same map
    node dist-map/osr-map.mjs read MAP.json [CODE]                               what a visitor finds, in words
    node dist-map/osr-map.mjs change MAP.json 'COMMANDS'                         changes a map that has no script; `undo` takes it back

## The order of work

1. **Say what play needs**, region by region: what is defended, what is hidden, what is seen from afar, what only a boat reaches, and where a party must choose. Each need becomes one piece of ground. A piece with no need behind it is left out.
2. **Draw the outline.** On an island that is the coast, with a bay or a head wherever a need wants one. Inland it is the lie of the land: where the high ground runs and where the water goes.
3. **Draw the regions along something**: a ridge, a river, a shore, an edge of trees. Two regions that touch use the same points for the edge they share, with `sharp="yes"`.
4. **Lay the ground**, large pieces first and small ones over them. `within=` keeps a piece inside a region or a named ground.
5. **Raise the heights**: a gentle `roll`, then ridges `along` a line, then peaks, then what is cut into them.
6. **Run the water downhill** to the sea, a lake or the edge of the map.
7. **Set the places** where the ground suits them, then join them with roads. A road goes where feet would: round a hill, through a gap, to a ford.
8. **Run `design` and mend** until nothing is wrong. Then look at the sheet, and at every region alone.
9. **Answer each `must`** in one sentence that points at the map. Check any number you give against the map.
10. **Show the person the pictures and the map file.** Change what they ask for in the script, and draw it again.

## Ground that makes play

- **A cove**: water a ship can lie in between two heads. Whoever holds a head sees every boat.
- **A reef or bars off a shore**: wrecks only a boat reaches, and one gap worth guarding.
- **A strand**: the easy way along a coast, open to view, with a point that breaks it.
- **Sea cliffs**: a fast high road, and caves and ledges below that need a rope or a boat.
- **A lagoon**: water for canoes and not for ships, with its shores in sight of each other.
- **A river mouth**: two banks with a reason to face each other.
- **A swamp**: channels for a boat, and dry humps for anyone on foot. Every hump touches a channel.
- **A ridge between regions**: a wall with one or two passes. Its bare top sees both sides, and trees on it see nothing.
- **A ravine**: a quick way into the hills that turns into a trap in rain.
- **A crater or a bowl**: a rim that sees everything round a floor that sees nothing out.
- **A clearing**: a stage. What feeds there draws what hunts there.
- **A shelf or a lone hill**: a landmark, with one road up.
- **Dunes**: all of them lie as one wind left them, and what is buried shows in the lee.

## What makes country play well

- Every region has two ways out or more, and the whole of them makes a loop. A region cut off on purpose is the exception.
- The ways between two places differ in kind: a short one that is watched, a long one that is safe, one that needs a boat.
- From high ground a party can see where to go next. `must seen=` holds it.
- The place the map is about is far from the way in, and some of the way there is seen from the start.
- Nobody is a neighbour of everybody. What two enemies hold lies apart, with ground between that neither holds.
- A place stands where whoever made it would want it: water near, a view, a road, or none of these because they hide.

## What makes a map read well

- Each region is told from its neighbours by its ground before its name is read.
- A coast has large shapes first: two or three bays and heads. `rough` adds the small ones.
- Hills run in lines and lean one way. A ridge of one height and one width looks drawn, so give its line a bend or two.
- Small patches of other ground break up a large one: four to seven to a region, by `patches=`.
- What people built is straight and set square, among ground that is neither.
- Contours are far enough apart to read: five to seven from the lowest ground to the highest.
- Name a ridge, a river or a lake only where people would use the name.

## Look for these: no check finds them

- Does the shape of the land say what it is, with the names covered?
- Does any hill stop at a region's edge, or any wood follow it, for no reason?
- Does a wall or a road stop just short of what it should reach?
- Does a road climb straight over a hill it could go round?
- On a region's own map, is there anything to find between the places?

## Learning

- `examples/README.md` says what each approved map teaches. A map the person approves goes in there, as its brief and its script, with such a line.
- What the person corrects becomes a rule above, stated for every map. Change a rule that is there before adding one.
- A map the person drew is read for its shapes and how its regions meet. What it teaches becomes a rule, never a copy.
- A fault you had to find by eye twice, and that can be measured, belongs in `src/map/survey.ts` or `src/map/bounds.ts`.
