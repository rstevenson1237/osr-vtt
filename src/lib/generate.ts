// "Make one for me": dungeons from artgen-mapgen (the generator display-engine uses) and simple hex regions.
import { generateDungeon, layoutDungeon, newDungeon } from 'artgen-mapgen/dungeon/index.js';
import type { DungeonSpec } from 'artgen-mapgen/dungeon/spec.js';
import type { DungeonLayout } from 'artgen-mapgen/dungeon/layout.js';
import { generateMap, hexMap, isSeaTile, newMap as newTerrain } from 'artgen-mapgen/map/index.js';
import { Random } from 'display-engine/core';
import { SITES } from './content';
import { band, dist, floorOf, groundOf, hexAt, hexCentre, hexesWithin, hexKey, hexOf, inFloor } from './geo';
import { resized } from './scale';
import { newMap, uid, type GameMap, type Item, type Pt } from './model';

export interface DungeonAsk { seed: number; rooms: number; caves: number; loops: number; doors: number }
const pairs = (n: number[]): Pt[] => Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i]!, n[2 * i + 1]!]);
const DOOR: Record<string, string> = { door: 'door', secret: 'secret', locked: 'locked', portcullis: 'portcullis', arch: 'arch', double: 'double' };

/** Turns an artgen dungeon into rooms, passages, inner walls and doors to draw and walk, each of its cells `size` squares across. */
export function dungeonItems(spec: DungeonSpec, size = 1): { items: Item[]; at: DungeonLayout } {
  const at = layoutDungeon(spec), items: Item[] = [];
  for (const c of at.corridors) {
    const line = pairs(c.pts).filter((p, i, a) => !i || p[0] !== a[i - 1]![0] || p[1] !== a[i - 1]![1]);
    items.push({ id: uid(), t: 'shape', form: 'corridor', line, w: c.width, pts: c.outline ? pairs(c.outline) : band(line, c.width) });
  }
  for (const r of at.rooms) {
    const f = r.room.shape;
    items.push({ id: uid(), t: 'shape', form: f === 'rect' ? 'rect' : f === 'cave' ? 'cave' : f === 'circle' ? 'round' : 'poly', pts: pairs(r.outline) });
  }
  // Two floors that touch are one floor here, so the wall between them is drawn as one.
  for (const p of at.partitions) items.push({ id: uid(), t: 'wall', pts: pairs(p) });
  for (const d of at.doors) items.push({ id: uid(), t: 'door', x: d.x, y: d.y, a: d.angle + 90, kind: DOOR[d.kind] ?? 'door', w: Math.min(d.width, 1) });
  return { items: size === 1 ? items : items.map((i) => resized(i, size)), at };
}

export function makeDungeon(ask: DungeonAsk, name = 'Level 1'): GameMap {
  const side = Math.round(14 + Math.sqrt(ask.rooms) * 7);
  const spec = newDungeon('level', { cols: Math.round(side * 1.25), rows: side, seed: ask.seed });
  spec.gen = { ...spec.gen, rooms: ask.rooms, caves: ask.caves, loops: ask.loops, doors: ask.doors };
  const { items, at } = dungeonItems(generateDungeon(spec)), map = newMap('square', name);
  const rings = floorOf(items), ground = (x: number, y: number) => inFloor(rings, x, y);
  at.rooms.forEach((r, i) => {
    // The number stands above the middle where there is room, and the way in goes beside it.
    const x = Math.floor(r.cx) + .5, y = Math.floor(r.cy) + .5, up = ground(x, y - 1) ? 1 : 0;
    items.push({ id: uid(), t: 'key', n: String(r.number ?? i + 1), name: '', note: '', x, y: y - up });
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

const ACROSS = Math.sqrt(3); // a hex across its flats here; artgen's is 1

/** An island as artgen generates its ground: each hex the terrain closest to what lies under it, and the rivers. */
export function makeRegion(seed: number, radius: number, name = 'The wilds'): GameMap {
  const rnd = new Random(seed), map = newMap('hex', name);
  // The sheet is a rectangle, just larger than the region, which is the hexagon round its middle hex.
  const spec = newTerrain('region', 'regional', { seed, cols: Math.ceil((radius + 1) * ACROSS) + 1, rows: 2 * radius + 3 });
  spec.gen = { ...spec.gen, land: 'island', sea: .6, relief: .35, feature: Math.min(10, Math.max(4, radius)), rivers: Math.max(1, Math.round(radius / 3)) };
  const field = generateMap(spec), sheet = hexMap(spec, field), off = (h: { x: number; y: number }) => Math.hypot(h.x - spec.cols / 2, h.y - spec.rows / 2);
  const mid = sheet.hexes.reduce((a, b) => (off(b) < off(a) ? b : a));
  const tiles = new Map(sheet.hexes.map((h) => [hexKey([h.q - mid.q, h.r - mid.r]), h.tile])), land: Pt[] = [];
  for (const h of hexesWithin([0, 0], radius)) {
    const t = tiles.get(hexKey(h))!;
    map.hexes[hexKey(h)] = { t };
    if (!isSeaTile(t)) land.push(h);
  }
  const wet = (p: Pt) => { const t = map.hexes[hexKey(hexAt(...p))]?.t; return !t || isSeaTile(t); };
  for (const { pts, mouth } of field.rivers) {
    const line = pairs(pts).map(([x, y]): Pt => [(x - mid.x) * ACROSS, (y - mid.y) * ACROSS]), end = line[line.length - 1]!;
    // The coast follows the hexes, so a river that ran into the sea may stop short of it: carry it on, two hexes at most.
    const sea = mouth && !wet(end) ? Object.keys(map.hexes).map((k) => hexCentre(...hexOf(k))).filter(wet).sort((a, b) => dist(a, end) - dist(b, end))[0] : undefined;
    if (sea && dist(sea, end) < 2.01 * ACROSS) for (let i = 1; i <= 20; i++) line.push([end[0] + ((sea[0] - end[0]) * i) / 20, end[1] + ((sea[1] - end[1]) * i) / 20]);
    // Drawn from its first point on the region's land to its first in water or off the region.
    const from = line.findIndex((p) => !wet(p)), stop = line.findIndex((p, i) => i > from && wet(p));
    if (from < 0) continue;
    const run = line.slice(from, stop < 0 ? undefined : stop + 1), kept = run.filter((_, i) => i % 4 === 0 || i === run.length - 1);
    if (kept.length > 3) map.items.push({ id: uid(), t: 'river', pts: kept });
  }
  for (const c of ['town', 'village', 'village', 'ruin', 'dungeon', 'tower-keep', 'cave', 'shrine']) {
    const h = land.length ? rnd.pick(land) : undefined;
    if (h && SITES.some((s) => s.id === c) && !map.hexes[hexKey(h)]!.c) map.hexes[hexKey(h)]!.c = c;
  }
  return map;
}
