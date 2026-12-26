// A region nobody drew: an island's hexes, its rivers, and what stands on it. What it owes is Contract.md.
import { generate } from '../atlas/terrain/generate';
import { hexMap, ICONS } from '../atlas/terrain/hexes';
import { parseTerrain } from '../atlas/terrain/spec';
import { Random } from '../lib/random';
import { dist, hexAt, hexCentre, hexesWithin, hexKey, hexOf } from '../lib/geo';
import type { Pt } from '../lib/model';
import { lever } from './levers';

const ISLAND = lever('island').props, HILLS = lever('hills').props, SITES: string[] = lever('sites').args;
const ACROSS = Math.sqrt(3); // a hex across its flats on the table; on the sheet it is 1
export const isSea = (terrain: string): boolean => !!ICONS.get(terrain)?.sea;

export function region(seed: number, radius: number): { hexes: Record<string, { t: string; c?: string }>; rivers: Pt[][] } {
  // The sheet is a rectangle, just larger than the region, which is the hexagon round its middle hex.
  const sheet = parseTerrain({
    cols: Math.ceil((radius + 1) * ACROSS) + 1, rows: 2 * radius + 3, seed, preset: 'regional', grid: { type: 'hex', size: 1 }, scale: { perCell: 1, unit: 'mi' },
    gen: { land: 'island', sea: ISLAND.sea, relief: ISLAND.relief, feature: Math.min(HILLS.most, Math.max(HILLS.least, radius)), rivers: Math.max(1, Math.round(radius / ISLAND['hexes-per-river'])) },
  });
  const field = generate(sheet), all = hexMap(sheet, field).hexes, off = (h: { x: number; y: number }) => Math.hypot(h.x - sheet.cols / 2, h.y - sheet.rows / 2);
  const mid = all.reduce((a, b) => (off(b) < off(a) ? b : a)), terrain = new Map(all.map((h) => [hexKey([h.q - mid.q, h.r - mid.r]), h.icon.kind]));
  const inside = hexesWithin([0, 0], radius), land = inside.filter((h) => !isSea(terrain.get(hexKey(h))!));
  const hexes: Record<string, { t: string; c?: string }> = Object.fromEntries(inside.map((h) => [hexKey(h), { t: terrain.get(hexKey(h))! }]));

  const wet = (p: Pt) => { const t = hexes[hexKey(hexAt(...p))]?.t; return !t || isSea(t); };
  const rivers = field.rivers.flatMap(({ pts, mouth }): Pt[][] => {
    const line = Array.from({ length: pts.length / 2 }, (_, i): Pt => [(pts[2 * i]! - mid.x) * ACROSS, (pts[2 * i + 1]! - mid.y) * ACROSS]), end = line[line.length - 1]!;
    // The coast follows the hexes, so a river that ran into the sea may stop short of it: carry it on, two hexes at most.
    const sea = mouth && !wet(end) ? Object.keys(hexes).map((k) => hexCentre(...hexOf(k))).filter(wet).sort((a, b) => dist(a, end) - dist(b, end))[0] : undefined;
    if (sea && dist(sea, end) < 2.01 * ACROSS) for (let i = 1; i <= 20; i++) line.push([end[0] + ((sea[0] - end[0]) * i) / 20, end[1] + ((sea[1] - end[1]) * i) / 20]);
    // Drawn from its first point on the region's land to its first in water or off the region.
    const from = line.findIndex((p) => !wet(p)), stop = line.findIndex((p, i) => i > from && wet(p));
    if (from < 0) return [];
    const run = line.slice(from, stop < 0 ? undefined : stop + 1), kept = run.filter((_, i) => i % 4 === 0 || i === run.length - 1);
    return kept.length > 3 ? [kept] : [];
  });

  const random = new Random(seed);
  for (const c of SITES) { const h = random.pick(land), hex = h && hexes[hexKey(h)]!; if (hex && !hex.c) hex.c = c; }
  return { hexes, rivers };
}
