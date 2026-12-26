/** The ground of a sheet: heights and wetness from its seed's noise, pulled to what is required, the rivers and roads over it, and the terrain of every sample. */
import * as exact from '../shared/exact.ts';
import { noise } from '../shared/noise.ts';
import { rng } from '../shared/rng.ts';
import { inArea, samplesBy, samplesIn, type Samples } from './areas.ts';
import { deepBelow, pullGround } from './asked.ts';
import { GROUND, KIND, T, TERRAINS, WETNESS, type Kind, type Terrain } from './levers.ts';
import type { Asked, TerrainSpec } from './spec.ts';
import { curved, ribbon, riverCourses, roadCourse, smoothed, toShore, type Ribbon } from './ways.ts';

/** A river or road, and the requirement it answers; the seed's own rivers answer none. */
export type River = Ribbon & { id?: string };
export interface Road { pts: number[]; width: number; id: string }

export interface Field extends Samples {
  /** The height of each sample above the water, 0 to 1; 0 on water. */
  height: Float32Array;
  /** Each sample's terrain, by its place in `TERRAINS`. */
  terrain: Uint8Array;
  /** The seed's rivers, then the streams required. */
  rivers: River[];
  roads: Road[];
}

const isWet = (t: number) => t === T.deep || t === T.water;

/** The level below which `share` of the ground lies. */
function levelOf(raw: Float32Array, share: number): number {
  return share <= 0 ? -0.01 : Float32Array.from(raw).sort()[Math.min(raw.length - 1, Math.floor(share * raw.length))];
}

/** A field with each sample the mean of those within `r` across and down, twice over. */
function blurred(f: Float32Array, { w, h }: Samples, r: number): Float32Array {
  const over = (from: Float32Array, at: (i: number, j: number, k: number) => number) => {
    const out = new Float32Array(from.length);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let s = 0; for (let k = -r; k <= r; k++) s += from[at(i, j, k)]; out[j * w + i] = s / (2 * r + 1); }
    return out;
  };
  let a = f;
  for (let pass = 0; pass < 2; pass++) a = over(over(a, (i, j, k) => j * w + Math.min(w - 1, Math.max(0, i + k))), (i, j, k) => Math.min(h - 1, Math.max(0, j + k)) * w + i);
  return a;
}

/** The seed's heights, 0 to 1. */
function heights(m: TerrainSpec, { w, h }: Samples): Float32Array {
  const g = m.gen, span = 4, cells = Math.max(2, Math.round((span * Math.max(m.cols, m.rows)) / g.feature));
  const waves = { w: w * span, h: h * span, cells, cellsY: Math.max(2, Math.round((cells * h) / w)), octaves: 5, gain: 0.35 + g.roughness * 0.25, seed: m.seed };
  const random = rng(m.seed), ox = Math.floor(random() * w * (span - 1)), oy = Math.floor(random() * h * (span - 1)), out = new Float32Array(w * h);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let v = noise(i + ox, j + oy, waves);
    if (g.land === 'island') v -= exact.pow(exact.hypot((i + 0.5) / w - 0.5, (j + 0.5) / h - 0.5) * 2, 2.2) * 0.55;
    out[j * w + i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v);
  }
  // the lowest sample, held in single precision, may lie a hair under `lo` and come out NaN; mending it would move the rivers of sheets already drawn
  return out.map(v => exact.pow((v - lo) / (hi - lo || 1), 1.7 - g.relief * 1.1));
}

/** The terrain of ground at a height above the water, by its wetness. */
function terrainOf(height: number, wet: number, kind: Kind): number {
  if (height < GROUND.sand) return wet > GROUND.marshShore ? T.marsh : T.sand;
  if (height > KIND[kind].snow) return T.snow;
  if (height > KIND[kind].rock) return T.rock;
  if (wet > GROUND.marsh && height < GROUND.marshHeight) return T.marsh;
  return wet < GROUND.desert ? T.desert : wet < GROUND.scrub ? T.scrub : wet < GROUND.grass ? T.grass : T.forest;
}

/** Terrain made calm to read: each sample takes what most round it are, `passes` times, and a patch smaller than `least` samples its longest neighbour's. */
function calmed(terrain: Uint8Array, { w, h }: Samples, passes: number, least: number): Uint8Array {
  let a = terrain;
  for (let p = 0; p < passes; p++) {
    const out = new Uint8Array(a.length), count = new Uint16Array(TERRAINS.length);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      count.fill(0);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) count[a[Math.min(h - 1, Math.max(0, j + dj)) * w + Math.min(w - 1, Math.max(0, i + di))]]++;
      const own = a[j * w + i];
      let most = own;
      for (let t = 0; t < count.length; t++) if (count[t] > count[most]) most = t;
      out[j * w + i] = count[most] >= 5 ? most : own;
    }
    a = out;
  }
  if (least <= 1) return a;
  const seen = new Uint8Array(a.length);
  for (let s = 0; s < a.length; s++) {
    if (seen[s]) continue;
    const own = a[s], patch = [s], border = new Map<number, number>();
    seen[s] = 1;
    for (const todo = [s]; todo.length;) {
      const n = todo.pop()!, i = n % w, j = (n - i) / w;
      for (const [x, y] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const o = y * w + x;
        if (a[o] !== own) border.set(a[o], (border.get(a[o]) ?? 0) + 1);
        else if (!seen[o]) { seen[o] = 1; todo.push(o); patch.push(o); }
      }
    }
    if (patch.length >= least || !border.size) continue;
    let into = own, most = 0;
    for (const [t, sides] of border) if (sides > most) { most = sides; into = t; }
    for (const n of patch) a[n] = into;
  }
  return a;
}

