// Lays out open country by command: its ground, heights, waters, roads, regions and places, in squares from the north-west corner.
// Like design.ts for dungeons, a command does what it says; where a thing goes is for whoever gives it to decide.
//   map ID name="..." square="1 miles" land="24x54" ground="deep-water" step=100     its size, what lies under everything, and feet between contours
//   ground KIND "name" points="x,y x,y ..." | at= size= shape= (at= is its north-west corner) | along= wide= | around="name" by= | patches=N size=N     within= without= rough= sharp="yes"
//   rise | sink  at="x,y" | along= | points=   high= (or deep=) feet, wide= squares from there to level ground, steep=0 to 1     roll FEET within= size=
//   region CODE "Name" points= at=     place CODE "Name" at= mark= to=     river | road "name" via="x,y CODE x,y" width=     wall "name" via=     put MARK at= of=
import { boxOf, clipped, dist, grown, inFloor, inRing, lineDistance, nearestOnSeg, rect, ringSegs, round } from '../lib/geo';
import { newMap, type GameMap, type Item, type Key, type Pt } from '../lib/model';
import { isGround, MARKS, TERRAIN, WET } from './catalog';
import { dryOf, groundAt } from './country';
import { box, isPt, pt, pts, spin, type Line } from './design';
import type { Answer } from './file';
import { manner } from './items';
import { those } from './paint';
import { contours, gridFor, heightAt, reliefOf, thinned, type Grid } from './relief';

