/** A terrain sheet's levers, from `levers.kdl`. */
import { levers } from '../shared/levers.ts';

export const TERRAINS = ['deep', 'water', 'marsh', 'sand', 'desert', 'grass', 'scrub', 'forest', 'rock', 'snow'] as const;
export type Terrain = (typeof TERRAINS)[number];
/** Each terrain by its place in the list, as a field holds it. */
export const T = Object.fromEntries(TERRAINS.map((t, i) => [t, i])) as Record<Terrain, number>;
export const isWater = (t: Terrain): boolean => t === 'water' || t === 'deep';

export const KINDS = ['regional', 'local'] as const;
export type Kind = (typeof KINDS)[number];
/** Land that runs off every edge of the sheet, or that falls to the sea towards them. */
export const LANDS = ['inland', 'island'] as const;
/** The feet in each unit a sheet may be measured in. */
export const FEET: Record<string, number> = { ft: 1, yd: 3, mi: 5280 };

export interface Gen { land: (typeof LANDS)[number]; sea: number; moisture: number; roughness: number; relief: number; rivers: number; simplify: number; feature: number }
export interface Topo { maxElevation: number; interval: number; majorEvery: number; unit: string }

const L = levers('terrain/levers.kdl');
export const KIND = L.by('kind', KINDS, l => ({ ...l.numberOf(['samples', 'river', 'road', 'rock', 'snow']), compass: l.text('compass') === 'yes' }));
export const GEN: Record<Kind, Gen> = L.by('gen', KINDS, l => ({ land: l.text('land') as Gen['land'], ...l.numberOf(['sea', 'moisture', 'roughness', 'relief', 'rivers', 'simplify', 'feature']) }));
export const TOPO: Record<Kind, Topo> = L.by('topo', KINDS, l => ({ maxElevation: l.number('highest'), interval: l.number('interval'), majorEvery: l.number('major-every'), unit: l.text('unit') }));

const ground = L.one('ground');
export const GROUND = { ...ground.numberOf(['sand', 'marsh', 'desert', 'scrub', 'grass']), marshShore: ground.number('marsh-shore'), marshHeight: ground.number('marsh-height') };
export const WETNESS = L.one('wetness').numberOf(['noise', 'water', 'moisture', 'height']);

export type Band = [number, number];
const UNDER_ROCK = L.one('under-rock').number(), PULL_ROCK = L.by('pull-rock', KINDS, l => l.numberOf(['low', 'high']));
const PULL = L.by('pull', ['forest', 'grass', 'scrub', 'desert', 'marsh', 'sand', 'snow'] as const, l => l.numbers());
/** The heights and the wetness a requirement for a terrain pulls ground towards; none for water, which has the sheet's own level. */
export function pullOf(t: Terrain, kind: Kind): { height?: Band; wet?: Band } {
  if (t === 'water' || t === 'deep') return {};
  const { low, high = KIND[kind].rock - UNDER_ROCK, dry, wet } = t === 'rock' ? { ...PULL_ROCK[kind], dry: undefined, wet: undefined } : PULL[t] as Record<string, number | undefined> & { low: number };
  return { height: [low, high], ...(dry !== undefined && wet !== undefined && { wet: [dry, wet] }) };
}
export const EDGE = L.one('edge').numberOf(['wet', 'lead', 'land', 'ramp']);
export const VALLEY = L.one('valley').numberOf(['share', 'most']);
export const ROAD_COST = L.one('road-cost').numberOf(['climb', 'water']);
export const RIVER = L.one('river').numberOf(['source', 'flare', 'reach']);
export const SHARE = L.one('share').number(), TOLERANCE = L.one('tolerance').number();
export const SLOPE = L.one('slope').numberOf(['flat', 'gentle', 'steep']);
export const PROMINENCE = L.one('prominence').number();
