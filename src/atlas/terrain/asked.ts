/**
 * The ground pulled towards what a sheet requires of it, before its terrains are read. Nothing is painted: a requirement moves the heights
 * and the wetness its terrain is known by, in full inside its area and fading over its blend outside, so contours follow the ground and a
 * forest ends where its wet ground does.
 */
import * as exact from '../shared/exact.ts';
import { noise } from '../shared/noise.ts';
import { distanceTo, samplesIn, type Samples } from './areas.ts';
import { EDGE, pullOf, VALLEY, type Band, type Terrain } from './levers.ts';
import type { Area, Asked, TerrainSpec } from './spec.ts';
import { curved } from './ways.ts';

/** Terrains known by their wetness: their edges wander both ways across the outline. The rest are known by height. */
const BY_WETNESS: Terrain[] = ['forest', 'grass', 'scrub', 'desert', 'marsh'];

/** Ground this far under the water's level is deep. */
export const deepBelow = (level: number): number => Math.max(0.08, level * 0.35);

/**
 * How strongly a requirement is felt at each sample: 1 in its area, falling to 0 at `blend` outside it. The edge of a terrain wanders on
 * noise so that it does not follow the outline; a height's does not, for noise in it would show in its contours.
 */
function felt(m: TerrainSpec, f: Samples, area: Area, blend: number, edge: 'wet' | 'land' | 'smooth'): Float32Array {
  const out = new Float32Array(f.w * f.h);
  if (!(blend > 0)) { for (const n of samplesIn(f, area)) out[n] = 1; return out; }
  const away = distanceTo(f, area, blend), within = edge === 'wet' ? distanceTo(f, area, blend, true) : null, core = within ? within.reduce((a, b) => Math.max(a, b), 0) : 0;
  const lead = within ? Math.min(blend * EDGE.lead, core * EDGE.lead) : 0, wander = within ? Math.min(blend * EDGE.wet, core * EDGE.wet) : blend * EDGE.land, ramp = blend * EDGE.ramp;
  const wave = (scale: number, seed: number) => { const cells = (side: number) => Math.max(2, Math.round((4 * side) / (m.gen.feature * scale))); return { w: f.w * 4, h: f.h * 4, cells: cells(m.cols), cellsY: cells(m.rows), octaves: 2, seed: m.seed + seed }; };
  // two short waves make a wet edge ragged, one wide one bends the edge of land
  const waves = { wet: [wave(0.26, 303), wave(0.11, 509)], land: [wave(1, 709)], smooth: [] }[edge];
  for (let n = 0; n < out.length; n++) {
    const d = away[n], deep = within ? within[n] : 0;
    if (d >= blend) continue;
    if (d <= 0 && (!within || deep >= lead + wander)) { out[n] = 1; continue; }
    const i = n % f.w, j = (n - i) / f.w, past = d > 0 ? d : -deep;
    const swing = waves.length ? Math.max(-1, Math.min(1, (waves.reduce((sum, o) => sum + noise(i + f.w, j + f.h, o), 0) - waves.length / 2) * (within ? 2.6 : 3))) : 0;
    const s = Math.max(0, past + lead + swing * (within ? wander : wander * Math.min(1, past / ramp))) / (blend + lead);
    out[n] = s >= 1 ? 0 : exact.pow(1 - s, 3);
  }
  return out;
}

/** A stream's valley cut into the ground: its bed never climbs, and its sides rise to the old ground. */
function cutValley(points: number[], raw: Float32Array, f: Samples, level: number, reach: number): void {
  const p = curved(points), steps: [number, number][] = [];
  for (let i = 0; i < p.length - 2; i += 2) {
    const k = Math.max(1, Math.ceil(exact.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) * f.res));
    for (let s = 0; s < k; s++) steps.push([p[i] + ((p[i + 2] - p[i]) * s) / k, p[i + 1] + ((p[i + 3] - p[i + 1]) * s) / k]);
  }
  steps.push([p[p.length - 2], p[p.length - 1]]);
  const column = (x: number) => Math.min(f.w - 1, Math.max(0, Math.floor(x * f.res))), row = (y: number) => Math.min(f.h - 1, Math.max(0, Math.floor(y * f.res)));
  const bed = steps.map(([x, y]) => raw[row(y) * f.w + column(x)]), least = Math.max(level + 0.004, 0), win = f.res;
  for (let i = 1; i < bed.length; i++) bed[i] = Math.min(bed[i], bed[i - 1]);
  // smoothed over a square to either side, and kept above the water, so that it stays a stream and does not become a lake
  const smooth = bed.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - win); k <= Math.min(bed.length - 1, i + win); k++) { s += bed[k]; c++; } return Math.max(least, s / c); });
  const near = new Float32Array(raw.length).fill(reach), floor = new Float32Array(raw.length);
  steps.forEach(([sx, sy], k) => {
    for (let j = Math.max(0, Math.floor((sy - reach) * f.res)); j <= Math.min(f.h - 1, Math.ceil((sy + reach) * f.res)); j++)
      for (let i = Math.max(0, Math.floor((sx - reach) * f.res)); i <= Math.min(f.w - 1, Math.ceil((sx + reach) * f.res)); i++) {
        const d = exact.hypot((i + 0.5) / f.res - sx, (j + 0.5) / f.res - sy), n = j * f.w + i;
        if (d < near[n]) { near[n] = d; floor[n] = smooth[k]; }
      }
  });
  for (let n = 0; n < raw.length; n++) if (near[n] < reach) raw[n] += (Math.min(raw[n], floor[n]) - raw[n]) * (0.5 + 0.5 * exact.cos((near[n] / reach) * Math.PI));
}

