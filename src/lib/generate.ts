// Turns what the atlas and the generator answer into maps to draw and walk.
import { level, type Level, type LevelAsk } from '../generator/level';
import { region } from '../generator/region';
import { band, floorOf, groundOf, inFloor } from './geo';
import { resized } from './scale';
import { newMap, uid, type GameMap, type Item, type Pt } from './model';

const pairs = (n: number[]): Pt[] => Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i]!, n[2 * i + 1]!]);

/** Turns a level as laid out into rooms, passages, inner walls and doors to draw and walk, each of its cells `size` squares across. */
export function dungeonItems(at: Level, size = 1): Item[] {
  const items: Item[] = [];
  for (const c of at.corridors) {
    const line = pairs(c.pts).filter((p, i, a) => !i || p[0] !== a[i - 1]![0] || p[1] !== a[i - 1]![1]);
    items.push({ id: uid(), t: 'shape', form: 'corridor', line, w: c.width, pts: c.outline ? pairs(c.outline) : band(line, c.width) });
  }
  for (const r of at.rooms) {
    const f = r.room.shape;
    items.push({ id: uid(), t: 'shape', form: f === 'rect' ? 'rect' : f === 'cave' ? 'cave' : f === 'circle' ? 'round' : 'poly', pts: pairs(r.outline) });
  }
  // Two floors that touch are one floor here, so the wall between them is drawn as one.
  for (const p of at.walls) items.push({ id: uid(), t: 'wall', pts: pairs(p) });
  for (const d of at.doors) items.push({ id: uid(), t: 'door', x: d.x, y: d.y, a: d.angle + 90, kind: d.kind, w: Math.min(d.width, 1) });
  return size === 1 ? items : items.map((i) => resized(i, size));
}

export function makeDungeon(ask: LevelAsk, name = 'Level 1'): GameMap {
  const at = level(ask), items = dungeonItems(at), map = newMap('square', name);
  const rings = floorOf(items), ground = (x: number, y: number) => inFloor(rings, x, y);
  at.rooms.forEach((r, i) => {
    // The number stands above the middle where there is room, and the way in goes beside it.
    const x = Math.floor(r.cx) + .5, y = Math.floor(r.cy) + .5, up = ground(x, y - 1) ? 1 : 0;
    items.push({ id: uid(), t: 'key', n: String(i + 1), name: '', note: '', x, y: y - up });
    if (!i) { const side = [-1, 1].find((n) => ground(x + n, y)) ?? 0; items.push({ id: uid(), t: 'symbol', kind: 'stairs-up', x: x + side, y, a: 0, s: 1 }); }
  });
  return { ...map, items };
}
/** Where a party would walk in: beside a stair up, or the first room. */
export function entranceOf(map: GameMap): Pt {
  const stair = map.items.find((i) => i.t === 'symbol' && i.kind === 'stairs-up') as { x: number; y: number } | undefined;
  if (stair) { const rings = groundOf(map), next = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([x, y]) => inFloor(rings, stair.x + x!, stair.y + y!)); if (next) return [stair.x + next[0]!, stair.y + next[1]!]; }
  const k = map.items.find((i) => i.t === 'key');
  return k ? [k.x, k.y] : [0.5, 0.5];
}

/** An island: its ground, its rivers, and what stands on it. */
export function makeRegion(seed: number, radius: number, name = 'The wilds'): GameMap {
  const { hexes, rivers } = region(seed, radius);
  return { ...newMap('hex', name), hexes, items: rivers.map((pts) => ({ id: uid(), t: 'river', pts })) };
}
