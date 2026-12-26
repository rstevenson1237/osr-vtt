// A level nobody drew: its rooms scattered, every one of them joined, and doors hung. What it owes is Contract.md.
import { corridorGeom, type CorridorGeom } from '../atlas/dungeon/corridors';
import { boundaries } from '../atlas/dungeon/floor';
import { layoutDungeon, type DungeonLayout, type RoomGeom } from '../atlas/dungeon/layout';
import type { DoorKind, End, Room } from '../atlas/dungeon/spec';
import { hypot } from '../atlas/shared/exact';
import { inPolygon, reversed } from '../atlas/shared/plane';
import { rng } from '../atlas/shared/rng';
import { lever } from './levers';

export interface LevelAsk { seed: number; rooms: number; caves: number; loops: number; doors: number }
const SHEET = lever('sheet').props, ROOMS = lever('rooms').props, LOOP: number = lever('loop').args[0], DOORS = Object.entries(lever('doors').props) as [DoorKind, number][];
const WIDTH: number = ROOMS.passage;

/** A passage's middle line runs down the middle of a row of squares, or along a line of them where it is an even number wide. */
const snap = (v: number) => (Math.round(WIDTH) % 2 ? Math.floor(v) + .5 : Math.round(v));
const middle = (r: Room): [number, number] => [r.x + r.w / 2, r.y + r.h / 2];
const between = (a: Room, b: Room) => hypot(middle(a)[0] - middle(b)[0], middle(a)[1] - middle(b)[1]);

function scatter(ask: LevelAsk, cols: number, rows: number, random: () => number): Room[] {
  const whole = (lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1)), rooms: Room[] = [];
  const free = (x: number, y: number, w: number, h: number) => rooms.every((p) => x >= p.x + p.w + ROOMS.apart || p.x >= x + w + ROOMS.apart || y >= p.y + p.h + ROOMS.apart || p.y >= y + h + ROOMS.apart);
  for (let n = 0; n < ask.rooms; n++) {
    const roll = random(), shape = roll < ask.caves ? 'cave' : roll < ask.caves + ROOMS.round ? (random() < .5 ? 'circle' : 'octagon') : 'rect';
    for (let tries = 0; tries < 400; tries++) {
      let w = whole(ROOMS.least, ROOMS.most), h = whole(ROOMS.least, ROOMS.most);
      // A round room is an odd number across, so that a passage meets the middle of its wall. A cave fills less than its box.
      if (shape === 'circle' || shape === 'octagon') { w = Math.max(w, 4); w += 1 - (w % 2); h = w; }
      if (shape === 'cave') { w = Math.max(w + 2, 5); h = Math.max(h + 1, 4); }
      if (w > cols - 2 || h > rows - 2) continue;
      const x = whole(1, cols - w - 1), y = whole(1, rows - h - 1);
      if (!free(x, y, w, h)) continue;
      rooms.push({ id: '', shape, x, y, w, h }); break;
    }
  }
  rooms.sort((a, b) => Math.floor(a.y / 6) - Math.floor(b.y / 6) || a.x - b.x);
  rooms.forEach((r, i) => { r.id = `r${i + 1}`; });
  return rooms;
}

/** The pairs of rooms to join: the shortest passages that reach every room, then some more for loops. */
function pairs(rooms: Room[], loops: number, random: () => number): [number, number][] {
  const links: [number, number][] = [], reached = new Set(rooms.length ? [0] : []);
  while (reached.size < rooms.length) {
    let best: [number, number] = [0, 0], least = Infinity;
    for (const i of reached) rooms.forEach((b, j) => { if (reached.has(j)) return; const d = between(rooms[i]!, b); if (d < least) { least = d; best = [i, j]; } });
    links.push(best); reached.add(best[1]);
  }
  const most = links.length + Math.round(loops * rooms.length * .5), joined = new Set(links.map(([i, j]) => `${Math.min(i, j)},${Math.max(i, j)}`));
  const more = rooms.flatMap((a, i) => rooms.slice(i + 1).map((b, k) => ({ i, j: i + 1 + k, d: between(a, b) }))).filter(({ i, j }) => !joined.has(`${i},${j}`)).sort((a, b) => a.d - b.d).slice(0, rooms.length * 2);
  for (const { i, j } of more) { if (links.length >= most) break; if (random() < LOOP) links.push([i, j]); }
  return links;
}

