// Lays out a town, a village or a castle by command, on the ground lay.ts gives it. Every length is in squares from the north-west corner.
//   map ID name="..." square="10 feet" land="60x50" town="yes" ground="grassland"     ground="solid" for a cavern, whose floor is then laid with ground cavern
//   all of lay.ts: ground, rise, river, place, put, text, move, remove, answer. ground KIND "name" may also be within="WALL", all a wall shuts in
//   street "Name" via="x,y CODE x,y" width=2 made=earth|stone|boards|bridge|track          a CODE is that place's door
//   wall "Name" via="x,y ..." kind=stone|inner|palisade|fence|hedge|bank|rubble close="yes"
//   gate CODE "Name" wall="Name" at="x,y" width=2 door=double|portcullis|arch|... towers=2      it stands on the wall, where `at` is nearest; towers= how wide each of two is
//   building CODE "Name" kind=inn at="x,y" size="5x3" turn=0 door=south shape=rect|round|octagon      at= its north-west corner, before it is turned about its middle
//   building CODE "Name" kind=inn on="Street" at="x,y" size="5x3" set=0.3                  its front, 5 long, along the street nearest `at`, on that side of it
//   wing CODE at= size= kind= turn=      cellar CODE "Name" at= size= high=      door CODE at="x,y"      another part, a room below, another door; high= is a cellar's floor in feet, ten under the ground where nothing is said
//   open CODE "Name" kind=yard at= size= | points=  round="yes" turn=                       a place with no roof
//   homes on="Street" count=8 side=both|north|... from=0 to=1 size="2x2.5" kind=home       as many as fit, clear of all that is there: lay them last
//   exit "to where" at="x,y" turn=90 of=CODE                                               where a way leaves the map; turn= the way it goes, 0 north
import { boxOf, dist, inRing, lineDistance, moveItem, nearestOnSeg, rect, ringSegs, round } from '../lib/geo';
import type { House, Item, Pt, Wall } from '../lib/model';
import { BUILDINGS, DOORS, MARKS, PAVINGS, RAMPARTS, SOLID, TOWN_GROUNDS, WET } from './catalog';
import { groundAt } from './country';
import { box, isPt, pt, pts, spin, type Line } from './design';
import { Country } from './lay';
import { those } from './paint';
import { along, thickOf } from './town';

const WIND: Record<string, Pt> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };
const oneOf = (v: string, all: Map<string, unknown>, what: string) => { if (!all.has(v)) throw new Error(`there is no ${what} "${v}": ${[...all.keys()].join(', ')}`); return v; };
const longOf = (l: Pt[]) => l.slice(1).reduce((n, p, i) => n + dist(p, l[i]!), 0);
/** Whether two outlines share any ground, or come nearer than `by`. */
export function crowd(a: Pt[], b: Pt[], by = 0): boolean {
  const [p, q] = [boxOf(a), boxOf(b)]; if (p[0] > q[2] + by || q[0] > p[2] + by || p[1] > q[3] + by || q[1] > p[3] + by) return false;
  return a.some((v) => inRing(b, ...v)) || b.some((v) => inRing(a, ...v)) || ringSegs(a).some((s) => ringSegs(b).some((t) => { const d = Math.min(nearestOnSeg(s, t[0], t[1]).d, nearestOnSeg(t, s[0], s[1]).d); return d < by - 1e-9 || cuts(s, t); }));
}
const cuts = (s: number[], t: number[]) => { const z = (a: number, b: number, c: number, d: number, e: number, f: number) => (c - a) * (f - b) - (d - b) * (e - a), [a, b, c, d] = s as [number, number, number, number], [e, f, g, h] = t as [number, number, number, number]; return z(a, b, c, d, e, f) * z(a, b, c, d, g, h) < -1e-9 && z(e, f, g, h, a, b) * z(e, f, g, h, c, d) < -1e-9; };

