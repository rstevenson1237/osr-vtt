/** The ship a level's rooms stand in: its line, its planks, and the rooms that stand past its side. */
import * as exact from '../shared/exact.ts';
import { inPolygon } from '../shared/plane.ts';
import type { RoomGeom } from './floor.ts';
import { HULL } from './levers.ts';
import type { DungeonSpec, Side } from './spec.ts';

export interface HullGeom { bow: Side; ring: number[]; /** The rooms with a corner outside its line. */ outside: string[] }

/** The shortest ship that holds points: a pointed bow, straight sides and a stern drawn in to a flat transom, `HULL.clear` cells clear of them at the beam and half that at the ends. */
function shipRing(pts: number[], bow: Side): number[] {
  const STEPS = 16;   // points along each curved side
  // in the ship's own frame: s runs from stern to bow, t across
  const along = (x: number, y: number) => (bow === 'n' ? -y : bow === 's' ? y : bow === 'e' ? x : -x), across = (x: number, y: number) => (bow === 'n' || bow === 's' ? x : y);
  const back = (s: number, t: number): [number, number] => (bow === 'n' ? [t, -s] : bow === 's' ? [t, s] : bow === 'e' ? [s, t] : [-s, t]);
  const ps = Array.from({ length: pts.length / 2 }, (_, i) => ({ s: along(pts[2 * i], pts[2 * i + 1]), t: across(pts[2 * i], pts[2 * i + 1]) }));
  const t0 = Math.min(...ps.map(p => p.t)), t1 = Math.max(...ps.map(p => p.t)), mid = (t0 + t1) / 2, half = (t1 - t0) / 2 + HULL.clear, pad = HULL.clear / 2;
  const bowL = 2 * half * HULL.bow, sternL = 2 * half * HULL.stern;
  // the bow's curve starts where every point still has its room; the stern's, the same from the other end
  let from = -Infinity, to = Infinity;
  for (const p of ps) {
    const need = Math.min(1, (Math.abs(p.t - mid) + pad) / half);
    from = Math.max(from, p.s + pad - bowL * exact.pow(1 - need, 1 / HULL.curve));
    to = Math.min(to, p.s - pad + sternL * Math.min(1, Math.sqrt((1 - need) / (1 - HULL.transom))));
  }
  // a short, wide deck: the bow's curve starts where the stern's ends
  from = Math.max(from, to);
  const side: [number, number][] = [];
  for (let i = STEPS; i >= 0; i--) side.push([to - (sternL * i) / STEPS, half * (1 - (1 - HULL.transom) * exact.pow(i / STEPS, 2))]);
  for (let i = from - to > 1e-9 ? 0 : 1; i <= STEPS; i++) side.push([from + (bowL * i) / STEPS, half * (1 - exact.pow(i / STEPS, HULL.curve))]);
  const other = side.slice(0, -1).reverse().map(([s, w]) => back(s, mid - w));
  return [...side.map(([s, w]) => back(s, mid + w)), ...other].flat();
}

export function layoutHulls(spec: DungeonSpec, { rooms }: { rooms: RoomGeom[] }): HullGeom[] {
  return (rooms.length ? spec.hulls ?? [] : []).map(({ bow }) => {
    const ring = shipRing(rooms.flatMap(g => g.outline), bow);
    // a corner on the line is inside: it is tried a hair toward the room's middle
    const inside = (g: RoomGeom) => g.outline.every((v, i) => i % 2 === 1 || inPolygon(ring, v + (g.cx - v) * 0.02, g.outline[i + 1] + (g.cy - g.outline[i + 1]) * 0.02));
    return { bow, ring, outside: rooms.filter(g => !inside(g)).map(g => g.room.id) };
  });
}

/** The planks' seams as segments `[x0, y0, x1, y1]`, every `HULL.plank` cells across the ship and cut to its outline. */
export function hullSeams(h: HullGeom): [number, number, number, number][] {
  const step = HULL.plank, upright = h.bow === 'n' || h.bow === 's', n = h.ring.length / 2, out: [number, number, number, number][] = [];
  const at = (i: number): [number, number] => { const x = h.ring[2 * (i % n)], y = h.ring[2 * (i % n) + 1]; return upright ? [x, y] : [y, x]; };
  const across = Array.from({ length: n }, (_, i) => at(i)[0]), end = Math.max(...across);
  for (let p = (Math.floor(Math.min(...across) / step) + 1) * step; p < end - 1e-9; p += step) {
    const cuts: number[] = [];
    for (let i = 0; i < n; i++) { const [a, c] = at(i), [b, d] = at(i + 1); if (a <= p !== b <= p) cuts.push(c + ((p - a) / (b - a)) * (d - c)); }
    cuts.sort((q, r) => q - r);
    for (let i = 0; i + 1 < cuts.length; i += 2) out.push(upright ? [p, cuts[i], p, cuts[i + 1]] : [cuts[i], p, cuts[i + 1], p]);
  }
  return out;
}
