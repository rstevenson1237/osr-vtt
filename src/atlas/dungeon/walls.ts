/** The walls between floors that touch, and the doors and openings in those that rooms share. */
import * as exact from '../shared/exact.ts';
import { sharedEdges, type P } from '../shared/plane.ts';
import { boundaries, type Floors, type RoomGeom } from './floor.ts';
import { OPENING } from './levers.ts';
import type { Connection, DungeonSpec } from './spec.ts';

/** A connection's door or opening: the way through it from `a` to `b`, in degrees, and the wall it is in, null where the rooms share none. */
export interface ConnectionGeom { index: number; kind: Connection['kind']; x: number; y: number; angle: number; wall: [P, P] | null }

export function layoutConnections(spec: DungeonSpec, rooms: RoomGeom[]): ConnectionGeom[] {
  return spec.connections.map((c, index) => {
    const A = rooms.find(g => g.room.id === c.a)!, B = rooms.find(g => g.room.id === c.b)!;
    // the stretch of shared wall nearest the point, with the opening kept inside it
    let best: { wall: [P, P]; along: number; d: number } | undefined;
    for (const wall of sharedEdges(A.outline, B.outline)) {
      const [p, q] = wall, L = exact.hypot(q[0] - p[0], q[1] - p[1]), along = ((c.at[0] - p[0]) * (q[0] - p[0]) + (c.at[1] - p[1]) * (q[1] - p[1])) / L, t = Math.max(0, Math.min(L, along)) / L;
      const d = exact.hypot(p[0] + (q[0] - p[0]) * t - c.at[0], p[1] + (q[1] - p[1]) * t - c.at[1]);
      if (!best || d < best.d) best = { wall, along, d };
    }
    if (!best) return { index, kind: c.kind, x: c.at[0], y: c.at[1], angle: 0, wall: null };
    const [p, q] = best.wall, L = exact.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
    const along = L >= OPENING ? Math.max(OPENING / 2, Math.min(L - OPENING / 2, best.along)) : L / 2, x = p[0] + ux * along, y = p[1] + uy * along;
    const toward = (B.cx - x) * -uy + (B.cy - y) * ux < 0 ? -1 : 1;
    return { index, kind: c.kind, x, y, angle: (exact.atan2(ux * toward, -uy * toward) * 180) / Math.PI, wall: best.wall };
  });
}

/** The walls drawn where floors touch, as x0,y0,x1,y1: between rooms, less the openings between those two, and along corridors. */
export function layoutWalls(spec: DungeonSpec, l: Floors, connections: ConnectionGeom[]): number[][] {
  const out: number[][] = [];
  l.rooms.forEach((A, i) => l.rooms.slice(i + 1).forEach(B => {
    const gaps = connections.filter(c => { const { a, b } = spec.connections[c.index]; return c.wall && (a === A.room.id && b === B.room.id || a === B.room.id && b === A.room.id); });
    for (const [p, q] of sharedEdges(A.outline, B.outline)) {
      const L = exact.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
      const cuts = gaps.filter(c => Math.abs((c.x - p[0]) * uy - (c.y - p[1]) * ux) < 1e-6).map(c => { const t = (c.x - p[0]) * ux + (c.y - p[1]) * uy; return [t - OPENING / 2, t + OPENING / 2]; }).sort((a, b) => a[0] - b[0]);
      let from = 0;
      for (const [c0, c1] of [...cuts, [L, L]]) {
        if (c0 > from + 1e-6) out.push([p[0] + ux * from, p[1] + uy * from, p[0] + ux * Math.min(c0, L), p[1] + uy * Math.min(c0, L)]);
        from = Math.max(from, c1);
      }
    }
  }));
  return [...out, ...boundaries(l).map(([p, q]) => [...p, ...q])];
}
