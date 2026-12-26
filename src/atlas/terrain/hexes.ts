/** A sheet read hex by hex, flat top, each hex by the icon of `hexes.kdl` whose ground is the closest fit to its own. */
import * as exact from '../shared/exact.ts';
import { levers } from '../shared/levers.ts';
import type { Field, River } from './generate.ts';
import { TERRAINS, T, isWater, type Terrain } from './levers.ts';
import type { TerrainSpec } from './spec.ts';

const ASSETS = levers('terrain/hexes.kdl'), HEIGHT_WEIGHT = ASSETS.one('height-weight').number(), WITHIN = 1 - ASSETS.one('margin').number();
const GROUPS = new Map(ASSETS.all('grounds').map(l => { const [name, ...of] = l.values(); return [String(name), of as Terrain[]]; }));
/** Shares of ground, each of one terrain or of several taken as one, and the heights it is found at. */
interface Fit { ground: { of: Terrain[]; share: number }[]; low: number; high: number }
interface Icon { kind: string; name: string; fill: string; ink: string; drawings: string[]; sea: boolean; jungle?: string; fits: Fit[] }
export const ICONS = new Map(ASSETS.all('hex').map((l): [string, Icon] => {
  const { name, fill, ink, draw, sea, jungle } = l.texts();
  return [l.text(), { kind: l.text(), name, fill, ink, drawings: draw.split(' '), sea: sea === 'yes', jungle, fits: l.all('fit').map(fit => {
    const { low = 0, high = 1, ...ground } = fit.numbers();
    return { ground: Object.entries(ground).map(([of, share]) => ({ of: GROUPS.get(of) ?? [of as Terrain], share })), low, high };
  }) }];
}));
const DRAWINGS = new Map(ASSETS.all('drawing').map(l => [l.text(), String(l.values()[1])]));
const SPOTS = ASSETS.all('spots').map(l => ({ size: l.number(), at: l.values().slice(1).map(v => String(v).split(' ').map(Number)) }));

export interface Hex {
  /** Its place on the table's grid: the column, and the row on axes that slant with the hexes. */
  q: number;
  r: number;
  /** Its middle, in squares, and whether that is on the sheet. */
  x: number;
  y: number;
  whole: boolean;
  icon: Icon;
}
export interface HexMap { hexes: Hex[]; /** From a hex's middle to its corners, in squares. */ radius: number; at: (x: number, y: number) => Hex | undefined }

/** The six neighbours of a hex: the one at `i` lies across the edge from corner `i` to the next. */
export const NEIGHBOURS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]] as const;
/** Corner `i` of a hex, 0 east and then clockwise. */
export const corner = (h: { x: number; y: number }, radius: number, i: number): [number, number] => [h.x + radius * exact.cos((i * Math.PI) / 3), h.y + radius * exact.sin((i * Math.PI) / 3)];

/** The icon that fits ground closest: the share of the ground that is other than it asks, and how far its height is off. */
function iconFor(shares: Map<Terrain, number>, height: number): Icon {
  const sea = (shares.get('deep') ?? 0) + (shares.get('water') ?? 0), wet = sea >= 0.5;
  // land is judged on its land alone, so that the coast follows the ground's
  const ground = new Map(wet ? shares : TERRAINS.filter(t => !isWater(t)).map(t => [t, (shares.get(t) ?? 0) / (1 - sea)]));
  const total = [...ground.values()].reduce((a, b) => a + b, 0);
  let best: Icon | undefined, least = Infinity;
  for (const icon of ICONS.values()) if (icon.sea === wet) for (const fit of icon.fits) {
    let covered = 0, off = 0;
    for (const { of, share } of fit.ground) { const has = of.reduce((s, t) => s + (ground.get(t) ?? 0), 0); covered += has; off += Math.abs(share - has); }
    const miss = (off + total - covered) / 2 + HEIGHT_WEIGHT * Math.max(0, fit.low - height, height - fit.high);
    if (miss < least - 1e-9) { least = miss; best = icon; }
  }
  return best!;
}