/** The line from one room's middle to another's: straight where the two overlap by enough, else with one bend, not inside a third room if it can be helped. */
function line(a: RoomGeom, b: RoomGeom, rooms: RoomGeom[]): number[] {
  // The part of a room a straight passage is sure to reach: a round one is narrower at its edges.
  const core = ({ room: r }: RoomGeom) => { const s = r.shape === 'rect' ? 0 : .2; return [r.x + r.w * s, r.y + r.h * s, r.x + r.w * (1 - s), r.y + r.h * (1 - s)] as const; };
  const [ax0, ay0, ax1, ay1] = core(a), [bx0, by0, bx1, by1] = core(b);
  const shared = (lo: number, hi: number) => (hi - lo >= WIDTH + 1 ? Math.min(hi - WIDTH / 2, Math.max(lo + WIDTH / 2, snap((lo + hi) / 2))) : undefined);
  const x = shared(Math.max(ax0, bx0), Math.min(ax1, bx1)), y = shared(Math.max(ay0, by0), Math.min(ay1, by1));
  if (x !== undefined && inPolygon(a.outline, x, a.cy) && inPolygon(b.outline, x, b.cy)) return [x, a.cy, x, b.cy];
  if (y !== undefined && inPolygon(a.outline, a.cx, y) && inPolygon(b.outline, b.cx, y)) return [a.cx, y, b.cx, y];
  const from = [snap(a.cx), snap(a.cy)] as const, to = [snap(b.cx), snap(b.cy)] as const;
  const taken = (px: number, py: number) => rooms.some((g) => g !== a && g !== b && inPolygon(g.outline, px, py));
  const bend = taken(to[0], from[1]) && !taken(from[0], to[1]) ? [from[0], to[1]] : [to[0], from[1]];
  return [...from, ...bend, ...to];
}
/** Where a line that starts in a room comes through its wall. */
function through(outline: number[], pts: number[]): [number, number] {
  let i = 2;
  while (i < pts.length - 2 && inPolygon(outline, pts[i]!, pts[i + 1]!)) i += 2;
  const [x0, y0, x1, y1] = pts.slice(i - 2, i + 2) as [number, number, number, number];
  let lo = 0, hi = 1;
  for (let k = 0; k < 30; k++) { const t = (lo + hi) / 2; if (inPolygon(outline, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) lo = t; else hi = t; }
  return [x0 + (x1 - x0) * lo, y0 + (y1 - y0) * lo];
}

/** A level laid out, as the dungeon module lays one out; its passages run on to the middles of the rooms they join. */
export type Level = Omit<DungeonLayout, 'connections' | 'doors'> & { doors: Pick<DungeonLayout['doors'][number], 'kind' | 'x' | 'y' | 'angle' | 'width'>[] };

export function level(ask: LevelAsk): Level {
  const rows = Math.round(SHEET.base + Math.sqrt(ask.rooms) * SHEET.each), cols = Math.round(rows * SHEET.wide), random = rng(ask.seed * 7919 + 13);
  const { rooms } = layoutDungeon({
    id: 'level', cols, rows, grid: { size: 1, clip: 'floor' }, scale: { perCell: 5, unit: 'ft' }, style: {}, rooms: scatter(ask, cols, rows, random), corridors: [], connections: [], overlay: { symbols: [] },
  });
  const byId = new Map(rooms.map((g) => [g.room.id, g])), corridors: CorridorGeom[] = [], doors: Level['doors'] = [];
  const add = (pts: number[], from: End, to: End, kinds: (DoorKind | null)[]) => {
    const { ends } = corridorGeom({ id: '', from, to, via: [], width: WIDTH, doors: [null, null] }, (id) => byId.get(id)!, () => []);
    corridors.push({ pts, width: WIDTH, ends });
    ends.forEach((at, i) => { const kind = kinds[i]; if (kind) doors.push({ kind, ...at, width: WIDTH }); });
  };
  const end = (g: RoomGeom, pts: number[]): End => ({ room: g.room.id, port: through(g.outline, pts) });
  const door = ({ room }: RoomGeom): DoorKind | null => {
    if (room.shape === 'cave' || random() >= ask.doors) return null;
    let roll = random() * 100;
    return DOORS.find(([, share]) => (roll -= share) < 0)?.[0] ?? 'door';
  };
  // The way in: from the first room straight off the nearest edge of the sheet.
  if (rooms[0]) {
    const { room, cx, cy } = rooms[0], x = snap(cx), y = snap(cy);
    const at = ([[cy, [x, -1]], [rows - cy, [x, rows + 1]], [cx, [-1, y]], [cols - cx, [cols + 1, y]]] as [number, [number, number]][]).reduce((a, b) => (b[0] < a[0] ? b : a))[1];
    const pts = [...(at[0] === x ? [x, cy] : [cx, y]), ...at];
    add(pts, end(rooms[0], pts), { at, exit: { text: '' } }, [room.shape === 'cave' ? null : 'door']);
  }
  for (const [i, j] of pairs(rooms.map((g) => g.room), ask.loops, random)) {
    const a = rooms[i]!, b = rooms[j]!, pts = line(a, b, rooms);
    add(pts, end(a, pts), end(b, reversed(pts)), [door(a), door(b)]);
  }
  return { rooms, corridors, doors, walls: boundaries({ rooms, corridors }).map(([p, q]) => [...p, ...q]) };
}
