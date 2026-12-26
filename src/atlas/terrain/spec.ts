/**
 * A terrain sheet's file: the ground its seed makes, what that ground must be, and the marks on it.
 *
 * Coordinates are squares (x right, y down), `scale.perCell` units each; heights are in `topo.unit` above the water.
 */
import { above, flag, held, id, list, num, oneOf, pairs, record, text, twice, whole, type Issue, type Shape } from '../shared/shape.ts';
import { FEET, GEN, KIND, KINDS, LANDS, TERRAINS, TOPO, type Gen, type Kind, type Terrain, type Topo } from './levers.ts';
import { SYMBOLS } from './look.ts';

/** A disc (its middle and radius), or an outline. */
export type Area = { circle: [number, number, number] } | { poly: number[] };

/** What the ground must be. The pull of one fades over `blend` squares round its area: unset, the sheet's `gen.feature`. */
export type Requirement = { id: string; blend?: number } & (
  /** `share` (0 to 1) of the area is `terrain`. */
  | { kind: 'terrain'; area: Area; terrain: Terrain; share: number }
  /** `share` of the area stands from `low` to `high`. */
  | { kind: 'height'; area: Area; low: number; high: number; share?: number }
  /** A stream or road runs by way of `points`, each within `tolerance` squares of it. A stream cuts a valley and runs on to water near its end. */
  | { kind: 'path'; path: 'stream' | 'road'; points: number[]; tolerance?: number }
  /** No river the seed makes crosses the area. */
  | { kind: 'clear'; area: Area }
);
export type Asked<K extends Requirement['kind']> = Extract<Requirement, { kind: K }>;

export interface Label { text: string; x: number; y: number; kind: 'region' | 'place' }
export interface Symbol { kind: string; x: number; y: number }

export interface TerrainSpec {
  cols: number;
  rows: number;
  seed: number;
  /** Country, by the mile, or a stretch of it, by the yard. */
  preset: Kind;
  gen: Gen;
  topo: Topo;
  /** Lines every `size` squares; or hexes, `size` squares across, each drawn as the icon nearest its ground, its woods jungle where so said. */
  grid: { type: 'square' | 'hex'; size: number; woods?: 'jungle' };
  scale: { perCell: number; unit: string };
  compass: boolean;
  /** Ground laid over what the seed made, in order. */
  edits: { op: 'paint'; terrain: Terrain; shape: Area }[];
  require: Requirement[];
  overlay: { labels: Label[]; symbols: Symbol[] };
}

const MAX_SIDE = 200, MOST_CONTOURS = 60;

const terrain = oneOf(TERRAINS), length = above(0), share: Shape = (v, at, faults) => { above(0)(v, at, faults); num(0, 1)(v, at, faults); };
const area: Shape = (v, at, faults) => {
  if (v && typeof v === 'object' && 'poly' in v) record({ poly: pairs(3) })(v, at, faults);
  else record({ circle: (c, path, out) => { if (!Array.isArray(c) || c.length !== 3 || !c.every(n => Number.isFinite(n)) || c[2] <= 0) out.push({ path, message: '[x, y, radius]' }); } })(v, at, faults);
};
const REQUIRED: Record<Requirement['kind'], Shape> = {
  terrain: record({ id, area, terrain, share }, { blend: num(0) }),
  height: record({ id, area, low: num(0), high: num(0) }, { blend: num(0), share }),
  path: record({ id, path: oneOf(['stream', 'road']), points: pairs(2) }, { tolerance: length }),
  clear: record({ id, area }),
};
const SHAPE: Shape = record({
  cols: whole(4, MAX_SIDE), rows: whole(4, MAX_SIDE), seed: num(), preset: oneOf(KINDS),
  gen: record({ land: oneOf(LANDS), sea: num(0, 0.9), moisture: num(0, 1), roughness: num(0, 1), relief: num(0, 1), rivers: whole(0, 20), simplify: num(0, 6), feature: num(2, 60) }),
  topo: record({ maxElevation: length, interval: length, majorEvery: whole(1, MOST_CONTOURS), unit: oneOf(Object.keys(FEET)) }),
  grid: record({ type: oneOf(['square', 'hex']), size: num(0.25) }, { woods: oneOf(['jungle']) }),
  scale: record({ perCell: length, unit: oneOf(Object.keys(FEET)) }), compass: flag,
  edits: list(record({ op: oneOf(['paint']), terrain, shape: area })),
  require: list((v, at, faults) => { const kind = (v as Requirement | null)?.kind; if (kind && Object.hasOwn(REQUIRED, kind)) REQUIRED[kind](v, at, faults); else oneOf(Object.keys(REQUIRED))(kind, `${at}.kind`, faults); }),
  overlay: record({ labels: list(record({ text, x: num(), y: num(), kind: oneOf(['region', 'place']) })), symbols: list(record({ kind: oneOf(Object.keys(SYMBOLS)), x: num(), y: num() })) }),
});

/** A sheet's file with what it leaves out filled from its kind's levers. */
function filled(raw: unknown): TerrainSpec {
  const m = (raw ?? {}) as Partial<TerrainSpec>, kind: Kind = m.preset && KINDS.includes(m.preset) ? m.preset : 'regional';
  return { edits: [], require: [], compass: KIND[kind].compass, ...m, gen: { ...GEN[kind], ...m.gen }, topo: { ...TOPO[kind], ...m.topo }, overlay: { labels: [], symbols: [], ...m.overlay } } as TerrainSpec;
}

/** What is wrong with a sheet's file, each fault with its path; none when it holds. */
export function terrainFaults(raw: unknown): Issue[] {
  const m = filled(raw), faults: Issue[] = [], { maxElevation: top, interval } = m.topo;
  SHAPE(m, '', faults);
  if (faults.length) return faults;
  const add = (path: string, message: string) => faults.push({ path, message });
  if (interval > top || top / interval > MOST_CONTOURS) add('topo.interval', `from 1 to ${MOST_CONTOURS} contours up to maxElevation (${top})`);
  m.require.forEach((r, i) => {
    if (r.kind === 'terrain' && r.terrain === 'snow' && KIND[m.preset].snow >= 1) add(`require[${i}].terrain`, `no snow falls on a ${m.preset} sheet`);
    if (r.kind === 'height' && r.high <= r.low) add(`require[${i}].high`, 'above low');
    if (r.kind === 'height' && r.high > top) add(`require[${i}].high`, `at most topo.maxElevation (${top})`);
  });
  return [...faults, ...twice(m.require, 'require')];
}

export const parseTerrain = (raw: unknown): TerrainSpec => held('terrain sheet', filled(raw), terrainFaults(raw));
