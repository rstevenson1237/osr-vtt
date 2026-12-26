/** A dungeon laid out: each room's outline, each corridor's centre line, the walls between floors and the doors in them. The drawing, the facts and the checks all read this. */
import * as exact from '../shared/exact.ts';
import { boxOutline, edgeDistance, extent, inPolygon, lineLength, reversed } from '../shared/plane.ts';
import { idSeed, rng } from '../shared/rng.ts';
import { chaikin } from '../shared/trace.ts';
import { corridorGeom, naturalOutline, type CorridorGeom } from './corridors.ts';
import { layoutDoors, type DoorGeom } from './doors.ts';
import { wanderRoom, type Floors, type RoomGeom } from './floor.ts';
import { layoutHulls } from './hulls.ts';
import { CAVE, HULL, WALL } from './levers.ts';
import type { DungeonSpec, Room } from './spec.ts';
import { lookOf } from './theme.ts';
import { layoutConnections, layoutWalls, type ConnectionGeom } from './walls.ts';

export type { RoomGeom } from './floor.ts';
export interface DungeonLayout extends Floors { connections: ConnectionGeom[]; doors: DoorGeom[]; /** The walls where floors touch, as x0,y0,x1,y1. */ walls: number[][] }

/** A room's outline as x,y pairs, clockwise. */
function roomOutline(r: Room): number[] {
  if (r.shape === 'poly') return r.points!.slice();
  if (r.shape !== 'cave') return boxOutline(r.shape, r, r.cut);
  const { x, y, w, h } = r, n = 22, out: number[] = [], rand = rng(r.seed ?? idSeed(r.id)), [p, q, s] = [rand(), rand(), rand(), rand()].map(v => v * Math.PI * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const f = Math.min(1, CAVE.radius + CAVE.two * exact.sin(2 * a + p) + CAVE.three * exact.sin(3 * a + q) + CAVE.five * exact.sin(5 * a + s) + CAVE.random * (rand() - 0.5) + 0.08);
    out.push(x + w / 2 + exact.cos(a) * (w / 2) * f, y + h / 2 + exact.sin(a) * (h / 2) * f);
  }
  return chaikin({ pts: out, closed: true }, 2).pts;
}

/** Where a room's name stands: its middle, or the half-cell point deepest inside a poly room, whose middle may lie outside it. */
function middle(r: Room, outline: number[]): [number, number] {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  if (r.shape !== 'poly') return [cx, cy];
  let best: [number, number] = [cx, cy], score = -Infinity;
  for (let j = r.y + 0.5; j < r.y + r.h; j += 0.5) for (let i = r.x + 0.5; i < r.x + r.w; i += 0.5) {
    if (!inPolygon(outline, i, j)) continue;
    const s = Math.min(edgeDistance(outline, i, j), 1.5) - 0.01 * exact.hypot(i - cx, j - cy);
    if (s > score) { score = s; best = [i, j]; }
  }
  return best;
}

export function layoutDungeon(spec: DungeonSpec): DungeonLayout {
  const rooms: RoomGeom[] = spec.rooms.map(room => { const outline = roomOutline(room), [cx, cy] = middle(room, outline); return { room, outline, cx, cy }; });
  const roomOf = new Map(rooms.map(g => [g.room.id, g])), index = new Map(spec.corridors.map((c, i) => [c.id, i]));
  // a corridor is laid out once the one it joins is
  const corridors: CorridorGeom[] = [], laid = (i: number): CorridorGeom => (corridors[i] ??= corridorGeom(spec.corridors[i], id => roomOf.get(id)!, id => laid(index.get(id)!).pts));
  spec.corridors.forEach((_, i) => laid(i));
  const l: Floors = { rooms, corridors }, natural = (i: number) => spec.corridors[i].style === 'natural', wall = WALL * lookOf(spec.style).innerWall;
  corridors.forEach((g, i) => { if (natural(i) && lineLength(g.pts)) g.outline = naturalOutline(g.pts, g.width, idSeed(spec.corridors[i].id), wanderRoom(l, i, natural, wall)); });
  const connections = layoutConnections(spec, rooms);
  return { ...l, connections, doors: layoutDoors(spec, l, connections), walls: layoutWalls(spec, l, connections) };
}