const intersect = (a: Band, b: Band): Band | null => { const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]); return lo <= hi ? [lo, hi] : null; };

/** The share of the samples one requirement holds in full that another does too. */
function heldBy(a: Float32Array, b: Float32Array): number {
  let both = 0, all = 0;
  for (let n = 0; n < a.length; n++) if (a[n] === 1) { all++; if (b[n] === 1) both++; }
  return all ? both / all : 0;
}

export interface Pulled {
  /** The wetness of sample `n`, from what it was without the requirements. */
  wetness(n: number, was: number): number;
  /** Samples no river of the seed's may enter. */
  barred: Uint8Array | null;
  /** Samples that are rock at any height: rock required where a height is held below where rock begins, as a reef is. */
  rock: Uint8Array | null;
}

/**
 * Pulls `raw`, the ground's heights with the water at `level`, to the requirements: the streams' valleys, then the terrains, then the heights,
 * a later one over an earlier. Where a terrain and a height hold the same ground each keeps to the part of its band the other allows; where
 * the bands do not meet the height wins, and `check` says which requirement went unmet. `margin` is kept between a river and clear ground.
 */
export function pullGround(m: TerrainSpec, f: Samples, raw: Float32Array, level: number, margin: number): Pulled {
  const of = <K extends Asked<'terrain' | 'height' | 'path' | 'clear'>['kind']>(kind: K) => m.require.filter((r): r is Asked<K> => r.kind === kind);
  const top = m.topo.maxElevation, base = Float32Array.from(raw, v => Math.max(0, Math.min(1, v))), toRaw = (e: number) => level + e * (1 - level);
  const blendOf = (r: { blend?: number }) => r.blend ?? m.gen.feature;

  for (const r of of('path')) if (r.path === 'stream') cutValley(r.points, raw, f, level, Math.min(m.gen.feature * VALLEY.share, VALLEY.most));

  /** Each sample to its place in the band from `lo` to `hi`, as `place` (0 to 1) gives it. */
  const pull = (weight: Float32Array, [lo, hi]: Band, place = base) => { for (let n = 0; n < raw.length; n++) if (weight[n] > 0) raw[n] += (lo + (hi - lo) * place[n] - raw[n]) * weight[n]; };
  const heights = of('height').map(r => ({ r, weight: felt(m, f, r.area, blendOf(r), 'smooth'), band: [Math.max(r.low / top, 0.002), Math.min(r.high / top, 1)] as Band }));
  const terrains = of('terrain').map(r => ({ r, weight: felt(m, f, r.area, blendOf(r), BY_WETNESS.includes(r.terrain) ? 'wet' : 'land'), pull: pullOf(r.terrain, m.preset) }));
  const wet = terrains.flatMap(({ weight, pull: { wet: band } }) => (band ? [{ weight, band }] : []));

  const land = terrains.flatMap(({ r, weight, pull: { height } }) => {
    if (!height) {
      const deep = deepBelow(level), lo = r.terrain === 'deep' ? 0 : level - deep * 0.9, hi = r.terrain === 'deep' ? level - deep * 1.15 : level - 0.004;
      pull(weight, hi > lo ? [lo, hi] : [hi - deep * 0.5, hi]);   // with little or no sea, deep water lies below the lowest ground there is
      return [];
    }
    let band = height;
    for (const h of heights) {
      const was = h.band;
      if (heldBy(h.weight, weight) > 0.5) h.band = intersect(was, height) ?? was;
      if (heldBy(weight, h.weight) > 0.5) band = intersect(band, was) ?? was;
    }
    return [{ weight, band }];
  });
  for (const { weight, band } of land) pull(weight, [toRaw(band[0]), toRaw(band[1])]);
  for (const { r, weight, band } of heights) {
    // the ground rises with depth into the area, and the noise only roughens it, so the contours follow the area's shape
    const depth = distanceTo(f, r.area, Math.min(Math.max(blendOf(r), 1) * 4, 80), true), core = depth.reduce((a, b) => Math.max(a, b), 0);
    pull(weight, [toRaw(band[0]), toRaw(band[1])], core > 0 ? base.map((b, n) => Math.min(1, 0.7 * (depth[n] / core) + 0.3 * b)) : base);
  }

  let rock: Uint8Array | null = null;
  for (const t of terrains) if (t.r.terrain === 'rock') for (const h of heights) {
    if (h.band[1] >= t.pull.height![0] || !(heldBy(t.weight, h.weight) > 0.5 || heldBy(h.weight, t.weight) > 0.5)) continue;
    rock ??= new Uint8Array(raw.length);
    // its area, and the skirt of new land round it where it rises from the sea
    for (let n = 0; n < raw.length; n++) if (h.weight[n] > 0 && (t.weight[n] > 0.5 || (t.weight[n] > 0 && base[n] < level))) rock[n] = 1;
  }

  let barred: Uint8Array | null = null;
  for (const { area } of of('clear')) {
    barred ??= new Uint8Array(raw.length);
    distanceTo(f, area, margin + 0.01).forEach((d, n) => { if (d <= margin) barred![n] = 1; });
  }
  return { barred, rock, wetness(n, was) { let v = was; for (const { weight, band } of wet) if (weight[n] > 0) v += (band[0] + (band[1] - band[0]) * Math.max(0, Math.min(1, v)) - v) * weight[n]; return v; } };
}
