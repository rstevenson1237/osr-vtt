// Reads a level off the map as it stands, however it was drawn: its rooms, the ways between them, and what is wrong with it.
import { band, dist, floorOf, inFloor, inRing, nearestOnSeg, ringSegs, roughen, seenFrom, type Seg } from './geo';
import type { Door, GameMap, Item, Key, Pt, Shape, Sym, Wall } from './model';
import { stepTo } from './walk';

export type Side = 'n' | 'e' | 's' | 'w';
export interface LevelRoom { code: string; name: string; box: [number, number, number, number]; outline: Pt[][]; squares: number; form: Shape['form']; ways: number; sees: string[] }
/** The shortest way from one room to another that crosses no third, and each door on it, from `a`. `line` runs from the wall of one to the wall of the other. */
export interface Way { a: string; b: string; doors: string[]; ends: [string | null, string | null]; squares: number; from: Side; to: Side; line: Pt[] }
export interface Exit { room: string; kind: string; to: string; at: Pt }
export interface Level { rooms: LevelRoom[]; ways: Way[]; exits: Exit[]; loops: number; deadEnds: string[]; carved: number; faults: string[] }
/** What a level is asked to hold: its rooms, the ways between them with the door each end shows, and the ways off it. */
export interface Asked { rooms: { code: string; name?: string }[]; ways?: { a: string; b: string; doors?: [string | null, string | null] }[]; exits?: { room: string; to: string }[] }

const STEPS: Pt[] = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
const cell = (p: Pt) => `${Math.floor(p[0])},${Math.floor(p[1])}`;
type Floor = Shape & { of?: string };
const isShape = (i: Item): i is Floor => i.t === 'shape', isKey = (i: Item): i is Key => i.t === 'key';
const sideOf = (dx: number, dy: number): Side => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n');

/** The room each floor shape belongs to: what it says itself, else the key that stands on it. */
export function roomsOf(items: Item[]): Map<string, Shape[]> {
  const out = new Map<string, Shape[]>(), keys = items.filter(isKey);
  for (const s of items.filter(isShape)) {
    if (s.cut || s.form === 'corridor') continue;
    const code = s.of ?? keys.find((k) => inRing(s.pts, k.x, k.y))?.n;
    if (code) out.set(code, [...(out.get(code) ?? []), s]);
  }
  return out;
}

/** Walls where the floors of two rooms, or of a room and a passage that only runs past it, lie edge to edge. */
export function partyWalls(items: Item[]): Seg[] {
  const shapes = items.filter(isShape).filter((s) => !s.cut && s.of), out: Seg[] = [];
  const edges = shapes.map((s) => ringSegs(s.pts));
  shapes.forEach((a, i) => shapes.slice(0, i).forEach((b, j) => {
    if (a.of === b.of) return;
    for (const p of edges[i]!) for (const q of edges[j]!) {
      const ux = p[2] - p[0], uy = p[3] - p[1], l = Math.hypot(ux, uy);
      if (l < .3) continue;
      const off = (x: number, y: number) => Math.abs((x - p[0]) * uy - (y - p[1]) * ux) / l, on = (x: number, y: number) => ((x - p[0]) * ux + (y - p[1]) * uy) / l;
      if (off(q[0], q[1]) > .02 || off(q[2], q[3]) > .02) continue;
      const s = Math.max(0, Math.min(on(q[0], q[1]), on(q[2], q[3]))), e = Math.min(l, Math.max(on(q[0], q[1]), on(q[2], q[3])));
      if (e - s < .2) continue;
      // Only a wall with a floor on each side: the same edge on the same side is one floor lying on another.
      const mx = p[0] + (ux * (s + e)) / 2 / l, my = p[1] + (uy * (s + e)) / 2 / l, nx = (-uy / l) * .05, ny = (ux / l) * .05;
      if (inRing(a.pts, mx + nx, my + ny) !== inRing(b.pts, mx + nx, my + ny)) out.push([p[0] + (ux * s) / l, p[1] + (uy * s) / l, p[0] + (ux * e) / l, p[1] + (uy * e) / l]);
    }
  }));
  return out;
}

