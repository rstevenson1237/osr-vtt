/** A corridor's centre line, where it leaves each end, and a natural passage's rough walls. */
import { rng } from '../shared/rng.ts';
import { chaikin } from '../shared/trace.ts';
import * as exact from '../shared/exact.ts';
import { edges, inPolygon, nearestOnLine, onOutline, reversed, segmentDistance, type P } from '../shared/plane.ts';
import type { RoomGeom } from './floor.ts';
import { NATURAL } from './levers.ts';
import type { Corridor } from './spec.ts';

/** Where a corridor leaves an end, and the way out there in degrees. */
export interface EndGeom { x: number; y: number; angle: number }
/** A corridor's centre line and, for a natural passage, the outline of its floor. */
export interface CorridorGeom { pts: number[]; width: number; ends: [EndGeom, EndGeom]; outline?: number[] }

/** A path with repeated points and straight-through middle points taken out. */
function tidy(pts: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const n = out.length;
    if (n && Math.abs(out[n - 2] - pts[i]) < 1e-9 && Math.abs(out[n - 1] - pts[i + 1]) < 1e-9) continue;
    if (n >= 4) {
      const ax = out[n - 4], ay = out[n - 3], bx = out[n - 2], by = out[n - 1];
      if (Math.abs((bx - ax) * (pts[i + 1] - ay) - (by - ay) * (pts[i] - ax)) < 1e-9 && (bx - ax) * (pts[i] - bx) + (by - ay) * (pts[i + 1] - by) >= 0) { out[n - 2] = pts[i]; out[n - 1] = pts[i + 1]; continue; }
    }
    out.push(pts[i], pts[i + 1]);
  }
  return out;
}

/** The way out of a room at a point on its wall, in degrees: square to the wall there. */
function wallNormal({ room: r, outline: p }: RoomGeom, x: number, y: number): number {
  let nx = 1, ny = 0;
  if (r.shape === 'circle') { const a = r.w / 2, b = r.h / 2; nx = (x - (r.x + a)) / (a * a); ny = (y - (r.y + b)) / (b * b); }
  else {
    let best = Infinity;
    for (const [a, b] of edges(p)) {
      const d = segmentDistance(x, y, a, b);
      if (d < best - 1e-9) { best = d; nx = b[1] - a[1]; ny = -(b[0] - a[0]); }
    }
    const L = exact.hypot(nx, ny) || 1;
    nx /= L; ny /= L;
    if (inPolygon(p, x + nx * 0.01, y + ny * 0.01)) { nx = -nx; ny = -ny; }
  }
  const a = (exact.atan2(ny, nx) * 180) / Math.PI;
  return Math.abs(a) < 1e-9 ? 0 : a;
}

/** A corridor laid out: `lineOf` gives the centre line of one it joins. */
export function corridorGeom(c: Corridor, roomOf: (id: string) => RoomGeom, lineOf: (id: string) => number[]): CorridorGeom {
  const start = (e: Corridor['from']): P => {
    if ('at' in e) return e.at;
    if ('room' in e) return onOutline(roomOf(e.room).outline, ...e.port);
    const j = nearestOnLine(lineOf(e.corridor), ...e.near);
    return [j.x, j.y];
  };
  const pts = tidy([...start(c.from), ...c.via, ...start(c.to)]);
  // a bend a hair off a port would leave a run too short to point anywhere at that end
  const close = (i: number, j: number) => pts.length > 4 && exact.hypot(pts[i] - pts[j], pts[i + 1] - pts[j + 1]) < 0.05;
  if ('room' in c.from && close(2, 0)) pts.splice(2, 2);
  if ('room' in c.to && close(pts.length - 4, pts.length - 2)) pts.splice(-4, 2);
  const ends = ([[c.from, pts], [c.to, reversed(pts)]] as const).map(([e, [x, y, x1, y1]]) =>
    ({ x, y, angle: 'room' in e ? wallNormal(roomOf(e.room), x, y) : (exact.atan2(y - y1, x - x1) * 180) / Math.PI })) as [EndGeom, EndGeom];
  return { pts, width: c.width, ends };
}

/**
 * The floor of a natural passage: a band round its centre line whose two walls wander on their own. `free` says how far a wall may
 * stand from the line, from a point along a direction, so that it does not wander into the floor beside it.
 */
export function naturalOutline(pts: number[], width: number, seed: number, free: (x: number, y: number, dx: number, dy: number) => number): number[] {
  const rand = rng(seed), phase = Array.from({ length: 6 }, () => rand() * Math.PI * 2);
  // samples along the line, every half cell
  const s: { x: number; y: number; at: number }[] = [];
  let at = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const len = exact.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]), n = Math.max(1, Math.ceil(len / 0.5));
    for (let k = i ? 1 : 0; k <= n; k++) s.push({ x: pts[i] + ((pts[i + 2] - pts[i]) * k) / n, y: pts[i + 1] + ((pts[i + 3] - pts[i + 1]) * k) / n, at: at + (len * k) / n });
    at += len;
  }
  const wall = (a: number, p: number, q: number, r: number) => Math.max(NATURAL.least, 0.5 + NATURAL.long * exact.sin(a * 0.9 + p) + NATURAL.middling * exact.sin(a * 2.1 + q) + NATURAL.short * exact.sin(a * 4.3 + r));
  // the least room a wall has along the two stretches either side of sample i, for the rounding draws on the samples beside it
  const RAYS = 4;
  const least = (i: number, side: 1 | -1, nx: number, ny: number): number => {
    let most = i > 0 && i < s.length - 1 ? free(s[i].x, s[i].y, side * nx, side * ny) : Infinity;
    for (const j of [i - 2, i - 1, i, i + 1]) {
      const a = s[j], b = s[j + 1];
      if (!a || !b) continue;
      const tx = b.x - a.x, ty = b.y - a.y, L = exact.hypot(tx, ty);
      if (L < 1e-9) continue;
      for (let k = 0; k < RAYS; k++) { const t = (k + 0.5) / RAYS; most = Math.min(most, free(a.x + tx * t, a.y + ty * t, (-ty / L) * side, (tx / L) * side)); }
    }
    return most;
  };
  const left: number[] = [], right: number[] = [];
  s.forEach((c, i) => {
    const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)], tx = b.x - a.x, ty = b.y - a.y, L = exact.hypot(tx, ty) || 1, nx = -ty / L, ny = tx / L;
    // the walls stay true at the two ends, where the passage meets a room or a door
    const ease = Math.min(1, c.at / 1.5, (at - c.at) / 1.5);
    const reach = (p: number, q: number, r: number, side: 1 | -1) => Math.min(width * (0.5 + (wall(c.at, p, q, r) - 0.5) * ease), least(i, side, nx, ny));
    const l = reach(phase[0], phase[1], phase[2], 1), r = reach(phase[3], phase[4], phase[5], -1);
    left.push(c.x + nx * l, c.y + ny * l);
    right.unshift(c.x - nx * r, c.y - ny * r);
  });
  return chaikin({ pts: [...left, ...right], closed: true }, 2).pts;
}