export function generate(m: TerrainSpec): Field {
  const kind = KIND[m.preset], res = kind.samples, f = { res, w: m.cols * res, h: m.rows * res }, { w, h } = f, N = w * h, g = m.gen;
  const raw = heights(m, f), level = levelOf(raw, g.sea), pulled = m.require.length ? pullGround(m, f, raw, level, kind.river / 2 + 0.6) : null;
  const water = Uint8Array.from(raw, v => (v < level ? 1 : 0)), height = raw.map(v => (v < level ? 0 : Math.min(1, (v - level) / (1 - level || 1))));

  // rivers run now, for they wet the land by them, to the water with what is painted; their mouths are fitted to the shore as drawn at the end
  const open = Uint8Array.from(water), wet = new Uint8Array(N);
  for (const { terrain, shape } of m.edits) for (const n of samplesIn(f, shape)) open[n] = isWet(T[terrain]) ? 1 : 0;
  const paths = m.require.filter((r): r is Asked<'path'> => r.kind === 'path');
  const courses: { pts: number[]; mouth: boolean; id?: string }[] = [
    ...riverCourses(g.rivers, m.seed, f, { raw, height, below: water, water: open, barred: pulled?.barred ?? null, wet }),
    ...paths.filter(r => r.path === 'stream').map(r => ({ pts: smoothed(curved(r.points), res), mouth: true, id: r.id })),
  ];
  const roads = paths.filter(r => r.path === 'road').map(r => ({ pts: smoothed(roadCourse(r.points, f, height, open), res), width: kind.road, id: r.id }));

  for (const { pts } of courses) for (const n of samplesBy(f, pts, Math.max(kind.river, 1 / res))) wet[n] = 1;
  const byWater = blurred(Float32Array.from(water, (v, n) => v || wet[n]), f, Math.max(1, Math.round(res * 1.5)));
  const waves = { w: w * 4, h: h * 4, cells: Math.max(2, Math.round((4 * Math.max(m.cols, m.rows)) / (g.feature * 1.4))), octaves: 3, seed: m.seed + 101 };
  const read = new Uint8Array(N);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const n = j * w + i;
    if (water[n]) { read[n] = raw[n] < level - deepBelow(level) ? T.deep : T.water; continue; }
    const wetness = Math.max(0, Math.min(1, 0.5 + (noise(i + w, j + h, waves) - 0.5) * WETNESS.noise + byWater[n] * WETNESS.water + (g.moisture - 0.5) * WETNESS.moisture - height[n] * WETNESS.height));
    read[n] = pulled?.rock?.[n] ? T.rock : terrainOf(height[n], pulled ? pulled.wetness(n, wetness) : wetness, m.preset);
  }
  const terrain = calmed(read, f, Math.ceil(g.simplify), Math.round(exact.pow(g.simplify * res * 0.55, 2)));
  for (const { terrain: t, shape } of m.edits) for (const n of samplesIn(f, shape)) terrain[n] = T[t];
  for (let n = 0; n < N; n++) if (isWet(terrain[n])) height[n] = 0;

  const clear = m.require.filter((r): r is Asked<'clear'> => r.kind === 'clear');
  const drawnWet = (x: number, y: number) => { const i = Math.floor(x * res), j = Math.floor(y * res); return i >= 0 && j >= 0 && i < w && j < h && isWet(terrain[j * w + i]); };
  const rivers = courses.map(({ pts, mouth, id }): River => {
    let fit = mouth ? toShore(pts, drawnWet) : null;
    // a stream keeps all the course asked of it, past a lake on its way; and no river is carried on into ground kept clear
    if (fit && (id !== undefined ? fit.length < pts.length : crosses(fit, clear))) fit = null;
    return { ...ribbon(fit ?? pts, kind.river, !!fit), ...(id !== undefined && { id }) };
  });
  return { ...f, height, terrain, rivers, roads };
}

/** Whether a line has a point in any of the areas. */
export const crosses = (pts: number[], areas: { area: Asked<'clear'>['area'] }[]): boolean => areas.some(({ area }) => { for (let i = 0; i < pts.length; i += 2) if (inArea(area, pts[i], pts[i + 1])) return true; return false; });

/** The terrains on a sheet, the most common first. */
export function terrainsOn(f: Field): Terrain[] {
  const count = new Array<number>(TERRAINS.length).fill(0);
  for (const t of f.terrain) count[t]++;
  return TERRAINS.filter(t => count[T[t]]).sort((a, b) => count[T[b]] - count[T[a]]);
}