export function readLevel(map: GameMap, asked?: Asked): Level {
  const { items } = map, shapes = roomsOf(items), keys = items.filter(isKey), rings = floorOf(items), faults: string[] = [];
  const owner = new Map<string, string>(), floor = new Set<string>(), centre = (k: string): Pt => { const [x, y] = k.split(',').map(Number) as Pt; return [x + .5, y + .5]; };
  const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  for (let x = Math.floor(Math.min(...xs)); x < Math.max(...xs); x++) for (let y = Math.floor(Math.min(...ys)); y < Math.max(...ys); y++) if (inFloor(rings, x + .5, y + .5)) floor.add(`${x},${y}`);
  const over = new Map<string, number>();
  for (const k of floor) {
    const at = centre(k), holds = [...shapes].filter(([, s]) => s.some((x) => inRing(x.pts, ...at))).map(([c]) => c);
    if (holds[0]) owner.set(k, holds[0]);
    if (holds[1]) over.set(`${holds[0]} and ${holds[1]}`, (over.get(`${holds[0]} and ${holds[1]}`) ?? 0) + 1);
  }
  for (const [who, n] of over) faults.push(`${who} lie over each other (${n} squares)`);
  // Slanting steps are for slanting passages: anywhere else one would cut a corner.
  const slants = items.filter(isShape).filter((i) => i.line).flatMap((i) => ringSegs(i.line!, false)).filter((g) => Math.abs(g[0] - g[2]) > .1 && Math.abs(g[1] - g[3]) > .1);
  const slanting = (a: Pt, b: Pt) => slants.some((g) => { const m = nearestOnSeg(g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2), d: Pt = [g[2] - g[0], g[3] - g[1]]; return m.d < .2 && Math.sign(d[0] * d[1]) === Math.sign((b[0] - a[0]) * (b[1] - a[1])); });
  const steps = new Map<string, { to: string; door?: Door }[]>();
  for (const k of floor) {
    const a = centre(k);
    steps.set(k, STEPS.flatMap(([dx, dy], i) => {
      const b: Pt = [a[0] + dx, a[1] + dy], to = cell(b);
      if (!floor.has(to) || (i > 3 && !slanting(a, b))) return [];
      const met = stepTo(map, a, b);
      return met === 'wall' ? [] : met === 'free' ? [{ to, ...passed(a, b) }] : [{ to, door: met }];
    }));
  }
  function passed(a: Pt, b: Pt): { door?: Door } { const d = items.find((i): i is Door => i.t === 'door' && dist([i.x, i.y], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) < .45); return d ? { door: d } : {}; }

  // ---- the ways: out of a room, through passages only, to every room they reach ----
  const cells = new Map([...shapes.keys()].map((c) => [c, [...owner].filter(([, o]) => o === c).map(([k]) => k)]));
  const ways: Way[] = [];
  for (const [a, from] of cells) {
    const back = new Map<string, { from: string; door?: Door }>(), line = [...from], n = new Map(from.map((k) => [k, 0])), met = new Set<string>();
    for (let i = 0; i < line.length; i++) for (const s of steps.get(line[i]!)!) {
      const o = owner.get(s.to);
      if (n.has(s.to) || o === a) continue;
      n.set(s.to, n.get(line[i]!)! + 1); back.set(s.to, { from: line[i]!, door: s.door });
      if (!o) { line.push(s.to); continue; }
      if (met.has(o)) continue;
      met.add(o);
      const path = [s.to], doors: { d: Door; i: number }[] = [];
      for (let k = s.to; back.has(k); k = back.get(k)!.from) { const b = back.get(k)!; path.unshift(b.from); if (b.door) doors.unshift({ d: b.door, i: path.length }); }
      if (ways.some((w) => w.a === o && w.b === a)) continue;
      const pts = path.map(centre), last = pts.length - 1, first = doors[0], end = doors[doors.length - 1];
      // One door in a shared wall is seen from both sides.
      const near = (x: typeof first, p: Pt) => (x && dist([x.d.x, x.d.y], p) < 1.1 ? x.d.kind : null);
      ways.push({ a, b: o, doors: doors.map((x) => x.d.kind), ends: [near(first, pts[0]!), near(end, pts[last]!)], squares: last - 1,
        from: sideOf(pts[1]![0] - pts[0]![0], pts[1]![1] - pts[0]![1]), to: sideOf(pts[last - 1]![0] - pts[last]![0], pts[last - 1]![1] - pts[last]![1]),
        line: pts.filter((p, i) => !i || i === last || (pts[i + 1]![0] - p[0] !== p[0] - pts[i - 1]![0]) || (pts[i + 1]![1] - p[1] !== p[1] - pts[i - 1]![1])) });
    }
  }

  // ---- loops: rooms and joined passages are the places, and every opening between two of them a way ----
  const net = new Map<string, string>();
  for (const k of floor) if (!owner.has(k) && !net.has(k)) { const id = `~${k}`, line = [k]; net.set(k, id); for (const q of line) for (const s of steps.get(q)!) if (!owner.has(s.to) && !net.has(s.to)) { net.set(s.to, id); line.push(s.to); } }
  const place = (k: string) => owner.get(k) ?? net.get(k)!, gates = new Map<string, Pt[]>();
  for (const [k, to] of steps) for (const s of to) {
    const [p, q] = [place(k), place(s.to)];
    if (p >= q) continue;
    const at: Pt = [(centre(k)[0] + centre(s.to)[0]) / 2, (centre(k)[1] + centre(s.to)[1]) / 2], had = gates.get(`${p}|${q}`) ?? [];
    if (!had.some((h) => dist(h, at) < 1.6)) gates.set(`${p}|${q}`, [...had, at]);
  }
  const root = new Map<string, string>(), find = (x: string): string => { const r = root.get(x); return !r || r === x ? x : find(r); };
  const places = new Set([...cells.keys(), ...net.values()]);
  let count = 0;
  for (const [g, at] of gates) { count += at.length; const [p, q] = g.split('|').map(find) as [string, string]; if (p !== q) root.set(p, q); }
  const parts = new Set([...places].map(find)), byPart = [...parts].map((p) => [...cells.keys()].filter((c) => find(c) === p)).sort((a, b) => b.length - a.length);
  for (const cut of byPart.slice(1)) for (const c of cut) faults.push(`${c} is reached by no way`);

  const exits = items.filter((i): i is Sym & { to: string; of: string } => i.t === 'symbol' && !!i.to).map((i): Exit => ({ room: i.of, kind: i.kind, to: i.to, at: [i.x, i.y] }));
  const touch = (c: string) => ways.filter((w) => w.a === c || w.b === c).length + exits.filter((e) => e.room === c).length;
  const rooms = [...shapes].map(([code, s]): LevelRoom => {
    const all = s.flatMap((x) => x.pts), bx = all.map((p) => p[0]), by = all.map((p) => p[1]), k = keys.find((x) => x.n === code);
    const sees = k && inFloor(rings, k.x, k.y) ? [...new Set(seenFrom(map, [k.x, k.y], 14).map((c) => owner.get(c)).filter((o): o is string => !!o && o !== code))] : [];
    return { code, name: k?.name ?? '', box: [Math.min(...bx), Math.min(...by), Math.max(...bx), Math.max(...by)], outline: floorOf([...s, ...items.filter((i): i is Shape => isShape(i) && !!i.cut)]), squares: cells.get(code)!.length, form: s[0]!.form, ways: touch(code), sees };
  });
  for (const k of keys) if (!shapes.has(k.n)) faults.push(`${k.n} stands on no room`);
  for (const d of items) if (d.t === 'door' && ![...steps.values()].some((v) => v.some((s) => s.door === d))) faults.push(`the ${d.kind} at ${d.x.toFixed(1)},${d.y.toFixed(1)} leads nowhere`);
  if (asked) faults.push(...unmet(asked, rooms, ways, exits));
  return { rooms, ways, exits, loops: count - places.size + parts.size, deadEnds: rooms.filter((r) => r.ways < 2).map((r) => r.code), carved: floor.size, faults };
}

