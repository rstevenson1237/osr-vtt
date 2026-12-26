/**
 * The floor as it is drawn: which room or corridor owns a point, and where two floors touch. A built corridor's floor is its
 * centre line stroked to its width, square at the ends and mitred at the bends; a natural passage's is its outline.
 */
import * as exact from '../shared/exact.ts';
import { extent, inPolygon, sharedEdges, type P } from '../shared/plane.ts';
import type { CorridorGeom } from './corridors.ts';
import type { Room } from './spec.ts';

export interface RoomGeom { room: Room; outline: number[]; /** Where its name stands. */ cx: number; cy: number }
export interface Floors { rooms: RoomGeom[]; corridors: CorridorGeom[] }
/** A room or a corridor, by its index. */
export type Owner = { room: number } | { corridor: number };

/** The longest a mitred bend's point reaches past its corner, in half widths, before the bend is cut square (SVG's default). */
const MITRE_LIMIT = 4;

/** A built corridor's floor as convex polygons: a rectangle for each run, reaching half a width past the line's two ends, and a mitred piece on the outer side of each bend. */
function bandPieces(pts: number[], width: number): number[][] {
  const h = width / 2, runs: { ax: number; ay: number; bx: number; by: number; ux: number; uy: number }[] = [];
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const [ax, ay, bx, by] = pts.slice(i, i + 4), L = exact.hypot(bx - ax, by - ay);
    if (L >= 1e-9) runs.push({ ax, ay, bx, by, ux: (bx - ax) / L, uy: (by - ay) / L });
  }
  const out: number[][] = [];
  runs.forEach(({ ax, ay, bx, by, ux, uy }, i) => {
    const nx = -uy * h, ny = ux * h, back = i === 0 ? h : 0, on = i === runs.length - 1 ? h : 0;
    const x0 = ax - ux * back, y0 = ay - uy * back, x1 = bx + ux * on, y1 = by + uy * on;
    out.push([x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny]);
    const next = runs[i + 1];
    if (!next) return;
    const turn = ux * next.uy - uy * next.ux, along = ux * next.ux + uy * next.uy;
    if (Math.abs(turn) < 1e-9) return;
    // the outer side of the bend, where the two runs' corners stand apart
    const side = turn > 0 ? -1 : 1, p: P = [bx + side * nx, by + side * ny], q: P = [bx - side * next.uy * h, by + side * next.ux * h];
    // the mitre's point lies on the bisector, h / cos(half the turn) from the corner
    const cosHalf = Math.sqrt((1 + along) / 2), reach = 1 / (1 + along);
    const tip = cosHalf * MITRE_LIMIT >= 1 ? [bx + (p[0] - bx + q[0] - bx) * reach, by + (p[1] - by + q[1] - by) * reach] : [];
    out.push([bx, by, ...p, ...tip, ...q]);
  });
  return out;
}

/** Whether (x, y) is in a convex polygon, or on its edge. */
function inConvex(p: number[], x: number, y: number): boolean {
  let side = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const dx = p[i] - p[j], dy = p[i + 1] - p[j + 1], off = (dx * (y - p[j + 1]) - dy * (x - p[j])) / (exact.hypot(dx, dy) || 1);
    if (Math.abs(off) <= 1e-9) continue;
    if (side && Math.sign(off) !== side) return false;
    side = Math.sign(off);
  }
  return true;
}

const PIECES = new WeakMap<number[], number[][]>();
/** The pieces of a centre line's floor, kept: a floor is asked about point by point. */
function piecesOf(pts: number[], width: number): number[][] {
  const pieces = PIECES.get(pts) ?? bandPieces(pts, width);
  PIECES.set(pts, pieces);
  return pieces;
}
/** Whether (x, y) is on the floor of a built corridor along `pts`. */
export const inBand = (pts: number[], width: number, x: number, y: number): boolean => piecesOf(pts, width).some(p => inConvex(p, x, y));
/** A corridor's floor as polygons. */
export const corridorPieces = (c: CorridorGeom): number[][] => (c.outline ? [c.outline] : piecesOf(c.pts, c.width));

/** Every room, then every corridor, whose floor holds (x, y). */
export function ownersAt(l: Floors, x: number, y: number): Owner[] {
  const out: Owner[] = [];
  l.rooms.forEach((g, i) => { if (inPolygon(g.outline, x, y)) out.push({ room: i }); });
  l.corridors.forEach((c, i) => { if (c.outline ? inPolygon(c.outline, x, y) : inBand(c.pts, c.width, x, y)) out.push({ corridor: i }); });
  return out;
}

