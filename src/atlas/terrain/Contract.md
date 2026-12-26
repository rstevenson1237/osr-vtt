# Terrain

Makes ground that meets what a sheet asks of it, and says what is where on it.

## Given

A sheet: `cols` and `rows` of squares, `scale` (what a square covers), `preset` (`regional` or `local`), a `seed`, and any of

- `gen`, `topo` - the character of the country, and its heights; what is left out is the kind's, from `levers.kdl`.
- `edits` - ground painted over an area, in order.
- `require` - what the ground must be, each with an `id`: a `terrain` over a share of an area; heights `low` to `high` over one; a `path`,
  a stream or road by way of its points; or an area `clear` of the seed's rivers.
- `grid` - squares, or hexes `size` squares across, with `woods` jungle where so said.
- `overlay` - `labels` and `symbols` at points.

`spec.ts` holds each field and its bounds.

## Asked, it answers

- `check` - the file's `errors`, and each requirement as `met` or not, with a line saying what was asked and what there is.
- `facts --at x,y … --area x,y,…` - at each point its terrain, height and slope (`flat`, `gentle`, `steep` or `cliff`); in each area the
  share of each terrain. With neither, the sheet's `features`: rivers and roads with their courses and lengths, hilltops, hollows, and the
  highest ground.
- `hexes` - each hex of a sheet in hexes by its place on the table's grid, `q,r`, and its tile: an id of `hexes.kdl`, which are osr-vtt's
  terrain ids.
- `draw` - the sheet.

## It owes

- Ground the seed makes, pulled as far as each requirement needs and no more, so that a requirement leaves the country round it natural.
- An honest measure: a requirement the ground does not meet is reported unmet, never quietly mended.
- Streams that run downhill to water, in a valley, and roads that take the easy ground between their points.
- The same ground whether read, measured, drawn smooth or drawn in hexes. A hex takes the tile closest to its own ground.