/** Every hex that shows on the sheet. */
export function hexMap(m: TerrainSpec, f: Field): HexMap {
  const size = m.grid.size, radius = size / Math.sqrt(3), key = (c: number, r: number) => `${c},${r}`;
  type Cell = Omit<Hex, 'icon'> & { land: number; height: number; count: number[] };
  const cells = new Map<string, Cell>();
  for (let c = -1; c * 1.5 * radius < m.cols; c++) for (let r = -1; r * size < m.rows; r++) {
    const x = radius + c * 1.5 * radius, y = size / 2 + r * size + (c & 1 ? size / 2 : 0);
    if (x + radius <= 1e-9 || y + size / 2 <= 1e-9 || y - size / 2 >= m.rows - 1e-9) continue;
    cells.set(key(c, r), { q: c, r: r - (c - (c & 1)) / 2, x, y, whole: c >= 0 && r >= 0 && x < m.cols && y < m.rows, land: 0, height: 0, count: new Array<number>(TERRAINS.length).fill(0) });
  }
  const find = (x: number, y: number): string => {
    const fq = ((2 / 3) * (x - radius)) / radius, fr = (y - size / 2) / size - fq / 2, fs = -fq - fr;
    let q = Math.round(fq), r = Math.round(fr);
    const dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(Math.round(fs) - fs);
    if (dq > dr && dq > ds) q = -r - Math.round(fs); else if (dr > ds) r = -q - Math.round(fs);
    return key(q, r + (q - (q & 1)) / 2);
  };
  const take = (cell: Cell | undefined, n: number) => { if (!cell) return; const t = f.terrain[n]; cell.count[t]++; if (t !== T.deep && t !== T.water && f.height[n] >= 0) { cell.land++; cell.height += f.height[n]; } };
  for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) take(cells.get(find((i + 0.5) / f.res, (j + 0.5) / f.res)), j * f.w + i);
  const hexes = new Map([...cells].map(([at, { land: _, height: __, count, ...hex }]): [string, Hex] => {
    const cell = cells.get(at)!;
    // a sliver at the sheet's edge may hold no sample: the nearest stands for it
    if (!count.some(Boolean)) take(cell, Math.min(f.h - 1, Math.max(0, Math.floor(hex.y * f.res))) * f.w + Math.min(f.w - 1, Math.max(0, Math.floor(hex.x * f.res))));
    const all = count.reduce((a, b) => a + b, 0), shares = new Map(TERRAINS.flatMap((t, i): [Terrain, number][] => (count[i] ? [[t, count[i] / all]] : [])));
    return [at, { ...hex, icon: iconFor(shares, cell.land ? cell.height / cell.land : 0) }];
  }));
  const beside = new Map([...hexes.values()].map(h => [key(h.q, h.r), h]));
  for (const h of hexes.values()) {
    // sand is a beach only at the water's edge
    if (h.icon.kind === 'beach' && !NEIGHBOURS.some(([q, r]) => beside.get(key(h.q + q, h.r + r))?.icon.sea)) h.icon = ICONS.get('dunes')!;
    if (m.grid.woods === 'jungle' && h.icon.jungle && h.whole) h.icon = ICONS.get(h.icon.jungle)!;
  }
  return { hexes: [...hexes.values()], radius, at: (x, y) => hexes.get(find(x, y)) };
}

/** A river's middle line on a sheet in hexes: one that opens into water runs on into the nearest water hex, up to two hexes off. */
export function riverToHex({ hexes, radius, at }: HexMap, { pts, mouth }: River): number[] {
  const [x, y] = pts.slice(-2), end = at(x, y);
  if (!mouth || !end || end.icon.sea) return pts;
  let best: Hex | undefined, least = 2.01 * Math.sqrt(3) * radius;
  for (const h of hexes) { const d = exact.hypot(h.x - x, h.y - y); if (h.icon.sea && d < least) { least = d; best = h; } }
  return best ? [...pts, best.x, best.y] : pts;
}

/** An icon's drawings about a hex's middle, `radius` pixels to its corners. */
export function drawIcon(icon: Icon, radius: number, ink: string): string {
  const { size, at } = SPOTS[icon.drawings.length - 1], r = radius * WITHIN, f = (v: number) => +v.toFixed(3);
  return `<g fill="none" stroke="${ink}" stroke-width="${f(0.062 / size)}" stroke-linecap="round" stroke-linejoin="round">${icon.drawings.map((name, i) => `<path transform="translate(${f(at[i][0] * r)} ${f(at[i][1] * r)}) scale(${f(r * size)})" d="${DRAWINGS.get(name)}"/>`).join('')}</g>`;
}
