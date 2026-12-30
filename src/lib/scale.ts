// What a square or a hex of a map measures, and putting a map on squares of another size without moving anything on the ground.
// A setting's own maps keep the scale its MAPS.md gives them; a map drawn here starts from the campaign's.
import type { MapKind } from './content';
import type { Actor, GameMap, Item, Pt, Scale } from './model';
import { standing } from './walk';

const FEET: Record<string, number> = { feet: 1, foot: 1, ft: 1, yards: 3, yard: 3, yd: 3, miles: 5280, mile: 5280, mi: 5280 };
const feet = (s: Scale) => s.per * (FEET[s.unit.trim().toLowerCase()] ?? NaN);
/** How many squares of `now` one of `was` covers across, or NaN where a unit is not one this knows. */
export const ratio = (was: Scale, now: Scale) => (was.unit === now.unit ? was.per / now.per : feet(was) / feet(now));

/** How far a party sees, in squares: 40 feet, or a mile where squares are measured in miles. In hexes, always one. */
export function sightOf(kind: MapKind, scale: Scale): number {
  const f = feet(scale);
  return kind === 'hex' ? 1 : Number.isNaN(f) ? 4 : Math.min(30, Math.max(1, Math.round((f >= 1320 ? 5280 : 40) / f)));
}
/** A map just made, with its squares or hexes called another size. */
export const measured = (m: GameMap, scale?: Scale): GameMap => (scale ? { ...m, scale: { ...scale }, fog: { ...m.fog, radius: sightOf(m.kind, scale) } } : m);

/** A thing on squares `f` times as many, then moved by `by`. */
export function resized<T extends Item>(i: T, f: number, by: Pt = [0, 0]): T {
  const at = ([x, y]: Pt): Pt => [x * f + by[0], y * f + by[1]], out: any = { ...i };
  if ('pts' in i) out.pts = i.pts.map(at);
  if ('x' in i) [out.x, out.y] = at([i.x, i.y]);
  if (i.t === 'shape' && i.line) out.line = i.line.map(at);
  if (i.t === 'shape' && i.w !== undefined) out.w = i.w * f;
  if (i.t === 'house' && i.doors) out.doors = i.doors.map(at);
  if (i.t === 'road' && i.kind) out.w = (i.w ?? 1) * f;
  // A door may stand where two squares meet. It stays wide enough to be stepped through from either.
  if (i.t === 'door') out.w = Math.max(i.w * f, Math.min(i.w, 1));
  if (i.t === 'symbol') out.s = i.s * f;
  if (i.t === 'text') out.size = i.size * f;
  return out;
}

/** Puts a square map, and everybody on it, on squares of another size. What it shows keeps its place and its size on the ground. */
export function regrid(map: GameMap, scale: Scale, actors: Actor[], by: Pt = [0, 0]): void {
  const f = ratio(map.scale, scale);
  if (map.kind !== 'square' || !(f > 0)) return;
  map.items = map.items.map((i) => resized(i, f, by));
  if (map.land) map.land = { ...map.land, size: [map.land.size[0] * f, map.land.size[1] * f] };
  if (map.image) map.image = { ...map.image, x: map.image.x * f + by[0], y: map.image.y * f + by[1], w: map.image.w * f, h: map.image.h * f };
  const seen: GameMap['fog']['seen'] = {};
  for (const cell of Object.keys(map.fog.seen)) {
    const [x, y] = cell.split(',').map(Number) as Pt, x0 = x * f + by[0], y0 = y * f + by[1];
    seen[`${Math.floor(x0 + f / 2)},${Math.floor(y0 + f / 2)}`] = 1;
    // Every new square whose middle was seen.
    for (let a = Math.ceil(x0 - 0.5); a + 0.5 < x0 + f; a++) for (let b = Math.ceil(y0 - 0.5); b + 0.5 < y0 + f; b++) seen[`${a},${b}`] = 1;
  }
  map.fog = { ...map.fog, seen, radius: Math.min(30, Math.max(map.fog.radius ? 1 : 0, Math.round(map.fog.radius * f))) };
  map.scale = { ...scale };
  if (map.party) map.party = [map.party[0] * f + by[0], map.party[1] * f + by[1]];
  const taken: Pt[] = [];
  for (const a of actors) if (a.mapId === map.id) {
    [a.x, a.y] = standing(map, [a.x * f + by[0], a.y * f + by[1]], 1, taken)[0] ?? [a.x * f + by[0], a.y * f + by[1]];
    taken.push([a.x, a.y]);
  }
}
