/** The doors: where each stands, and whether it stands between two floors. */
import * as exact from '../shared/exact.ts';
import { DEG, segmentDistance, edges, type P } from '../shared/plane.ts';
import type { EndGeom } from './corridors.ts';
import { inBand, ownersAt, type Floors, type Owner } from './floor.ts';
import { OPENING } from './levers.ts';
import type { DoorKind, DungeonSpec } from './spec.ts';
import type { ConnectionGeom } from './walls.ts';

/** A door: where it stands, the way through it in degrees and its width. `corridor` or `connection` is the index of what drew it. */
export interface DoorGeom {
  kind: DoorKind; x: number; y: number; angle: number; width: number; corridor?: number; connection?: number;
  /** Its two ends that sit on a room's wall which runs on along the corridor's side, so that nothing parts the two floors there. */
  flush?: [boolean, boolean];
  /** Where the corridor meets the wall at a slant: where its two sides meet it, for the door to be drawn across. */
  span?: [P, P];
}

/** A corridor's doors, then those in the walls rooms share. */
export function layoutDoors(spec: DungeonSpec, l: Floors, connections: ConnectionGeom[]): DoorGeom[] {
  const out: DoorGeom[] = [];
  spec.corridors.forEach((c, corridor) => ([c.from, c.to] as const).forEach((e, i) => {
    const g = l.corridors[corridor], p = g.ends[i], kind = c.doors[i];
    if (!kind) return;
    const outline = 'room' in e ? l.rooms.find(r => r.room.id === e.room)!.outline : undefined, n = g.pts.length;
    const next: P = i ? [g.pts[n - 4], g.pts[n - 3]] : [g.pts[2], g.pts[3]];
    out.push({ kind, ...p, width: g.width, corridor, ...(outline && { flush: flushEnds(outline, p, g.width), ...(!g.outline && { span: openingSpan(outline, p, next, g.width) }) }) });
  }));
  for (const c of connections) if (c.kind !== 'open' && c.wall) out.push({ kind: c.kind, x: c.x, y: c.y, angle: c.angle, width: OPENING, connection: c.index });
  return out;
}

/** Which ends of a door `width` wide at `p` sit on a wall that runs along the way through. */
function flushEnds(outline: number[], p: EndGeom, width: number): [boolean, boolean] {
  const a = p.angle * DEG, nx = exact.cos(a), ny = exact.sin(a), ex = -ny * width / 2, ey = nx * width / 2;
  const along = edges(outline).filter(([[x0, y0], [x1, y1]]) => { const L = exact.hypot(x1 - x0, y1 - y0); return L >= 1e-6 && Math.abs(((x1 - x0) * ny - (y1 - y0) * nx) / L) <= 1e-3; });
  const on = (x: number, y: number) => along.some(([q, r]) => segmentDistance(x, y, q, r) < 1e-3);
  return [on(p.x - ex, p.y - ey), on(p.x + ex, p.y + ey)];
}

/** The stretch of a room's outline that a corridor running from `p` to `next` covers, where it meets the wall more than about 3° off square. */
function openingSpan(outline: number[], p: EndGeom, next: P, width: number): [P, P] | undefined {
  const L = exact.hypot(next[0] - p.x, next[1] - p.y), a = p.angle * DEG;
  if (((next[0] - p.x) * exact.cos(a) + (next[1] - p.y) * exact.sin(a)) / L > exact.cos(3 * DEG)) return undefined;
  // the outline by its length, walked both ways from the port until it leaves the corridor's floor
  const m = outline.length / 2, seg: { ax: number; ay: number; dx: number; dy: number; s: number; len: number }[] = [];
  let total = 0, start = 0, best = Infinity;
  for (let i = 0; i < m; i++) {
    const ax = outline[2 * i], ay = outline[2 * i + 1], dx = outline[(2 * i + 2) % outline.length] - ax, dy = outline[(2 * i + 3) % outline.length] - ay, len = exact.hypot(dx, dy);
    if (len < 1e-12) continue;
    const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (len * len))), d = exact.hypot(ax + t * dx - p.x, ay + t * dy - p.y);
    if (d < best) { best = d; start = total + t * len; }
    seg.push({ ax, ay, dx, dy, s: total, len }); total += len;
  }
  const point = (along: number): P => {
    const s = ((along % total) + total) % total, g = seg.find(q => s <= q.s + q.len) ?? seg[seg.length - 1], t = (s - g.s) / g.len;
    return [g.ax + t * g.dx, g.ay + t * g.dy];
  };
  const run = [p.x, p.y, ...next], covered = (s: number) => inBand(run, width, ...point(s)), reach = Math.min(total / 2, 3 * width), step = 0.02;
  const edge = (way: 1 | -1): P | undefined => {
    let s = 0;
    while (s < reach && covered(start + way * (s + step))) s += step;
    if (s >= reach) return undefined;
    let lo = s, hi = s + step;
    for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (covered(start + way * mid)) lo = mid; else hi = mid; }
    return point(start + way * lo);
  };
  const A = edge(-1), B = edge(1);
  return A && B ? [A, B] : undefined;
}

/** What a door stands on: a `wall` between the floor it leads from and the one it leads to, `open` floor that runs on through it, `rock`, or the `end` of a corridor off the level. */
export function doorStand(spec: DungeonSpec, l: Floors, d: DoorGeom): 'wall' | 'open' | 'rock' | 'end' {
  const PROBE = 0.25, a = d.angle * DEG, ux = exact.cos(a) * PROBE, uy = exact.sin(a) * PROBE;
  const room = (id: string): Owner => ({ room: spec.rooms.findIndex(r => r.id === id) });
  let from: Owner, to: Owner;
  if (d.connection !== undefined) { const c = spec.connections[d.connection]; from = room(c.a); to = room(c.b); }
  else {
    const c = spec.corridors[d.corridor!], [p] = l.corridors[d.corridor!].ends, e = Math.abs(p.x - d.x) < 1e-9 && Math.abs(p.y - d.y) < 1e-9 ? c.from : c.to;
    if ('at' in e) return 'end';
    from = 'room' in e ? room(e.room) : { corridor: spec.corridors.findIndex(q => q.id === e.corridor) };
    to = { corridor: d.corridor! };
  }
  const same = (p: Owner, q: Owner) => ('room' in p ? 'room' in q && p.room === q.room : 'corridor' in q && p.corridor === q.corridor), has = (os: Owner[], o: Owner) => os.some(x => same(x, o));
  const behind = ownersAt(l, d.x - ux, d.y - uy), ahead = ownersAt(l, d.x + ux, d.y + uy);
  if (!behind.length || !ahead.length) return 'rock';
  const leaves = has(behind, from) && !has(ahead, from), enters = has(ahead, to) && !('room' in to && has(behind, to));
  // a corridor's own floor reaches back past its door; any other floor on both sides runs on through it
  return leaves && enters && !behind.some(o => has(ahead, o) && !same(o, to)) ? 'wall' : 'open';
}