/** Where a level and what it was asked to hold part company. */
function unmet(asked: Asked, rooms: LevelRoom[], ways: Way[], exits: Exit[]): string[] {
  const out: string[] = [], codes = new Set(rooms.map((r) => r.code)), same = (w: { a: string; b: string }, v: { a: string; b: string }) => (w.a === v.a && w.b === v.b) || (w.a === v.b && w.b === v.a);
  for (const r of asked.rooms) if (!codes.has(r.code)) out.push(`${r.code} is not drawn yet`);
  for (const r of rooms) if (!asked.rooms.some((x) => x.code === r.code)) out.push(`${r.code} was not asked for`);
  if (asked.ways) {
    for (const w of asked.ways) {
      const v = ways.find((x) => same(x, w));
      if (!v) { if (codes.has(w.a) && codes.has(w.b)) out.push(`no way from ${w.a} to ${w.b}`); continue; }
      const got = v.a === w.a ? v.ends : [v.ends[1], v.ends[0]];
      w.doors?.forEach((d, i) => { if (d !== got[i]) out.push(`${w.a} to ${w.b}: ${i ? w.b : w.a} should show ${d ?? 'no door'}, and shows ${got[i] ?? 'none'}`); });
    }
    for (const v of ways) if (!asked.ways.some((w) => same(w, v))) out.push(`${v.a} and ${v.b} are joined, which was not asked for`);
  }
  for (const e of asked.exits ?? []) if (!exits.some((x) => x.room === e.room && x.to === e.to)) out.push(`no way out from ${e.room} to ${e.to}`);
  return out;
}