export class Town extends Country {
  protected override names = 'map look ground rise sink roll river street wall gate building wing cellar door open homes exit place put text name move remove answer';
  protected override grain = { wave: .16, step: .5 };
  protected override _rings(name: string): Pt[][] { const w = this.#wall(name); return w ? [w.pts] : super._rings(name); }
  #wall(name: string): Wall | undefined { return those(this.map.items, 'wall').find((w) => w.name === name); }
  #street(name: string) { const r = those(this.map.items, 'road').find((x) => x.name === name); if (!r) throw new Error(`there is no street "${name}" yet`); return r; }
  #houses(code: string) { return those(this.map.items, 'house').filter((h) => h.of === code); }
  #free(code: string) { if (code && those(this.map.items, 'key').some((k) => k.n === code)) throw new Error('it is on the map already: move it, or remove it first'); }
  #name(code: string, name: string, [x, y]: Pt, high?: unknown) { if (code) this._add({ t: 'key', n: code, name, note: '', x, y, ...(high === undefined ? {} : { high: Number(high) }) }); }
  /** Where people go in: a place's door, or its middle. */
  #way(code: string): Pt { const door = this.#houses(code).flatMap((h) => h.doors ?? [])[0]; if (door) return door; const k = this._key(code); return [k.x, k.y]; }
  #course = (v: unknown): Pt[] => String(v ?? '').trim().split(/\s+/).filter(Boolean).map((t) => (isPt(t) ? pt(t, 'via') : this.#way(t)));

  protected override _do(l: Line) {
    const p = l.props, first = String(l.args[0] ?? ''), second = String(l.args[1] ?? '');
    switch (l.name) {
      case 'map': super._do(l); this.map.land = { ...this.map.land!, town: true }; return;
      case 'ground': return super._do(TOWN_GROUNDS.get(first)?.built ? { ...l, props: built(p) } : p.within && !p.points && !p.size && !p.along && !p.around ? l : { ...l, props: { rough: .8, ...p } });
      case 'street': {
        const line = this.#course(p.via); if (line.length < 2) throw new Error('via= needs two points or more');
        this._add({ t: 'road', pts: p.straight === 'yes' ? line : bent(line), kind: oneOf(String(p.made ?? 'earth'), PAVINGS, 'paving'), w: Number(p.width ?? (p.made === 'track' ? .6 : 2)), ...(first ? { name: first } : {}) }); return;
      }
      case 'wall': { const line = this.#course(p.via); if (line.length < 2) throw new Error('via= needs two points or more'); this._add({ t: 'wall', pts: p.close === 'yes' ? [...line, line[0]!] : line, kind: oneOf(String(p.kind ?? 'stone'), RAMPARTS, 'wall'), ...(first ? { name: first } : {}) }); return; }
      case 'gate': {
        this.#free(first); const name = String(p.wall ?? ''), w = this.#wall(name); if (!w) throw new Error(`there is no wall "${name}" yet`); const kind = String(p.door ?? 'double'); if (!DOORS.some((d) => d.id === kind)) throw new Error(`"${kind}" is no door`);
        const near = pt(p.at, 'at'), s = ringSegs(w.pts, false).reduce((a, b) => (nearestOnSeg(b, ...near).d < nearestOnSeg(a, ...near).d ? b : a)), at = nearestOnSeg(s, ...near).p, a = Math.atan2(s[3] - s[1], s[2] - s[0]), wide = Number(p.width ?? 1.5), of = first ? { of: first } : {};
        this._add({ t: 'door', kind, x: at[0], y: at[1], a: (((a * 180) / Math.PI) % 180 + 180) % 180, w: wide, ...of }); this.#name(first, second, at);
        if (p.towers) { const r = Number(p.towers) / 2, off = wide / 2 + r; for (const way of [-1, 1]) { const c: Pt = [at[0] + Math.cos(a) * off * way, at[1] + Math.sin(a) * off * way]; this._add({ t: 'house', kind: 'tower', pts: p.square === 'yes' ? rect([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]).map(spin((a * 180) / Math.PI, c)) : round([c[0] - r, c[1] - r], [c[0] + r, c[1] + r], 1), ...of }); } }
        return;
      }
      case 'building': { this.#free(first); const { ring, door } = this.#plot(l); this._add({ t: 'house', kind: oneOf(String(p.kind ?? 'home'), BUILDINGS, 'building'), pts: ring, ...(door ? { doors: [door] } : {}), ...(first ? { of: first } : {}) }); this.#name(first, second, centre(ring)); return; }
      case 'wing': { const main = this.#houses(first)[0]; if (!main) throw new Error(`there is no building ${first} yet`); this._add({ t: 'house', kind: p.kind ? oneOf(String(p.kind), BUILDINGS, 'building') : main.kind, pts: this.#plot({ ...l, props: { ...p, door: p.door ?? 'none' } }).ring, of: first }); return; }
      case 'cellar': { this.#free(first); const { ring } = this.#plot({ ...l, props: { ...p, door: 'none' } }); this._add({ t: 'house', kind: 'cellar', pts: ring, of: first }); this.#name(first, second, centre(ring), p.high); return; }
      case 'door': { const at = pt(p.at, 'at'), h = this.#houses(first).sort((a, b) => lineDistance(a.pts, ...at, true) - lineDistance(b.pts, ...at, true))[0]; if (!h) throw new Error(`there is no building ${first} yet`); const q = ringSegs(h.pts).map((s) => nearestOnSeg(s, ...at)).reduce((a, b) => (b.d < a.d ? b : a)).p; this.map.items = this.map.items.map((i) => (i.id === h.id ? { ...h, doors: [...(h.doors ?? []), q] } : i)); return; }
      case 'open': {
        this.#free(first); const kind = String(p.kind ?? 'yard'), rings = this._shape(TOWN_GROUNDS.get(kind)?.built ? built(p) : { rough: .8, ...p }, l); super._do({ name: 'ground', args: [kind], props: { points: rings[0]!.map((q) => q.join(',')).join(' '), sharp: 'yes', rough: 0 }, children: [] });
        const laid = this.map.items[this.map.items.length - 1]!; this.map.items = [...this.map.items.slice(0, -1), { ...laid, of: first }]; this.#name(first, second, centre((laid as { pts: Pt[] }).pts)); return;
      }
      case 'homes': return this.#homes(l);
      case 'exit': { const at = pt(p.at, 'at'); if (!MARKS.has(String(p.mark ?? 'way-out'))) throw new Error(`there is no mark "${p.mark}"`); this._add({ t: 'symbol', kind: String(p.mark ?? 'way-out'), x: at[0], y: at[1], a: Number(p.turn ?? 0), s: 1, to: first, ...(p.of ? { of: String(p.of) } : {}) }); return; }
      case 'move': { const k = this._key(first), [dx, dy] = p.to ? pt(p.to, 'to').map((v, n) => v - (n ? k.y : k.x)) as Pt : pt(p.by, 'by'); this.map.items = this.map.items.map((i) => { if (!((i.t === 'key' && i.n === first) || i.of === first)) return i; const j = structuredClone(i) as Item; moveItem(j, dx, dy); return j; }); return; }
      default: super._do(l);
    }
  }
  /** A building's outline and its door, placed by its corner or by the street it fronts. */
  #plot(l: Line): { ring: Pt[]; door: Pt | null } {
    const p = l.props, side = String(p.door ?? (p.on ? 'front' : 'south'));
    if (p.points) { const ring = pts(p.points, 'points'), c = centre(ring), w = WIND[side]; return { ring, door: w ? cast(ring, c, w) : null }; }
    const m = /^([\d.]+)x([\d.]+)$/.exec(String(p.size)); if (!m) throw new Error(`size: "${p.size}" is not a size such as "5x3"`);
    const w = +m[1]!, d = +m[2]!; if (!p.on) { const [a, b] = box(l, l.name), mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], t = spin(Number(p.turn ?? 0), mid), ring = (p.shape === 'round' ? round(a, b, 1) : p.shape === 'octagon' ? round(a, b, 8) : rect(a, b)).map(t), o = WIND[side]; if (side !== 'none' && !o) throw new Error(`door="${side}": say north, east, south, west or none`); return { ring, door: o ? cast(ring, mid, dir(t, mid, o)) : null }; }
    const r = this.#street(String(p.on)), want = pt(p.at, 'at'), q = front(r.pts, want);
    return standing(q.p, q.u, q.side, (r.w ?? 1) / 2 + Number(p.set ?? .3), w, d, String(p.shape ?? 'rect'), side === 'none');
  }
  #homes(l: Line) {
    const p = l.props, r = this.#street(String(p.on)), kind = oneOf(String(p.kind ?? 'home'), BUILDINGS, 'building'), [w, d] = String(p.size ?? '2.5x2').split('x').map(Number) as [number, number], long = longOf(r.pts), gap = Number(p.gap ?? .6), sides = p.side === undefined || p.side === 'both' ? null : WIND[String(p.side)], want = Number(p.count ?? 6); if (sides === undefined) throw new Error(`side="${p.side}": say both, north, east, south or west`);
    const seed = [...`${p.on}${p.side ?? ''}${p.seed ?? ''}`].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7), rnd = (n: number) => { const h = Math.sin(seed * 1.7 + n * 12.9898) * 43758.5453; return h - Math.floor(h); }, far = Number(p.to ?? 1) * long; let got = 0, at = Number(p.from ?? 0) * long + w * .6, n = 0; const next: Record<number, number> = { [-1]: at, 1: at };
    while (got < want && at < far - w * .4) {
      for (const side of [-1, 1] as const) {
        if (got >= want || next[side]! > at) continue; const a = along(r.pts, at, at + .02), q = a[0], b = a[a.length - 1]; if (!q || !b || a.length < 2) continue; const u: Pt = [(b[0] - q[0]) / dist(q, b), (b[1] - q[1]) / dist(q, b)], out: Pt = [-u[1] * side, u[0] * side]; if (sides && out[0] * sides[0] + out[1] * sides[1] < .3) continue;
        const ww = w * (.88 + rnd(n) * .24), dd = d * (.88 + rnd(n + 50) * .24), lot = standing(q, u, side, (r.w ?? 1) / 2 + Number(p.set ?? .4) + rnd(n + 90) * .35, ww, dd, 'rect', false, (rnd(n + 7) - .5) * Number(p.lean ?? 6)); n++;
        if (!this.#room(lot.ring)) continue; this._add({ t: 'house', kind, pts: lot.ring, doors: [lot.door!] }); got++; next[side] = at + ww + gap + rnd(n + 200) * gap;
      }
      at += .25;
    }
    if (got < want) throw new Error(`only ${got} of ${want} find room: ask for fewer, or give the street more ground`);
  }
  /** Whether a home can stand there: on dry open ground, clear of roofs, streets, walls and places without a roof. */
  #room(ring: Pt[]): boolean {
    const laid = those(this.map.items, 'ground'), [w, h] = this.map.land!.size, near = (line: Pt[], by: number) => ring.some((q) => lineDistance(line, ...q) < by) || line.some((q) => inRing(ring, ...q)) || ringSegs(line, false).some((s) => ringSegs(ring).some((t) => cuts(s, t)));
    if (ring.some(([x, y]) => x < .3 || y < .3 || x > w - .3 || y > h - .3)) return false;
    if ([...ring, centre(ring)].some((q) => { const g = groundAt(this.map, ...q, laid); return WET.has(g) || g === SOLID; })) return false;
    return !this.map.items.some((i) => (i.t === 'house' ? i.kind !== 'cellar' && crowd(ring, i.pts, .3) : i.t === 'road' ? near(i.pts, (i.w ?? 1) / 2 + .1) : i.t === 'river' ? near(i.pts, (i.w ?? 1) / 2 + .4) : i.t === 'wall' ? near(i.pts, thickOf(this.map, i) / 2 + .4) : i.t === 'ground' && (i.of || TOWN_GROUNDS.get(i.kind)?.built) && !laid.some((g) => g === i && g.pts.length > 3 && covers(g.pts, ring)) ? crowd(ring, i.pts, .15) : i.t === 'symbol' ? dist([i.x, i.y], centre(ring)) < 1.4 : false));
  }
}
/** A line through its points without a corner. */
const bent = (l: Pt[]): Pt[] => (l.length < 3 ? l : [l[0]!, ...l.slice(1).flatMap((b, i): Pt[] => { const a = l[i]!, p = l[Math.max(0, i - 1)]!, q = l[Math.min(l.length - 1, i + 2)]!, n = Math.max(2, Math.ceil(dist(a, b) / 1.5)); return Array.from({ length: n }, (_, j): Pt => { const t = (j + 1) / n; return [0, 1].map((k) => .5 * (2 * a[k]! + (b[k]! - p[k]!) * t + (2 * p[k]! - 5 * a[k]! + 4 * b[k]! - q[k]!) * t * t + (3 * a[k]! - p[k]! - 3 * b[k]! + q[k]!) * t ** 3)) as Pt; }); })]);
/** Ground that a home stands on whole, as a yard laid inside all of a wall. */
const covers = (big: Pt[], small: Pt[]) => { const b = boxOf(big); return (b[2] - b[0]) * (b[3] - b[1]) > 250 && small.every((q) => inRing(big, ...q)); };
/** What people lay out is straight, and square where nothing else is said. */
const built = (p: Line['props']): Line['props'] => ({ sharp: 'yes', rough: 0, ...p, ...(p.size ? { shape: p.round === 'yes' ? 'round' : 'rect' } : {}) });
const centre = (r: Pt[]): Pt => { const b = boxOf(r), m: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; if (inRing(r, ...m)) return m; let best = r[0]!, most = -1; for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) { const q: Pt = [b[0] + ((b[2] - b[0]) * i) / 16, b[1] + ((b[3] - b[1]) * j) / 16], d = inRing(r, ...q) ? lineDistance(r, ...q, true) : -1; if (d > most) { most = d; best = q; } } return best; };
const dir = (t: (p: Pt) => Pt, o: Pt, w: Pt): Pt => { const q = t([o[0] + w[0], o[1] + w[1]]); return [q[0] - o[0], q[1] - o[1]]; };
/** Where a line from inside an outline meets it. */
function cast(ring: Pt[], from: Pt, u: Pt): Pt { let q = from; for (let d = 0; d < 200; d += .02) { const n: Pt = [from[0] + u[0] * d, from[1] + u[1] * d]; if (!inRing(ring, ...n)) break; q = n; } return ringSegs(ring).map((s) => nearestOnSeg(s, ...q)).reduce((a, b) => (b.d < a.d ? b : a)).p; }
/** The point of a street nearest to a place, which way the street runs there, and on which side the place lies. */
function front(line: Pt[], at: Pt): { p: Pt; u: Pt; side: 1 | -1 } { const s = ringSegs(line, false).reduce((a, b) => (nearestOnSeg(b, ...at).d < nearestOnSeg(a, ...at).d ? b : a)), l = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1, u: Pt = [(s[2] - s[0]) / l, (s[3] - s[1]) / l], p = nearestOnSeg(s, ...at).p; return { p, u, side: (at[0] - p[0]) * -u[1] + (at[1] - p[1]) * u[0] >= 0 ? 1 : -1 }; }
/** A building with its front along a street. */
function standing(p: Pt, u: Pt, side: 1 | -1, off: number, w: number, d: number, shape: string, blind = false, lean = 0): { ring: Pt[]; door: Pt | null } {
  const n: Pt = [-u[1] * side, u[0] * side], at = (a: number, b: number): Pt => [p[0] + u[0] * a + n[0] * (off + b), p[1] + u[1] * a + n[1] * (off + b)], mid = at(0, d / 2), t = spin(lean, mid);
  const ring = (shape === 'round' || shape === 'octagon' ? round([-w / 2, 0], [w / 2, d], shape === 'round' ? 1 : 8).map(([a, b]) => at(a, b)) : [at(-w / 2, 0), at(w / 2, 0), at(w / 2, d), at(-w / 2, d)]).map(t); return { ring, door: blind ? null : cast(ring, mid, [p[0] - mid[0], p[1] - mid[1]].map((v) => v / dist(p, mid)) as Pt) };
}
export type { House };
