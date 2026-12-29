// Draws a dungeon by command: rooms, the ways between them, and what stands in them, each said in squares, east and then south.
// A command does what it says and nothing more. Where a map goes is for whoever gives the commands to decide.
//   A way's `door` stands at its first room, `doors` at each end; rooms that touch share one.
//   room A "Hall" at="2,3" size="6x4" shape=round     way A B via="9,5" doors="arch, locked"     put chest in=A at=north-east
import { band, boxOf, dist, floorOf, inFloor, inRing, moveItem, nearestOnSeg, rect, ringSegs, roughen, round, type Seg } from '../lib/geo';
import { newMap, type GameMap, type Item, type Key, type Pt, type Shape } from '../lib/model';
import { DOORS, MARKS } from './catalog';
import type { Answer } from './file';
import { manner } from './items';
import { those } from './paint';
import { longOf, meet, shared, stretch } from './read';

export interface Line { name: string; args: unknown[]; props: Record<string, unknown>; children: Line[] }
/** A way between two rooms that touch, with no door in it. */
interface Hole { a: string; b: string; at: Pt; wide: number }

type Wind = 'north' | 'east' | 'south' | 'west';
const OUT: Record<Wind, Pt> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }, TURN: Record<Wind, number> = { north: 0, east: 90, south: 180, west: 270 };
const isWind = (s: string): s is Wind => s in OUT;
export const pt = (v: unknown, what: string): Pt => { const m = /^\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*$/.exec(String(v)); if (!m) throw new Error(`${what}: "${v}" is not a place such as "4,7.5"`); return [+m[1]!, +m[2]!]; };
export const isPt = (v: unknown) => /^\s*-?[\d.]+\s*,\s*-?[\d.]+\s*$/.test(String(v));
export const pts = (v: unknown, what: string) => String(v).trim().split(/\s+(?=-?[\d.]+\s*,)/).map((p) => pt(p, what));
const words = (v: unknown) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
export const box = (l: Line, what: string): [Pt, Pt] => { const a = pt(l.props.at, `${what} at`), m = /^([\d.]+)x([\d.]+)$/.exec(String(l.props.size)); if (!m) throw new Error(`${what} size: "${l.props.size}" is not a size such as "6x4"`); return [a, [a[0] + +m[1]!, a[1] + +m[2]!]]; };
export const spin = (deg: number, [cx, cy]: Pt) => { const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t); return ([x, y]: Pt): Pt => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]; };
const NAMES = 'map look room add cut way exit put pillars area wall text move turn remove name use answer';