export interface RouteAsk { via?: Pt[]; from?: Side; to?: Side; join?: boolean }
const DIRS: Record<Side, Pt> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
/** A passage's course from one room to another through the rock, from square to square: short, with few turns, and clear of other floors where it can be. Null when there is none. */
export function route(items: Item[], a: string, b: string | Pt, ask: RouteAsk = {}): Pt[] | null {
  const rooms = roomsOf(items), rings = floorOf(items), has = (c: string, p: Pt) => rooms.get(c)?.some((s) => inRing(s.pts, ...p)) ?? false;
  const passages = items.filter((i): i is Shape => isShape(i) && i.form === 'corridor' && !i.cut);
  const kind = new Map<string, 0 | 1 | 2>(), at = (p: Pt) => { const k = cell(p); let v = kind.get(k); if (v === undefined) kind.set(k, (v = !inFloor(rings, ...p) ? 0 : ask.join && passages.some((s) => inRing(s.pts, ...p)) && ![...rooms.keys()].some((c) => has(c, p)) ? 1 : 2)); return v; };
  const mid = (p: Pt): Pt => [Math.floor(p[0]) + .5, Math.floor(p[1]) + .5];
  type Node = { p: Pt; d: Side; g: number; was?: Node };
  const pts = floorOf(items).flat(), lo: Pt = [Math.min(...pts.map((p) => p[0])) - 6, Math.min(...pts.map((p) => p[1])) - 6], hi: Pt = [Math.max(...pts.map((p) => p[0])) + 6, Math.max(...pts.map((p) => p[1])) + 6];
  const beside = (p: Pt) => Object.values(DIRS).filter(([x, y]) => at([p[0] + x, p[1] + y]) === 2).length;
  // Square to a wall, and not across the shoulder of a curved one.
  const askew = (c: string, [x, y]: Pt, d: Side) => ([-.45, .45].every((o) => has(c, DIRS[d][0] ? [x, y + o] : [x + o, y])) ? 0 : 5);
  let starts: Node[] = [];
  for (const s of rooms.get(a) ?? []) { const [x0, y0, x1, y1] = [Math.min(...s.pts.map((p) => p[0])), Math.min(...s.pts.map((p) => p[1])), Math.max(...s.pts.map((p) => p[0])), Math.max(...s.pts.map((p) => p[1]))];
    for (let x = Math.floor(x0); x < x1; x++) for (let y = Math.floor(y0); y < y1; y++) if (has(a, [x + .5, y + .5]) && at([x + .5, y + .5])) for (const d of Object.keys(DIRS) as Side[]) {
      const q: Pt = [x + .5 + DIRS[d][0], y + .5 + DIRS[d][1]];
      // From the middle of a wall rather than its corner.
      if (!has(a, q) && (!ask.from || d === ask.from)) starts.push({ p: [x + .5, y + .5], d, g: Math.abs(d === 'n' || d === 's' ? x + .5 - (x0 + x1) / 2 : y + .5 - (y0 + y1) / 2) * .3 + askew(a, [x + .5, y + .5], d) });
    } }
  const goals = [...(ask.via ?? []).map(mid), b];
  for (const goal of goals) {
    const best = new Map<string, number>(), open = [...starts], done: Node[] = [], first = starts;
    while (open.length && !done.length) {
      let i = 0; for (let j = 1; j < open.length; j++) if (open[j]!.g < open[i]!.g) i = j;
      const n = open.splice(i, 1)[0]!;
      if (typeof goal === 'string' ? has(goal, n.p) : cell(n.p) === cell(goal) && !first.includes(n)) { done.push(n); break; }
      for (const d of Object.keys(DIRS) as Side[]) {
        if (first.includes(n) && !n.was && d !== n.d) continue;
        if (DIRS[d][0] === -DIRS[n.d][0] && DIRS[d][1] === -DIRS[n.d][1] && n.was) continue;
        const p: Pt = [n.p[0] + DIRS[d][0], n.p[1] + DIRS[d][1]], into = typeof goal === 'string' && has(goal, p);
        if (p[0] < lo[0] || p[1] < lo[1] || p[0] > hi[0] || p[1] > hi[1] || (at(p) === 2 && !into) || (into && (d !== n.d || (ask.to && DIRS[d][0] !== -DIRS[ask.to][0]) || (ask.to && DIRS[d][1] !== -DIRS[ask.to][1])))) continue;
        const g = n.g + 1 + (d === n.d ? 0 : 2) + (into ? askew(goal, p, d) : at(p) === 1 ? .2 : beside(p) * .8), k = `${cell(p)}${d}`;
        if (g < (best.get(k) ?? Infinity)) { best.set(k, g); open.push({ p, d, g, was: n }); }
      }
    }
    if (!done[0]) return null;
    starts = [done[0]];
  }
  const line: Pt[] = []; for (let n: Node | undefined = starts[0]; n; n = n.was) line.unshift(n.p);
  return line.filter((p, i) => !i || i === line.length - 1 || line[i + 1]![0] - p[0] !== p[0] - line[i - 1]![0] || line[i + 1]![1] - p[1] !== p[1] - line[i - 1]![1]);
}
/** A passage's floor along its line. */
export const passage = (line: Pt[], w: number, rough: boolean): Pt[] => (rough ? roughen(band(line, w, true)) : band(line, w));
export const wallItems = (items: Item[], id: () => string): Wall[] => partyWalls(items).map((s) => ({ id: id(), t: 'wall', of: '=', pts: [[s[0], s[1]], [s[2], s[3]]] }));