const NAMES = 'map look ground rise sink roll region place river road wall put text name move remove answer';
const hash = (x: number, y: number) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
/** Smooth unevenness from -1 to 1. The place alone decides it, so two edges drawn along each other stay together. */
export function uneven(x: number, y: number): number {
  const one = (px: number, py: number) => { const i = Math.floor(px), j = Math.floor(py), f = (t: number) => t * t * (3 - 2 * t), a = f(px - i), b = f(py - j); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
  return (one(x, y) * .55 + one(x * 2.3 + 9, y * 2.3 + 4) * .3 + one(x * 5.1 + 3, y * 5.1 + 7) * .15) * 2 - 1;
}
/** Corners rounded off, twice over. */
const eased = (p: Pt[], closed: boolean): Pt[] => { for (let n = 0; n < 2; n++) p = closed ? p.flatMap((a, i): Pt[] => { const b = p[(i + 1) % p.length]!; return [mix(a, b, .25), mix(a, b, .75)]; }) : [p[0]!, ...p.slice(1).flatMap((b, i): Pt[] => [...(i ? [mix(p[i]!, b, .25)] : []), ...(i < p.length - 2 ? [mix(p[i]!, b, .75)] : [])]), p[p.length - 1]!]; return p; };
const mix = (a: Pt, b: Pt, f: number): Pt => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
/** An edge as nature would leave it: every point strays by up to `by`. */
export function natural(p: Pt[], by: number, closed: boolean, wave = .9, step = .22): Pt[] {
  const out: Pt[] = [], stray = (x: number, y: number): Pt => [x + uneven(x * wave + 31, y * wave) * by * 1.6, y + uneven(x * wave, y * wave + 57) * by * 1.6];
  for (const s of ringSegs(p, closed)) { const n = Math.max(1, Math.ceil(Math.hypot(s[2] - s[0], s[3] - s[1]) / step)); for (let i = 0; i < n; i++) out.push(stray(s[0] + ((s[2] - s[0]) * i) / n, s[1] + ((s[3] - s[1]) * i) / n)); }
  if (!closed) { out[0] = p[0]!; out.push(p[p.length - 1]!); }
  return closed ? thinned(out, .035) : out;
}
type Raise = (g: Grid, at: (i: number, j: number) => { x: number; y: number }, wet: (n: number) => boolean) => void;

export class Country {
  protected names = NAMES;
  /** How finely nature's edges stray, against a square: the length of a wave and of a step. */
  protected grain = { wave: .9, step: .22 };
  map: GameMap; id = ''; answers: Answer[] = []; #n = 0; #raise: Raise[] = []; #step: number;
  constructor(map?: GameMap, answers: Answer[] = []) { this.map = map ?? { ...newMap('square', ''), land: { base: 'grassland', size: [20, 20] } }; this.id = map?.id ?? ''; this.answers = answers; this.#n = this.map.items.length; const h = [...new Set(those(this.map.items, 'contour').map((l) => l.high))].sort((a, b) => a - b); this.#step = h.length > 1 ? h[1]! - h[0]! : 100; }
  run(lines: Line[]) {
    for (const l of lines) { try { this._do(l); } catch (e) { throw new Error(`${l.name} ${l.args.join(' ')}: ${e instanceof Error ? e.message : e}`, { cause: e }); } }
    this.#settle(); return this;
  }
  protected _add(i: Record<string, unknown>) { this.map.items = [...this.map.items, { id: `d${this.#n++}`, ...i } as never]; }
  protected _key(code: string): Key { const k = those(this.map.items, 'key').find((x) => x.n === code); if (!k) throw new Error(`there is no ${code} yet`); return k; }
  /** The outlines a name stands for: a region, a named ground, or all the dry land. */
  protected _rings(name: string): Pt[][] {
    if (name === 'land') return dryOf(this.map); const r = [...those(this.map.items, 'border').filter((b) => b.of === name), ...those(this.map.items, 'ground').filter((g) => g.name === name)].map((i) => i.pts);
    if (!r.length) throw new Error(`there is no region or ground called "${name}" yet`); return r;
  }
  protected _shape(p: Line['props'], l: Line): Pt[][] {
    const rough = Number(p.rough ?? .25), ease = p.sharp !== 'yes', nature = (r: Pt[], by = rough, closed = true) => natural(r, by, closed, this.grain.wave, this.grain.step), made = (r: Pt[]) => [nature(ease ? eased(r, true) : r)];
    if (p.points) return made(pts(p.points, 'points'));
    if (p.along) { const w = Number(p.wide ?? 1) / 2, line = nature(eased(pts(p.along, 'along'), false), rough * .7, false); return made(ribbon(line, w)); }
    if (p.around) return this._rings(String(p.around)).flatMap((r) => grown(r, Number(p.by ?? 1)).flatMap((q) => [nature(q)]));
    if (p.patches) {
      const inside = this._rings(String(p.within ?? 'land')), b = boxOf(inside.flat()), size = Number(p.size ?? 1), out: Pt[][] = [], seed = [...`${l.args.join()}${p.within ?? ''}${p.seed ?? ''}`].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
      for (let i = 0; out.length < Number(p.patches) && i < 4000; i++) { const x = b[0] + (b[2] - b[0]) * hash(seed + i, 1), y = b[1] + (b[3] - b[1]) * hash(seed + i, 2), r = size * (.6 + hash(seed + i, 3) * .7) / 2; if (!inFloor(inside, x, y) || out.some((q) => inRing(q, x, y))) continue; out.push(natural(round([x - r * (.8 + hash(seed + i, 4) * .6), y - r], [x + r * (.8 + hash(seed + i, 5) * .6), y + r], 1), Math.max(rough, r * .35), true, 1.4 / Math.max(.6, r))); }
      return out;
    }
    if (p.size) { const [a, b] = box(l, l.name); let r = p.shape === 'rect' ? rect(a, b) : round(a, b, 1); if (p.turn) r = r.map(spin(Number(p.turn), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])); return p.shape === 'rect' ? made(r) : [nature(r)]; }
    if (p.within) return this._rings(String(p.within));
    throw new Error('say where: points=, at= and size=, along= and wide=, around= and by=, patches= and size=, or within=');
  }

  protected _do(l: Line) {
    const p = l.props, first = l.args[0] === undefined ? '' : String(l.args[0]), second = l.args[1] === undefined ? undefined : String(l.args[1]);
    const course = (v: unknown): Pt[] => String(v ?? '').trim().split(/\s+/).map((t) => { if (isPt(t)) return pt(t, 'via'); const k = this._key(t); return [k.x, k.y]; });
    switch (l.name) {
      case 'map': {
        this.id = first || this.id; if (p.name) this.map.name = String(p.name); const m = /^([\d.]+) (\w+)$/.exec(String(p.square ?? '')); if (m) this.map.scale = { per: +m[1]!, unit: m[2] === 'mile' ? 'miles' : m[2]! };
        if (p.ground && !isGround(String(p.ground))) throw new Error(`"${p.ground}" is no ground`); const size = /^([\d.]+)x([\d.]+)$/.exec(String(p.land ?? ''));
        this.map.land = { ...this.map.land, base: String(p.ground ?? this.map.land!.base), size: size ? [+size[1]!, +size[2]!] : this.map.land!.size }; if (p.step) this.#step = Number(p.step);
        if (p.at) { const at = String(p.at).split(',').map(Number); this.map.at = [at[0]!, at[1]!, at[2] ?? 0]; } return;
      }
      case 'look': this.map.look = { ...this.map.look, ...manner({ look: p }).look }; return;
      case 'ground': {
        if (!isGround(first)) throw new Error(`"${first}" is no ground: ${[...TERRAIN.keys()].join(', ')}`);
        let rings = this._shape(p, l); if (p.within && (p.points || p.size || p.along || p.around || p.patches)) rings = rings.flatMap((r) => clipped(r, this._rings(String(p.within)))); if (p.without) for (const w of String(p.without).split(',')) rings = rings.flatMap((r) => clipped(r, this._rings(w.trim()), true));
        // Dry ground asked for within a region keeps off its water.
        if (p.within && !WET.has(first)) { const land = dryOf(this.map); if (land.length) rings = rings.flatMap((r) => clipped(r, land)); }
        if (!rings.length) throw new Error('none of it lies there'); for (const r of rings) this._add({ t: 'ground', kind: first, pts: r, ...(second ? { name: second } : {}) }); return;
      }
      case 'rise': case 'sink': this.#raise.push(this.#lift(l)); if (first) { const c = p.at ? pt(p.at, 'at') : middle(pts(p.along ?? p.points, 'along')); this._add({ t: 'text', text: first, x: c[0], y: c[1], size: .6 }); } return;
      case 'roll': {
        const high = Number(l.args[0]), inside = this._rings(String(p.within ?? 'land')), wave = 1 / Number(p.size ?? 2);
        this.#raise.push((g, at) => { for (let n = 0; n < g.v.length; n++) { const { x, y } = at(n % g.cols, Math.floor(n / g.cols)); if (!inFloor(inside, x, y)) continue; const near = Math.min(1, Math.min(...inside.map((r) => lineDistance(r, x, y, true))) / 1.2); g.v[n]! += Math.max(0, uneven(x * wave + 5, y * wave + 11) + .35) * high * near; } }); return;
      }
      case 'region': {
        const within = p.within ? this._rings(String(p.within)) : null, all = this._shape({ ...p, within: undefined }, l).flatMap((r) => (within ? clipped(r, within) : [r])), r = all.sort((a, b) => span(b) - span(a))[0]; if (!r) throw new Error('none of it lies there');
        const at = p.at && !p.size ? pt(p.at, 'at') : middle(r); this._add({ t: 'border', pts: r, of: first }); this._add({ t: 'key', n: first, name: second ?? '', note: '', x: at[0], y: at[1] }); return;
      }
      case 'place': {
        if (those(this.map.items, 'key').some((k) => k.n === first)) throw new Error('it is on the map already: move it, or remove it first');
        const at = pt(p.at, 'at'), kind = String(p.mark ?? 'landmark'); if (!MARKS.has(kind)) throw new Error(`there is no mark "${kind}"`);
        this._add({ t: 'key', n: first, name: second ?? '', note: '', x: at[0], y: at[1] }); this._add({ t: 'symbol', kind, x: at[0], y: at[1], a: 0, s: .6, of: first, ...(p.to ? { to: String(p.to) } : {}) }); return;
      }
      case 'river': case 'road': {
        const line = course(p.via); if (line.length < 2) throw new Error('via= needs two points or more');
        this._add({ t: l.name, pts: natural(eased(line, false), Number(p.rough ?? (l.name === 'river' ? .22 : .1)), false, this.grain.wave, this.grain.step), ...(first ? { name: first } : {}), ...(p.width ? { w: Number(p.width) } : {}) }); return;
      }
      case 'wall': { const line = course(p.via); if (line.length < 2) throw new Error('via= needs two points or more'); this._add({ t: 'wall', pts: line, ...(first ? { of: first } : {}) }); return; }
      case 'put': { if (!MARKS.has(first)) throw new Error(`there is no mark "${first}"`); const at = pt(p.at, 'at'); this._add({ t: 'symbol', kind: first, x: at[0], y: at[1], a: Number(p.turn ?? 0), s: Number(p.size ?? .6), ...(p.of ? { of: String(p.of) } : {}), ...(p.to ? { to: String(p.to) } : {}) }); return; }
      case 'text': { const at = pt(p.at, 'at'); this._add({ t: 'text', text: first, x: at[0], y: at[1], size: Number(p.size ?? .6) }); return; }
      case 'name': { this.map.items = this.map.items.map((i) => (i.t === 'key' && i.n === first ? { ...i, name: second ?? '' } : i)); return; }
      case 'move': { this._key(first); const [dx, dy] = p.to ? pt(p.to, 'to').map((v, n) => v - (n ? this._key(first).y : this._key(first).x)) as Pt : pt(p.by, 'by'); this.map.items = this.map.items.map((i) => ((i.t === 'key' && i.n === first) || (i.t === 'symbol' && i.of === first) ? { ...i, x: i.x + dx, y: i.y + dy } : i)); return; }
      case 'remove': { const n = this.map.items.length; this.map.items = this.map.items.filter((i) => !((i.t === 'key' && i.n === first) || i.of === first || ('name' in i && i.t !== 'key' && i.name === first) || (i.t === 'text' && i.text === first))); if (n === this.map.items.length) throw new Error('there is nothing called that'); return; }
      case 'answer': this.answers = [...this.answers.filter((x) => x.must !== first), { must: first, answer: second ?? '', met: true }]; return;
      default: throw new Error(`no such command; they are ${this.names}`);
    }
  }
  /** Higher or lower ground round a point, a line or an outline. */
  #lift(l: Line): Raise {
    const p = l.props, down = l.name === 'sink', most = Number(down ? p.deep : p.high), wide = Number(p.wide ?? 1), steep = Math.min(.95, Number(p.steep ?? 0)), rough = Number(p.rough ?? (p.at ? Math.min(.2, wide * .08) : Math.min(.5, wide * .35))); if (!(most > 0) || !(wide > 0)) throw new Error(`say ${down ? 'deep' : 'high'}= in feet and wide= in squares`);
    const poly = p.points ? natural(eased(pts(p.points, 'points'), true), rough, true) : null, line = p.along ? eased(pts(p.along, 'along'), false) : p.at ? [pt(p.at, 'at')] : null; if (!poly && !line) throw new Error('say at=, along= or points=');
    const b = boxOf(poly ?? line!), inside = p.within ? this._rings(String(p.within)) : null;
    return (g, at) => {
      for (let n = 0; n < g.v.length; n++) {
        const { x, y } = at(n % g.cols, Math.floor(n / g.cols)); if (x < b[0] - wide * 1.6 || x > b[2] + wide * 1.6 || y < b[1] - wide * 1.6 || y > b[3] + wide * 1.6 || (inside && !inFloor(inside, x, y))) continue;
        const qx = x + uneven(x * .8 + 3, y * .8 + 71) * rough * 2, qy = y + uneven(x * .8 + 47, y * .8 + 13) * rough * 2, d = poly ? (inRing(poly, qx, qy) ? 0 : lineDistance(poly, qx, qy, true)) : lineDistance(line!, qx, qy), t = Math.min(1, Math.max(0, (d / wide - steep) / (1 - steep))); let f = 1 - t * t * (3 - 2 * t); if (!f) continue;
        // No ridge keeps one height or one width along its length.
        if (!down && !p.at && !this.map.land!.town) f *= 1 - Math.max(0, uneven(x * .55 + 17, y * .55 + 29) + .1) * .45;
        if (down) g.v[n] = Math.max(-1, g.v[n]! - most * f); else g.v[n] = Math.cbrt(g.v[n]! ** 3 + (most * f) ** 3);
      }
    };
  }
  /** Works out the heights again, once every command is done. */
  #settle() {
    const rivers = those(this.map.items, 'river'); if (!this.#raise.length) return;
    const was = reliefOf(this.map), g = gridFor(this.map.land!.size), laid = those(this.map.items, 'ground'), kind = Array.from(g.v, (_, n) => groundAt(this.map, (n % g.cols) * g.by, Math.floor(n / g.cols) * g.by, laid)), wet = (n: number) => WET.has(kind[n]!), at = (i: number, j: number) => ({ x: i * g.by, y: j * g.by });
    if (those(this.map.items, 'contour').length) g.v.set(was.v.map((h) => Math.max(0, h)));
    for (const r of this.#raise) r(g, at, wet); this.#raise = [];
    const inland = !WET.has(this.map.land!.base); for (let n = 0; n < g.v.length; n++) if (wet(n) && !inland) g.v[n] = -1;
    // A river runs down all its length, in a valley of its own making.
    for (const r of rivers) {
      let least = Infinity; const bed = r.pts.map((q) => (least = Math.min(least, Math.max(0, heightAt(g, ...q)))));
      for (let n = 0; n < g.v.length; n++) { const { x, y } = at(n % g.cols, Math.floor(n / g.cols)); let d = Infinity, h = 0; for (let i = 1; i < r.pts.length; i++) { const m = nearestOnSeg([...r.pts[i - 1]!, ...r.pts[i]!] as [number, number, number, number], x, y).d; if (m < d) { d = m; h = Math.min(bed[i - 1]!, bed[i]!); } } if (d < 1.5) g.v[n] = Math.min(g.v[n]!, h + Math.max(0, d - .15) * this.#step * 3.5); }
    }
    this.map.items = [...this.map.items.filter((i) => i.t !== 'contour'), ...contours(g, this.#step).map((l): Item => ({ id: `d${this.#n++}`, ...l }))];
  }
}
/** A band along a line, square to it, of half width `w`. */
function ribbon(line: Pt[], w: number): Pt[] {
  const side = (s: number) => line.map((p, i): Pt => { const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = dist(a, b) || 1, taper = Math.min(1, .45 + Math.min(i, line.length - 1 - i) * .25); return [p[0] - ((b[1] - a[1]) / l) * w * s * taper, p[1] + ((b[0] - a[0]) / l) * w * s * taper]; }); return [...side(1), ...side(-1).reverse()];
}
const span = (r: Pt[]) => { const b = boxOf(r); return (b[2] - b[0]) * (b[3] - b[1]); };
/** The point of an outline farthest from its edge, or the middle of a line. */
function middle(r: Pt[]): Pt { const b = boxOf(r); if (r.length < 3) return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; let best: Pt = r[0]!, most = -1; for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) { const q: Pt = [b[0] + ((b[2] - b[0]) * i) / 24, b[1] + ((b[3] - b[1]) * j) / 24]; if (!inRing(r, ...q)) continue; const d = lineDistance(r, ...q, true); if (d > most) { most = d; best = q; } } return best; }