/** A room's outline in the box it is given. */
function outline(shape: string, a: Pt, b: Pt): { form: Shape['form']; pts: Pt[] } {
  const [x0, y0, x1, y1] = [a[0], a[1], b[0], b[1]], w = x1 - x0, h = y1 - y0, c = Math.min(w, h) * .29, poly = (p: Pt[]) => ({ form: 'poly' as const, pts: p }), arc = (cx: number, cy: number, rx: number, ry: number, from: number) => Array.from({ length: 13 }, (_, i): Pt => { const t = ((from + (i / 12) * 180) * Math.PI) / 180; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
  switch (shape) {
    case 'rect': return { form: 'rect', pts: rect(a, b) };
    case 'round': return { form: 'round', pts: round(a, b, 1) };
    case 'octagon': return poly([[x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]]);
    case 'hexagon': return poly([[x0 + w / 4, y0], [x1 - w / 4, y0], [x1, y0 + h / 2], [x1 - w / 4, y1], [x0 + w / 4, y1], [x0, y0 + h / 2]]);
    case 'diamond': return poly([[x0 + w / 2, y0], [x1, y0 + h / 2], [x0 + w / 2, y1], [x0, y0 + h / 2]]);
    case 'cross': { const [p, q] = [w * .3, h * .3]; return poly([[x0 + p, y0], [x1 - p, y0], [x1 - p, y0 + q], [x1, y0 + q], [x1, y1 - q], [x1 - p, y1 - q], [x1 - p, y1], [x0 + p, y1], [x0 + p, y1 - q], [x0, y1 - q], [x0, y0 + q], [x0 + p, y0 + q]]); }
    // Rounded at the end named.
    case 'apse-north': return poly([[x1, y1], [x0, y1], ...arc(x0 + w / 2, y0 + w / 2, w / 2, w / 2, 180)]);
    case 'apse-south': return poly([[x0, y0], [x1, y0], ...arc(x0 + w / 2, y1 - w / 2, w / 2, w / 2, 0)]);
    case 'apse-east': return poly([[x0, y1], [x0, y0], ...arc(x1 - h / 2, y0 + h / 2, h / 2, h / 2, 270)]);
    case 'apse-west': return poly([[x1, y0], [x1, y1], ...arc(x0 + h / 2, y0 + h / 2, h / 2, h / 2, 90)]);
    // An uneven oval: the place alone decides how it bulges.
    case 'cave': return { form: 'cave', pts: rough(Array.from({ length: 11 }, (_, i): Pt => { const t = (i / 11) * Math.PI * 2, r = .8 + .2 * Math.abs(Math.sin(i * 2.4 + x0 * 1.7 + y0 * 3.1)); return [x0 + w / 2 + (w / 2) * r * Math.cos(t), y0 + h / 2 + (h / 2) * r * Math.sin(t)]; })) };
    default: throw new Error(`"${shape}" is no shape: rect, round, octagon, hexagon, diamond, cross, cave, or apse-north, -east, -south or -west`);
  }
}
/** Rounds the corners off a few points and gives them the wall of a cave. */
function rough(p: Pt[]): Pt[] { for (let n = 0; n < 2; n++) p = p.flatMap((a, i): Pt[] => { const b = p[(i + 1) % p.length]!; return [[a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]]; }); return roughen(p); }

export class Draft {
  map: GameMap; id = ''; answers: Answer[] = [];
  #holes: Hole[] = []; #n = 0; #settled = false;
  /** Starts from nothing, or from a map with its reading's openings, to change it. */
  constructor(map?: GameMap, openings: Hole[] = [], answers: Answer[] = []) { this.map = map ?? newMap('square', ''); this.id = map?.id ?? ''; this.#holes = openings; this.answers = answers; this.#n = this.map.items.length; }

  run(lines: Line[], patterns: Record<string, Line[]> = {}) {
    for (const l of lines) {
      try { this.#do(l, patterns); } catch (e) { throw new Error(`${l.name} ${l.args.join(' ')}: ${e instanceof Error ? e.message : e}`, { cause: e }); }
    }
    this.#settle(); return this;
  }
  // `as never`: what is added always has the parts of its own kind, which a spread of a union cannot show.
  #add(i: Record<string, unknown>) { this.map.items.push({ id: `d${this.#n++}`, ...i } as never); }
  #codes() { return those(this.map.items, 'key').map((k) => k.n); }
  #key(code: string): Key { const k = those(this.map.items, 'key').find((x) => x.n === code); if (!k) throw new Error(`there is no ${code} yet`); return k; }
  #parts(code: string) { return those(this.map.items, 'shape').filter((s) => s.of === code && s.form !== 'corridor'); }
  /** A place's floor, its cuts taken out. */
  #rings(code: string): Pt[][] { this.#key(code); return floorOf(this.#parts(code)); }
  #mine(code: string): Item[] { const r = this.#rings(code), on = (x: number, y: number) => inFloor(r, x, y); return this.map.items.filter((i) => (i.t === 'key' ? i.n === code : i.t === 'shape' ? i.of === code && i.form !== 'corridor' : i.of === code || ((i.t === 'symbol' || i.t === 'text') && on(i.x, i.y)))); }

  #do(l: Line, patterns: Record<string, Line[]>) {
    const p = l.props, first = l.args[0] === undefined ? '' : String(l.args[0]), second = l.args[1] === undefined ? undefined : String(l.args[1]);
    switch (l.name) {
      case 'map': {
        this.id = first || this.id; if (p.name) this.map.name = String(p.name);
        const m = /^([\d.]+) (\w+)$/.exec(String(p.square ?? '')); if (m) this.map.scale = { per: +m[1]!, unit: m[2]! };
        if (p.around === 'sea') this.map.around = 'sea'; if (p.at) { const at = String(p.at).split(',').map(Number); this.map.at = [at[0]!, at[1]!, at[2] ?? 0]; }
        return;
      }
      case 'look': { const { look } = manner({ look: p }); this.map.look = { ...this.map.look, ...look }; return; }
      case 'room': return this.#room(first, second, l);
      case 'add': case 'cut': {
        this.#key(first); const o = p.points ? { form: 'poly' as const, pts: pts(p.points, 'points') } : outline(String(p.shape ?? 'rect'), ...box(l, first));
        this.#add({ t: 'shape', ...o, of: first, ...(l.name === 'cut' ? { cut: true } : {}) }); return;
      }
      case 'way': return this.#way(first, second, l);
      case 'exit': {
        const kind = second ?? ''; if (!MARKS.has(kind)) throw new Error(`"${kind}" is no symbol for a way off the map, such as stairs-up, stairs-down, shaft-up, shaft-down, ladder, rope or chute`);
        const s = this.#spot(first, p, .55); this.#add({ t: 'symbol', kind, x: s.at[0], y: s.at[1], a: s.wall ? TURN[s.wall] : Number(p.turn ?? 0), s: .7, of: first, to: String(p.to ?? 'Out') }); return;
      }
      case 'put': {
        if (!MARKS.has(first)) throw new Error(`there is no "${first}": the symbols are ${[...MARKS.keys()].join(', ')}`);
        const code = String(p.in ?? ''), s = this.#spot(code, p, .5); this.#add({ t: 'symbol', kind: first, x: s.at[0], y: s.at[1], a: Number(p.turn ?? 0), s: Number(p.size ?? .6), of: code }); return;
      }
      case 'pillars': {
        const [x0, y0, x1, y1] = boxOf(this.#rings(first).flat()), cols = Number(p.across ?? 2), rows = Number(p.down ?? 2), edge = Number(p.edge ?? 1), at = (a: number, b: number, i: number, n: number) => (n < 2 ? (a + b) / 2 : a + edge + ((b - a - 2 * edge) * i) / (n - 1));
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const c: Pt = [at(x0, x1, i, cols), at(y0, y1, j, rows)]; if (inFloor(this.#rings(first), ...c)) this.#add({ t: 'symbol', kind: 'pillar', x: c[0], y: c[1], a: 0, s: .6, of: first }); }
        return;
      }
      case 'area': {
        const code = p.in ? String(p.in) : undefined;
        if (first === 'none' && code) { this.#key(code); this.map.items = this.map.items.filter((i) => !(i.t === 'area' && i.of === code)); return; }
        if (!['water', 'sky', 'gap', 'deck'].includes(first)) throw new Error('an area is water, sky, gap or deck, or none to clear a room of them');
        const shape = p.points ? pts(p.points, 'points') : p.at ? outline(String(p.shape ?? 'rect'), ...box(l, first)).pts : null;
        if (!code && !shape) throw new Error('say in= a room, or at= and size=, or points=');
        for (const r of shape ? [shape] : this.#parts(code!).filter((s) => !s.cut).map((s) => s.pts)) this.#add({ t: 'area', kind: first, pts: r, ...(code ? { of: code } : {}) });
        return;
      }
      case 'wall': return this.#add({ t: 'wall', pts: pts(p.points, 'points'), ...(p.in ? { of: String(p.in) } : {}) });
      case 'text': { const at = pt(p.at, 'at'); return this.#add({ t: 'text', x: at[0], y: at[1], text: first, size: Number(p.size ?? .6) }); }
      case 'name': this.#key(first).name = second ?? ''; return;
      case 'move': { const [dx, dy] = pt(p.by, 'by'); for (const i of this.#mine(first)) moveItem(i, dx, dy); this.#cutLoose(first); return; }
      case 'turn': { const b = boxOf(this.#rings(first).flat()), t = spin(Number(p.by ?? 90), [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]); for (const i of this.#mine(first)) turned(i, t, Number(p.by ?? 90)); this.#cutLoose(first); return; }
      case 'remove': {
        if (second !== undefined) { this.#unway(first, second); return; }
        const mine = new Set(this.#mine(first)); this.#cutLoose(first); this.map.items = this.map.items.filter((i) => !mine.has(i)); return;
      }
      case 'use': return this.#use(first, l, patterns);
      case 'answer': { this.answers = [...this.answers.filter((x) => x.must !== first), { must: first, answer: second ?? '', met: true }]; return; }
      default: throw new Error(`no such command; they are ${NAMES}`);
    }
  }

  #room(code: string, name: string | undefined, l: Line) {
    const p = l.props; if (!code) throw new Error('a room needs its code');
    if (this.#codes().includes(code)) throw new Error('it is drawn already: move it, or remove it first');
    let o = p.points ? { form: p.rough ? 'cave' as const : 'poly' as const, pts: p.rough ? rough(pts(p.points, 'points')) : pts(p.points, 'points') } : outline(String(p.shape ?? 'rect'), ...box(l, code));
    if (p.turn) { const b = boxOf(o.pts); o = { form: 'poly', pts: o.pts.map(spin(Number(p.turn), [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2])) }; }
    const b = boxOf(o.pts); let mid: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    // The middle of a bent room can lie outside it.
    if (!inRing(o.pts, ...mid)) for (let r = .5, found = false; r < 20 && !found; r += .5) for (let i = 0; i < 16 && !found; i++) { const q: Pt = [mid[0] + r * Math.cos((i * Math.PI) / 8), mid[1] + r * Math.sin((i * Math.PI) / 8)]; if (inRing(o.pts, ...q)) { mid = q; found = true; } }
    this.#add({ t: 'shape', ...o, of: code, ...(p.turn ? { turn: Number(p.turn) } : {}) });
    this.#add({ t: 'key', n: code, name: name ?? '', note: '', x: mid[0], y: mid[1], ...(p.high ? { high: Number(p.high) } : {}) });
    for (const k of ['water', 'sky'] as const) if (p[k]) this.#add({ t: 'area', kind: k, pts: o.pts, of: code });
  }

  /** A place in a room: a point, a corner, its middle, or against a wall so far along it. */
  #spot(code: string, p: Record<string, unknown>, inset: number): { at: Pt; wall?: Wind } {
    if (p.at !== undefined && isPt(p.at)) { const at = pt(p.at, 'at'); return { at, ...(p.against && isWind(String(p.against)) ? { wall: String(p.against) as Wind } : {}) }; }
    const rings = this.#rings(code), b = boxOf(rings.flat()), key = this.#key(code), mid: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], where = String(p.at ?? (p.against ? '' : 'centre'));
    if (p.against) {
      const w = String(p.against); if (!isWind(w)) throw new Error(`against="${w}": say north, east, south or west`);
      const f = Number(p.along ?? .5), flat = w === 'north' || w === 'south', q: Pt = flat ? [Math.min(b[2] - inset, Math.max(b[0] + inset, b[0] + (b[2] - b[0]) * f)), mid[1]] : [mid[0], Math.min(b[3] - inset, Math.max(b[1] + inset, b[1] + (b[3] - b[1]) * f))], hit = cast(rings, inFloor(rings, ...q) ? q : [key.x, key.y], OUT[w]);
      return { at: [hit[0] - OUT[w][0] * inset, hit[1] - OUT[w][1] * inset], wall: w };
    }
    if (where === 'centre') return { at: inFloor(rings, ...mid) ? mid : [key.x, key.y] };
    const parts = where.split('-'); if (!parts.every(isWind)) throw new Error(`at="${where}": say a point, centre, or a direction such as north or south-east`);
    const d = parts.reduce<Pt>((s, w) => [s[0] + OUT[w as Wind][0], s[1] + OUT[w as Wind][1]], [0, 0]), q: Pt = [d[0] ? (d[0] > 0 ? b[2] - inset - .1 : b[0] + inset + .1) : mid[0], d[1] ? (d[1] > 0 ? b[3] - inset - .1 : b[1] + inset + .1) : mid[1]];
    if (roomy(rings, q, inset)) return { at: q };
    const o: Pt = inFloor(rings, ...mid) ? mid : [key.x, key.y], l = dist(o, q) || 1, u: Pt = [(q[0] - o[0]) / l, (q[1] - o[1]) / l], hit = cast(rings, o, u), back = Math.min(dist(o, hit), inset + .15);
    return { at: [hit[0] - u[0] * back, hit[1] - u[1] * back] };
  }

  /** The long way: from a room to another, to a passage it joins, or off the map, bending where it is told to and squarely where it is not. */
  #way(a: string, b: string | undefined, l: Line) {
    const p = l.props, w = Number(p.width ?? 1), via = p.via ? pts(p.via, 'via') : [], doors = p.doors ? words(p.doors) : p.door ? [String(p.door)] : [], kind = (i: number) => { const k = doors[i] ?? 'none'; if (k !== 'none' && !DOORS.some((d) => d.id === k)) throw new Error(`"${k}" is no door: ${DOORS.map((d) => d.id).join(', ')} or none`); return k === 'none' ? null : k; };
    if (!b) throw new Error('say where it goes: a room, or a point such as "12,4" on another passage or off the map');
    this.#key(a); if (!isPt(b)) this.#key(b);
    if (!isPt(b) && !via.length && !p.from && !p.to && p.around === undefined) {
      const edges = this.#rings(a).flatMap((r) => this.#rings(b).flatMap((q) => shared(r, q))).map((s) => ({ s, l: Math.hypot(s[2] - s[0], s[3] - s[1]) })).sort((x, y) => y.l - x.l);
      if (edges.length) return this.#door(a, b, edges, l, kind(0));
    }
    const start = isWind(String(p.from)) ? String(p.from) as Wind : undefined, end = isWind(String(p.to)) ? String(p.to) as Wind : undefined, far: Pt = isPt(b) ? pt(b, 'to') : this.#middle(b);
    const facing = isPt(b) || via.length ? null : this.#facing(a, b, w), s = this.#mouth(a, start, via[0] ?? facing ?? far, w), e = isPt(b) ? { at: far, wall: undefined } : this.#mouth(b, end, via[via.length - 1] ?? (start ? null : facing && this.#facing(b, a, w)) ?? s.at, w);
    const stops: { at: Pt; wall?: Wind | undefined }[] = [s, ...via.map((at) => ({ at })), e]; let line: Pt[] = [s.at];
    for (let i = 1; i < stops.length; i++) line.push(...(p.straight ? [] : elbow(stops[i - 1]!.at, stops[i - 1]!.wall, stops[i]!.at, stops[i]!.wall, w)), stops[i]!.at);
    line = line.filter((q, i) => !i || dist(q, line[i - 1]!) > .02);
    if (line.length < 2) throw new Error('the two stand so close that there is no way to draw: let them touch, or move one');
    const said = /^(after|before) ([\d.]+)$/.exec(String(p.rough ?? '')), all = longOf(line), cut = said ? Math.min(all, Math.max(0, +said[2]!)) : 0, of = isPt(b) ? undefined : `${a}>${b}`;
    const piece = (q: Pt[], isRough: boolean, first: boolean, last: boolean) => {
      const course = isRough && p.wander ? wander(q, Number(p.wander) || .5) : q, reach = [first ? this.#reach(a, course, 0, w) : .02, last ? (isPt(b) ? 0 : this.#reach(b, course, 1, w)) : .02], on = extend(course, isRough ? reach.map((r) => Math.max(0, r - w / 2 + .1)) : reach);
      this.#add({ t: 'shape', form: 'corridor', line: course, w, pts: isRough ? roughen(band(on, w, true)) : floorAlong(on, w), ...(isRough ? { rough: true } : {}), ...(of ? { of } : {}) });
    };
    if (said && cut > .1 && cut < all - .1) { const before = said[1] === 'before'; piece(stretch(line, 0, cut), before, true, false); piece(stretch(line, cut, all), !before, false, true); }
    else piece(line, said ? (said[1] === 'after') === cut < .1 : !!p.rough, true, true);
    const drawn = those(this.map.items, 'shape').filter((q) => q.form === 'corridor');
    // Rough walls stray either side of their course, so a door between them is wider, to close the way.
    const wide = p.rough === 'yes' || p.rough === true ? w + .25 : w;
    if (kind(0)) this.#hang(kind(0)!, line[0]!, line[1]!, wide); if (kind(1) && !isPt(b)) this.#hang(kind(1)!, line[line.length - 1]!, line[line.length - 2]!, wide);
    if (p.out !== undefined) { const q = drawn[drawn.length - 1]!.line!, m = q[q.length - 1]!, n = q[q.length - 2]!; this.#add({ t: 'symbol', kind: 'way-out', x: m[0], y: m[1], a: (Math.atan2(m[0] - n[0], n[1] - m[1]) * 180) / Math.PI, s: w, to: String(p.out) }); }
  }
  /** A point in `b` that a straight passage from `a` can make for, where the two stand opposite each other. */
  #facing(a: string, b: string, w: number): Pt | null {
    const [p, q] = [boxOf(this.#rings(a).flat()), boxOf(this.#rings(b).flat())], mid = this.#middle(b);
    for (const i of [0, 1] as const) { const lo = Math.max(p[i], q[i]), hi = Math.min(p[i + 2]!, q[i + 2]!); if (hi - lo < w - .01) continue; const v = Math.min(hi - w / 2, Math.max(lo + w / 2, snap((lo + hi) / 2, w))); return i ? [mid[0], v] : [v, mid[1]]; }
    return null;
  }
  #middle(code: string): Pt { const k = this.#key(code); return [k.x, k.y]; }
  #hang(kind: string, at: Pt, next: Pt, w: number) { this.#add({ t: 'door', kind, x: at[0], y: at[1], a: (((Math.atan2(next[1] - at[1], next[0] - at[0]) * 180) / Math.PI + 90) % 180 + 180) % 180, w }); }
  /** A door or an opening in the wall two rooms share. */
  #door(a: string, b: string, edges: { s: Seg; l: number }[], l: Line, kind: string | null) {
    const at = l.props.at; let e = edges[0]!, f = typeof at === 'number' ? at : .5, w = Number(l.props.width ?? (kind && kind !== 'arch' ? .7 : 1));
    if (at !== undefined && isPt(at)) { const q = pt(at, 'at'); e = edges.reduce((m, x) => (nearestOnSeg(x.s, ...q).d < nearestOnSeg(m.s, ...q).d ? x : m)); f = ((q[0] - e.s[0]) * (e.s[2] - e.s[0]) + (q[1] - e.s[1]) * (e.s[3] - e.s[1])) / e.l ** 2; }
    w = Math.min(w, kind ? e.l - .2 : e.l); const m = (w / 2 + (kind ? .1 : 0)) / e.l; f = Math.min(1 - m, Math.max(m, f));
    let c: Pt = [e.s[0] + (e.s[2] - e.s[0]) * f, e.s[1] + (e.s[3] - e.s[1]) * f];
    // In the middle of a square, where the wall is long enough to have one.
    if (at === undefined && e.l >= 1) c = [Math.abs(e.s[2] - e.s[0]) > .5 && Math.abs(e.s[3] - e.s[1]) < .01 ? tidy(c[0], Math.min(e.s[0], e.s[2]), Math.max(e.s[0], e.s[2])) : c[0], Math.abs(e.s[3] - e.s[1]) > .5 && Math.abs(e.s[2] - e.s[0]) < .01 ? tidy(c[1], Math.min(e.s[1], e.s[3]), Math.max(e.s[1], e.s[3])) : c[1]];
    if (kind) this.#add({ t: 'door', kind, x: c[0], y: c[1], a: ((Math.atan2(e.s[3] - e.s[1], e.s[2] - e.s[0]) * 180) / Math.PI + 360) % 180, w }); else this.#holes.push({ a, b, at: c, wide: w });
  }
  /** Where a passage leaves a room's wall, making for `toward`. */
  #mouth(code: string, side: Wind | undefined, toward: Pt, w: number): { at: Pt; wall: Wind | undefined } {
    const rings = this.#rings(code), b = boxOf(rings.flat()), mid = this.#middle(code), m = w / 2, fits = (v: number, lo: number, hi: number) => v >= lo + m - .01 && v <= hi - m + .01;
    const wall = side ?? (fits(toward[0], b[0], b[2]) && !(toward[1] > b[1] && toward[1] < b[3]) ? (toward[1] < mid[1] ? 'north' : 'south') : fits(toward[1], b[1], b[3]) ? (toward[0] < mid[0] ? 'west' : 'east') : Math.max(b[0] - toward[0], toward[0] - b[2]) >= Math.max(b[1] - toward[1], toward[1] - b[3]) ? (toward[0] < mid[0] ? 'west' : 'east') : toward[1] < mid[1] ? 'north' : 'south');
    const flat = wall === 'north' || wall === 'south', [lo, hi] = flat ? [b[0], b[2]] : [b[1], b[3]], want = flat ? toward[0] : toward[1], v = fits(want, lo, hi) ? want : snap(flat ? mid[0] : mid[1], w), o = OUT[wall];
    // From the far side of the room looking out, the last wall is the one it leaves by.
    let q: Pt = flat ? [v, mid[1]] : [mid[0], v]; if (!inFloor(rings, ...q)) { const back = flat ? ringSegs([[v, b[1] - 1], [v, b[3] + 1]], false) : ringSegs([[b[0] - 1, v], [b[2] + 1, v]], false), hits = rings.flatMap((r) => ringSegs(r).flatMap((s) => { const h = meet(back[0]!, s); return h ? [h] : []; })); if (!hits.length) throw new Error(`no passage can leave ${code} by the ${wall} there`); q = hits.reduce((x, y) => ((y[0] - x[0]) * o[0] + (y[1] - x[1]) * o[1] > 0 ? y : x)); return { at: q, wall }; }
    return { at: cast(rings, q, o, true), wall };
  }
  /** How far a passage has to run on into a room for its corners to meet the wall, where that is slanted or curved. */
  #reach(code: string, line: Pt[], end: 0 | 1, w: number): number {
    const rings = this.#rings(code), [p, q] = end ? [line[line.length - 1]!, line[line.length - 2]!] : [line[0]!, line[1]!], l = dist(p, q) || 1, u: Pt = [(p[0] - q[0]) / l, (p[1] - q[1]) / l];
    for (let r = .02; r < 2; r += .04) if ([-1, 1].every((s) => { const c: Pt = [p[0] + u[0] * r - u[1] * (w / 2 - .02) * s, p[1] + u[1] * r + u[0] * (w / 2 - .02) * s]; return inFloor(rings, ...c); })) return r;
    return .02;
  }
  #cutLoose(code: string) {
    // The ways to a room that moves or goes are drawn for where it was.
    const gone = those(this.map.items, 'shape').filter((s) => s.form === 'corridor' && s.of?.split('>').includes(code)), rings = this.#parts(code).map((s) => s.pts), at = (x: number, y: number) => gone.some((g) => [g.line![0]!, g.line![g.line!.length - 1]!].some((e) => dist(e, [x, y]) < .3)) || rings.some((r) => ringSegs(r).some((s) => nearestOnSeg(s, x, y).d < .1));
    this.map.items = this.map.items.filter((i) => !gone.includes(i as Shape) && !(i.t === 'door' && at(i.x, i.y))); this.#holes = this.#holes.filter((h) => h.a !== code && h.b !== code);
  }
  #unway(a: string, b: string) {
    const same = (x?: string) => x === `${a}>${b}` || x === `${b}>${a}`, gone = those(this.map.items, 'shape').filter((s) => same(s.of)), edges = this.#rings(a).flatMap((r) => this.#rings(b).flatMap((q) => shared(r, q)));
    this.map.items = this.map.items.filter((i) => !gone.includes(i as Shape) && !(i.t === 'door' && (gone.some((g) => [g.line![0]!, g.line![g.line!.length - 1]!].some((e) => dist(e, [i.x, i.y]) < .3)) || edges.some((s) => nearestOnSeg(s, i.x, i.y).d < .1))));
    this.#holes = this.#holes.filter((h) => !(h.a === a && h.b === b) && !(h.a === b && h.b === a));
  }
  /** A ready layout, drawn in place, turned and given this map's codes. */
  #use(name: string, l: Line, patterns: Record<string, Line[]>) {
    const lines = patterns[name]; if (!lines) throw new Error(`there is no layout "${name}": ${Object.keys(patterns).join(', ')}`);
    const d = new Draft().run(lines), by = Number(l.props.turn ?? 0), at = pt(l.props.at, 'at'), codes = words(l.props.codes), theirs = d.#codes(), flip = !!l.props.flip;
    if (codes.length !== theirs.length) throw new Error(`it has ${theirs.length} rooms, and codes= gives ${codes.length}`);
    const to = new Map(theirs.map((c, i) => [c, codes[i]!])), rename = (s: string) => s.split('>').map((c) => to.get(c) ?? c).join('>'), t = spin(by, [0, 0]), f = (q: Pt): Pt => t(flip ? [-q[0], q[1]] : q), all = boxOf(those(d.map.items, 'shape').flatMap((s) => s.pts).map(f)), shift = (q: Pt): Pt => { const r = f(q); return [near(r[0] - all[0] + at[0]), near(r[1] - all[1] + at[1])]; };
    for (const i of d.map.items) { if (i.t === 'wall' && !i.of) continue; turned(i, shift, by, flip); if (i.of) i.of = rename(i.of); if (i.t === 'key') { i.n = to.get(i.n)!; i.name = ''; } this.#add({ ...i, id: `d${this.#n++}` }); }
    this.#holes.push(...d.#holes.map((h) => ({ ...h, a: to.get(h.a)!, b: to.get(h.b)!, at: shift(h.at) })));
  }

  /** Walls stand wherever two floors meet side by side, but for the openings and the mouths of passages. */
  #settle() {
    const bodies = [...this.#codes().map((c) => ({ code: c, rings: this.#rings(c), hall: undefined as Shape | undefined })), ...those(this.map.items, 'shape').filter((s) => s.form === 'corridor' && !s.rough).map((s) => ({ code: '', rings: [s.pts], hall: s as Shape | undefined }))], edges: { s: Seg; a: (typeof bodies)[number]; b: (typeof bodies)[number] }[] = [];
    bodies.forEach((a, i) => bodies.slice(0, i).forEach((b) => { const [p, q] = [boxOf(a.rings.flat()), boxOf(b.rings.flat())]; if (p[0] > q[2] + .1 || q[0] > p[2] + .1 || p[1] > q[3] + .1 || q[1] > p[3] + .1) return; for (const r of a.rings) for (const t of b.rings) for (const s of shared(r, t)) edges.push({ s, a, b }); }));
    this.map.items = this.map.items.filter((i) => !(i.t === 'wall' && !i.of && i.pts.length === 2 && edges.some(({ s }) => i.pts.every((q) => nearestOnSeg(s, ...q).d < .03))));
    for (const { s, a, b } of edges) {
      const l = Math.hypot(s[2] - s[0], s[3] - s[1]), u: Pt = [(s[2] - s[0]) / l, (s[3] - s[1]) / l], on = (q: Pt) => (q[0] - s[0]) * u[0] + (q[1] - s[1]) * u[1]; let runs: [number, number][] = [[0, l]];
      const open = (at: Pt, wide: number) => { const m = on(at); if (nearestOnSeg(s, ...at).d > .15) return; runs = runs.flatMap(([f, t]): [number, number][] => (m + wide / 2 <= f || m - wide / 2 >= t ? [[f, t]] : [[f, m - wide / 2], [m + wide / 2, t]])); };
      for (const h of this.#holes) if ((h.a === a.code && h.b === b.code) || (h.a === b.code && h.b === a.code)) open(h.at, h.wide);
      for (const h of [a.hall, b.hall]) if (h) for (const e of [h.line![0]!, h.line![h.line!.length - 1]!]) open(e, (h.w ?? 1) - .02);
      for (const [f, t] of runs) if (t - f > .05) this.#add({ t: 'wall', pts: [[s[0] + u[0] * f, s[1] + u[1] * f], [s[0] + u[0] * t, s[1] + u[1] * t]] });
    }
    this.#settled = true;
  }
  get ready() { return this.#settled; }
}

const near = (v: number) => Math.round(v * 1000) / 1000;
/** The middle of a passage so wide, set on whole squares. */
const snap = (v: number, w: number) => { const by = w >= 1 ? 1 : .5; return Math.round((v - w / 2) / by) * by + w / 2; };
const tidy = (v: number, lo: number, hi: number) => { const s = Math.floor(v) + .5; return s - lo >= .5 - 1e-6 && hi - s >= .5 - 1e-6 ? s : v; };
const roomy = (rings: Pt[][], [x, y]: Pt, by: number) => ([[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]] as Pt[]).every(([a, b]) => inFloor(rings, x + a * by * .9, y + b * by * .9));
/** The wall a line from inside a floor meets: the first, or the last there is. */
function cast(rings: Pt[][], from: Pt, u: Pt, last = false): Pt {
  const ray: Seg = [from[0], from[1], from[0] + u[0] * 500, from[1] + u[1] * 500], hits = rings.flatMap((r) => ringSegs(r).flatMap((s) => { const h = meet(ray, s); return h && dist(h, from) > 1e-6 ? [h] : []; })).sort((p, q) => dist(p, from) - dist(q, from));
  return hits[last ? hits.length - 1 : 0] ?? from;
}
/** The corners a passage turns between two points, leaving and meeting each wall squarely. */
function elbow(p: Pt, leaves: Wind | undefined, q: Pt, meets: Wind | undefined, w: number): Pt[] {
  if (Math.abs(p[0] - q[0]) < .01 || Math.abs(p[1] - q[1]) < .01) return [];
  const up = (d: Wind | undefined) => d === 'north' || d === 'south';
  if (leaves && meets && up(leaves) === up(meets)) { const v = up(leaves) ? snap((p[1] + q[1]) / 2, w) : snap((p[0] + q[0]) / 2, w); return up(leaves) ? [[p[0], v], [q[0], v]] : [[v, p[1]], [v, q[1]]]; }
  return leaves ? [up(leaves) ? [p[0], q[1]] : [q[0], p[1]]] : meets ? [up(meets) ? [q[0], p[1]] : [p[0], q[1]]] : [[q[0], p[1]]];
}
function extend(line: Pt[], by: number[]): Pt[] {
  const on = (p: Pt, q: Pt, r: number): Pt => { const l = dist(p, q) || 1; return [p[0] + ((p[0] - q[0]) / l) * r, p[1] + ((p[1] - q[1]) / l) * r]; }, n = line.length;
  return [on(line[0]!, line[1]!, by[0]!), ...line.slice(1, -1), on(line[n - 1]!, line[n - 2]!, by[1]!)];
}
/** A built passage's floor: straight sides, mitred corners and square ends. */
function floorAlong(line: Pt[], w: number): Pt[] {
  const u = (i: number): Pt => { const [p, q] = [line[i]!, line[i + 1]!], l = dist(p, q) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; }, n = line.length - 1;
  const side = (s: number) => line.map((p, i): Pt => { const a = u(Math.max(0, i - 1)), b = u(Math.min(n - 1, i)), k = Math.min(3, 1 / Math.max(.2, 1 + a[0] * b[0] + a[1] * b[1])) * (w / 2) * s; return [p[0] - (a[1] + b[1]) * k, p[1] + (a[0] + b[0]) * k]; });
  return [...side(-1), ...side(1).reverse()];
}
/** A natural passage: it strays from its course between its two ends. */
function wander(line: Pt[], by: number): Pt[] {
  const all = longOf(line), n = Math.max(1, Math.round(all / 1.6)), out: Pt[] = [line[0]!];
  for (let i = 1; i < n; i++) { const s = (i / n) * all, p = stretch(line, s, s)[0]!, q = stretch(line, s + .05, s + .05)[0]!, l = dist(p, q) || 1, h = Math.sin(p[0] * 7.13 + p[1] * 3.77 + i * 2.1) * by; out.push([p[0] - ((q[1] - p[1]) / l) * h, p[1] + ((q[0] - p[0]) / l) * h]); }
  return [...out, line[line.length - 1]!];
}
function turned(i: Item, f: (p: Pt) => Pt, by: number, flip = false) {
  if ('pts' in i) i.pts = i.pts.map(f); if (i.t === 'shape') { if (i.line) i.line = i.line.map(f); if (by % 90) i.turn = (i.turn ?? 0) + by; }
  if ('x' in i) { [i.x, i.y] = f([i.x, i.y]); if ('a' in i) i.a = (((flip ? -i.a : i.a) + by) % 360 + 360) % 360; }
}
export type { Hole };