/** How far a ray from (x, y) along the unit direction (dx, dy) runs before it is on one of `polys`: 0 when it starts on one, Infinity when it meets none. */
function rayTo(polys: number[][], x: number, y: number, dx: number, dy: number): number {
  let best = Infinity;
  for (const p of polys) {
    if (inPolygon(p, x, y)) return 0;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const ex = p[i] - p[j], ey = p[i + 1] - p[j + 1], det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-12) continue;
      const qx = p[j] - x, qy = p[j + 1] - y, t = (qx * ey - qy * ex) / det, u = (qx * dy - qy * dx) / det;
      if (t >= 0 && u >= 0 && u <= 1) best = Math.min(best, t);
    }
  }
  return best;
}

/**
 * How far natural passage `index` may wander from its centre line, from (x, y) along the unit direction (dx, dy), and leave a wall
 * `wall` thick between its floor and every other. A floor it would meet at its plain width it is meant to meet, and nothing
 * holds it back there. Passages are outlined in order: one that comes later is still at its plain width, so the rock between
 * the two is shared evenly.
 */
export function wanderRoom(l: Floors, index: number, natural: (index: number) => boolean, wall: number): (x: number, y: number, dx: number, dy: number) => number {
  const own = l.corridors[index], h = own.width / 2;
  const floors = l.rooms.map(g => ({ plain: [g.outline], drawn: [g.outline], later: false }));
  l.corridors.forEach((c, i) => { if (i !== index) floors.push({ plain: piecesOf(c.pts, c.width), drawn: corridorPieces(c), later: natural(i) && !c.outline }); });
  // it never wanders further than its own width, so only floors near it can meet it
  const [x0, y0, x1, y1] = extent(own.pts), pad = 2 * own.width + wall;
  const near = floors.filter(f => { const [a, b, c, d] = extent([...f.plain, ...f.drawn].flat()); return a <= x1 + pad && c >= x0 - pad && b <= y1 + pad && d >= y0 - pad; });
  return (x, y, dx, dy) => {
    let most = Infinity;
    for (const f of near) {
      const plain = rayTo(f.plain, x, y, dx, dy);
      if (plain < h - 1e-6) continue;
      most = Math.min(most, f.later ? h + (plain - h) / 2 - wall / 2 : (f.drawn === f.plain ? plain : rayTo(f.drawn, x, y, dx, dy)) - wall);
    }
    return Math.max(most, 0.6 * h);
  };
}

/** The stretches of `seg` along which only `a` lies on one side and only `b` on the other (a door, a third floor or an overlap breaks it). */
function apart(l: Floors, a: Owner, b: Owner, seg: [P, P]): [P, P][] {
  const [p, q] = seg, L = exact.hypot(q[0] - p[0], q[1] - p[1]);
  if (L < 1e-6) return [];
  const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L, nx = -uy * 0.05, ny = ux * 0.05;
  const ok = (t: number) => {
    const x = p[0] + ux * t, y = p[1] + uy * t, s1 = ownersAt(l, x + nx, y + ny), s2 = ownersAt(l, x - nx, y - ny);
    const only = (s: Owner[], o: Owner) => s.length === 1 && JSON.stringify(s[0]) === JSON.stringify(o);
    return (only(s1, a) && only(s2, b)) || (only(s1, b) && only(s2, a));
  };
  const n = Math.max(1, Math.ceil(L / 0.125)), out: [P, P][] = [];
  let start = -1;
  for (let k = 0; k <= n; k++) {
    const t = Math.min(L, (k + 0.5) * (L / n)), good = k < n && ok(t);
    if (good && start < 0) start = k;
    if (!good && start >= 0) {
      const t0 = start * (L / n), t1 = k * (L / n);
      out.push([[p[0] + ux * t0, p[1] + uy * t0], [p[0] + ux * t1, p[1] + uy * t1]]);
      start = -1;
    }
  }
  return out;
}

/** Where a built corridor's floor touches a room's or another built corridor's along a line. Where floors overlap there is no line, so a way is left wherever a corridor runs into a floor. */
export function boundaries(l: Floors): [P, P][] {
  const out: [P, P][] = [];
  const meet = (a: Owner, b: Owner, pa: number[], pb: number[]) => { for (const seg of sharedEdges(pa, pb)) out.push(...apart(l, a, b, seg)); };
  const built = l.corridors.flatMap((c, i) => (c.outline ? [] : [{ i, pieces: corridorPieces(c) }]));
  built.forEach(({ i, pieces }, n) => {
    l.rooms.forEach((g, room) => { for (const piece of pieces) meet({ room }, { corridor: i }, g.outline, piece); });
    for (const other of built.slice(n + 1)) for (const pa of pieces) for (const pb of other.pieces) meet({ corridor: i }, { corridor: other.i }, pa, pb);
  });
  return out;
}