/** The map moved so that all it draws stands `margin` cells clear of the sheet's edges, and the sheet cut to that. */
export function fitDungeon(spec: DungeonSpec, margin: number): DungeonSpec {
  const l = layoutDungeon(spec), held: number[] = [];
  const add = (p: number[], pad = 0) => { const [x0, y0, x1, y1] = extent(p); held.push(x0 - pad, y0 - pad, x1 + pad, y1 + pad); };
  for (const g of l.rooms) add(g.outline);
  for (const c of l.corridors) add(c.outline ?? c.pts, c.outline ? 0 : c.width / 2);
  for (const o of spec.overlay.symbols) add([o.x, o.y], 0.5);
  for (const h of layoutHulls(spec, l)) add(h.ring, HULL.timber / 2);
  if (!held.length) return spec;
  const [x0, y0, x1, y1] = extent(held), dx = Math.round(margin - x0), dy = Math.round(margin - y0);
  const move = <T extends number[]>(p: T): T => p.map((v, i) => v + (i % 2 ? dy : dx)) as T;
  const out = structuredClone(spec);
  for (const r of [...out.rooms, ...out.overlay.symbols]) { r.x += dx; r.y += dy; }
  for (const r of out.rooms) { if (r.points) r.points = move(r.points); for (const e of r.exits ?? []) if (e.at) e.at = move(e.at); }
  for (const c of out.corridors) {
    c.via = move(c.via);
    for (const e of [c.from, c.to]) if ('at' in e) e.at = move(e.at); else if ('room' in e) e.port = move(e.port); else e.near = move(e.near);
  }
  for (const c of [...out.connections, ...out.grids ?? []]) c.at = move(c.at);
  for (const a of out.areas ?? []) a.points = move(a.points);
  if (out.bounds) out.bounds = move(out.bounds);
  out.cols = Math.max(4, Math.ceil(x1 + dx + margin));
  out.rows = Math.max(4, Math.ceil(y1 + dy + margin));
  return out;
}

/** The first `length` cells of a path. */
function start(path: number[], length: number): number[] {
  const out = path.slice(0, 2);
  let left = length;
  for (let i = 2; i < path.length && left > 0; i += 2) {
    const dx = path[i] - path[i - 2], dy = path[i + 1] - path[i - 1], len = exact.hypot(dx, dy), t = Math.min(1, left / len);
    out.push(path[i - 2] + dx * t, path[i - 1] + dy * t);
    left -= len;
  }
  return out;
}

/** The window (x, y, w, h) round the rooms of these names: each, half a cell of wall round it, and the first `margin` cells of every corridor that leaves it. */
export function roomWindow(spec: DungeonSpec, l: DungeonLayout, names: string[], margin: number): [number, number, number, number] {
  const held: number[] = [];
  const add = (p: number[], pad: number) => { const [x0, y0, x1, y1] = extent(p); held.push(x0 - pad, y0 - pad, x1 + pad, y1 + pad); };
  for (const name of names) {
    const g = l.rooms.find(r => r.room.label === name);
    if (!g) throw new Error(`no room ${name}`);
    add(g.outline, 0.5);
    spec.corridors.forEach(({ from, to }, i) => {
      const { pts, width } = l.corridors[i];
      if ('room' in from && from.room === g.room.id) add(start(pts, margin), width / 2 + 0.5);
      if ('room' in to && to.room === g.room.id) add(start(reversed(pts), margin), width / 2 + 0.5);
    });
  }
  const [x0, y0, x1, y1] = extent(held);
  return [x0, y0, x1 - x0, y1 - y0];
}
