# Dungeon

Draws one level as stated, and says whether it holds together.

## Given

A level: `cols` and `rows` of cells, `scale`, `grid`, `style`, and

- `rooms` - each a shape in its box, with its `label`, its ways out of the level (`exits`), and `open` to the sky or `flooded` where it is.
- `corridors` - each from end to end by its bends, `via`. An end is a room's wall, another corridor, or a point where it leaves the level.
- `connections` - a door or opening in a wall two rooms share.
- `overlay.symbols` - what stands in the rooms; `legend` for a key to them.
- `bounds`, `areas`, `grids`, `hulls` - the ground it stays inside, rock no floor may cross, rooms on a turned grid, a ship round them.

`spec.ts` holds each field and its bounds. Every room and corridor lies where the file says: nothing is moved or found.

## Asked, it answers

- `check` - `errors` and `warnings`, each with the `id` of what it found. `levers.kdl` lists every finding and how bad it is.
- `facts` - each room's box, doors, exits and connections, each corridor's course, and the rooms `unreached` by any way.
- `fit --margin N` - the same level on a sheet that just holds it, with N cells clear round it.
- `draw` - the level, and the text it found no room for, `unplaced`. `--room CODE … --margin N` draws those rooms alone, with N cells round them.

## It owes

- One floor out of rooms and passages that touch: no wall where they are one space, one wall where two floors meet, and every
  door in a wall.
- A name in its room clear of what stands there, and a note by each way out saying where it goes.
- A reader who sees the level as the file states it. Whatever would mislead one - floors overlapping, passages that cross or run
  together, a door in open floor - is a finding.
