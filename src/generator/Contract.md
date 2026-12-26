# Generator

Makes a level or a region nobody drew, for "Generate". Its levers are `content/generator.kdl`.

## Asked, it answers

- `level(ask)` - a dungeon of about `rooms` rooms, a share `caves` of them caves, with `loops` and `doors` from 0 to 1. The answer is a level laid out as
  the [dungeon module](../atlas/dungeon/Contract.md) lays one out: rooms, passages, the walls between floors that touch, and doors.
- `region(seed, radius)` - an island `radius` hexes from its middle to its edge: the terrain of each hex, its rivers, and the hexes of its sites.
  Its ground is the [terrain module](../atlas/terrain/Contract.md)'s.

## It owes

- The same answer to the same ask, on every machine.
- A level that can be walked from end to end: its first room has a way in from the sheet's edge, and every room can be reached from it.
- Rooms that stand clear of each other, numbered as a page is read. Passages may cross, and may run through a room on their way.
- A region with every hex in reach of its middle filled, by an id of `content/terrain.kdl`.
- Rivers that rise on land and run to water or off the region, and sites on land, no two in one hex.
