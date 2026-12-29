// Reads a dungeon off its drawing: its places, the ways between them, and what a visitor finds, in plain words. Whoever writes
// a place up reads this, so everything said here is measured from what is drawn and nothing else.
import { boxOf, dist, doorSeg, floorOf, inFloor, inRing, letsSight, lineDistance, nearestOnSeg, outlineSegs, ringSegs, type Box, type Seg } from '../lib/geo';
import type { Door, GameMap, Key, Pt, Shape, Sym } from '../lib/model';
import { doorKind, MARKS } from './catalog';
import { those } from './paint';
import { readTown } from './streets';
import { survey } from './survey';

export interface Place { code: string; name: string; at: Pt; box: Box; outline: Pt[][]; says: string[];
  /** In open country, feet above the sea or the lowest ground, to the nearest ten. */
  high?: number }
/** From one place to another, or to `off` the map, crossing no third. `doors` are those at its two ends, and `between` those along it. Lengths are in the map's unit. */
export interface Way { a: string; b: string; off?: string; doors: [string | null, string | null]; between: string[]; long: number; wide: number; line: Pt[]; says: string }
export interface Exit { from: string; kind: string; to: string; at: Pt }
export interface Reading { places: Place[]; ways: Way[]; exits: Exit[]; loops: number; faults: string[] }

// ---- words ----
const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const turnOf = (dx: number, dy: number) => (Math.atan2(dx, -dy) * 180) / Math.PI;
export const wind = (dx: number, dy: number) => WINDS[Math.round(turnOf(dx, dy) / 45 + 8) % 8]!;
const DOOR: Record<string, string> = { door: 'Door', double: 'Double door', arch: 'Archway', secret: 'Secret door', locked: 'Locked door', trapped: 'Trapped door', portcullis: 'Portcullis', oneway: 'One-way door', window: 'Window' };
const doorWord = (kind: string | null | undefined) => (kind ? DOOR[kind] ?? doorKind(kind).label : 'Opening');
export const and = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
export const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1), low = (s: string) => s.slice(0, 1).toLowerCase() + s.slice(1);
export const a = (s: string) => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${low(s)}`;
const same = (p: Pt, q: Pt, by = .02) => dist(p, q) < by;

// ---- outlines ----
/** A wall: a straight run of an outline, with the way out through it. */
interface Side { seg: Seg; long: number; out: Pt }
/** How far a corner stands from the line past it. */
const off = (q: Pt, p: Pt, r: Pt) => nearestOnSeg([...q, ...r] as Seg, ...p).d;
function sidesOf(ring: Pt[], inside: (x: number, y: number) => boolean): Side[] {
  // A corner is where the outline leaves the straight line on from the corner before.
  const pts: Pt[] = [], start = ring.findIndex((p, i) => off(ring[(i + ring.length - 1) % ring.length]!, p, ring[(i + 1) % ring.length]!) > .1), turned = start > 0 ? [...ring.slice(start), ...ring.slice(0, start)] : ring;
  turned.forEach((p, i) => { const was = pts[pts.length - 1]; if (!was || (!same(p, was, .005) && off(was, p, turned[(i + 1) % turned.length]!) > .006)) pts.push(p); });
  return ringSegs(pts).map((seg) => {
    const [x0, y0, x1, y1] = seg, long = Math.hypot(x1 - x0, y1 - y0) || 1e-9, n: Pt = [(y1 - y0) / long, (x0 - x1) / long], mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    return { seg, long, out: inside(mx + n[0] * .04, my + n[1] * .04) ? [-n[0], -n[1]] : n };
  });
}
/** Where two outlines run along each other with a floor on either side. */
export function shared(p: Pt[], q: Pt[]): Seg[] {
  const out: Seg[] = [];
  for (const s of ringSegs(p)) for (const t of ringSegs(q)) {
    const ux = s[2] - s[0], uy = s[3] - s[1], l = Math.hypot(ux, uy);
    if (l < .2) continue;
    const off = (x: number, y: number) => Math.abs((x - s[0]) * uy - (y - s[1]) * ux) / l, on = (x: number, y: number) => ((x - s[0]) * ux + (y - s[1]) * uy) / l;
    if (off(t[0], t[1]) > .02 || off(t[2], t[3]) > .02) continue;
    const [f, e] = [Math.max(0, Math.min(on(t[0], t[1]), on(t[2], t[3]))), Math.min(l, Math.max(on(t[0], t[1]), on(t[2], t[3])))];
    if (e - f < .2) continue;
    const mx = s[0] + (ux * (f + e)) / 2 / l, my = s[1] + (uy * (f + e)) / 2 / l, nx = (-uy / l) * .04, ny = (ux / l) * .04;
    if (inRing(p, mx + nx, my + ny) !== inRing(q, mx + nx, my + ny)) out.push([s[0] + (ux * f) / l, s[1] + (uy * f) / l, s[0] + (ux * e) / l, s[1] + (uy * e) / l]);
  }
  return out;
}
export const meet = (s: Seg, t: Seg): Pt | null => {
  const d = (s[2] - s[0]) * (t[3] - t[1]) - (s[3] - s[1]) * (t[2] - t[0]); if (Math.abs(d) < 1e-9) return null;
  const f = ((t[0] - s[0]) * (t[3] - t[1]) - (t[1] - s[1]) * (t[2] - t[0])) / d, g = ((t[0] - s[0]) * (s[3] - s[1]) - (t[1] - s[1]) * (s[2] - s[0])) / d;
  return f > -1e-6 && f < 1 + 1e-6 && g > -1e-6 && g < 1 + 1e-6 ? [s[0] + f * (s[2] - s[0]), s[1] + f * (s[3] - s[1])] : null;
};
/** How far along a line the point nearest to `p` lies, and how far off the line `p` is. */
function along(line: Pt[], p: Pt): { s: number; d: number } {
  let run = 0, best = { s: 0, d: Infinity };
  for (const g of ringSegs(line, false)) { const n = nearestOnSeg(g, p[0], p[1]); if (n.d < best.d - 1e-9) best = { s: run + dist([g[0], g[1]], n.p), d: n.d }; run += Math.hypot(g[2] - g[0], g[3] - g[1]); }
  return best;
}
/** The stretch of a line between two distances along it, in the order asked. */
export function stretch(line: Pt[], from: number, to: number): Pt[] {
  const [lo, hi] = [Math.min(from, to), Math.max(from, to)], out: Pt[] = []; let run = 0;
  for (const g of ringSegs(line, false)) {
    const l = Math.hypot(g[2] - g[0], g[3] - g[1]), at = (s: number): Pt => { const f = l ? (s - run) / l : 0; return [g[0] + (g[2] - g[0]) * f, g[1] + (g[3] - g[1]) * f]; };
    if (run + l >= lo && run <= hi) { for (const p of [at(Math.max(lo, run)), at(Math.min(hi, run + l))]) if (!out.length || !same(out[out.length - 1]!, p, 1e-6)) out.push(p); }
    run += l;
  }
  return from > to ? out.reverse() : out;
}
export const longOf = (line: Pt[]) => ringSegs(line, false).reduce((n, g) => n + Math.hypot(g[2] - g[0], g[3] - g[1]), 0);

// ---- the plan: places, passages, and where each opens on another ----
interface Node { code: string; key?: Key; parts: Shape[]; rings: Pt[][]; /** A passage's middle, or none for a place or a chamber with no key. */ hall?: Shape; place: boolean }
interface Joint { a: Node; b: Node; at: Pt; wide: number; door?: Door }

function plan(map: GameMap): { nodes: Node[]; joints: Joint[]; loose: { door: Door; hall: Node }[]; faults: string[] } {
  const { items } = map, faults: string[] = [], keys = those(items, 'key'), doors = those(items, 'door').filter((d) => d.kind !== 'window'), cuts = those(items, 'shape').filter((s) => s.cut), walls = those(items, 'wall').flatMap((w) => ringSegs(w.pts, false));
  const nodes: Node[] = [], byCode = new Map<string, Node>();
  for (const s of those(items, 'shape')) {
    if (s.cut) continue;
    const key = s.form === 'corridor' ? undefined : keys.find((k) => k.n === s.of) ?? (s.of ? undefined : keys.find((k) => inRing(s.pts, k.x, k.y)));
    if (!key) { nodes.push({ code: s.of ?? '', parts: [s], rings: [s.pts], ...(s.form === 'corridor' && s.line ? { hall: s } : {}), place: false }); continue; }
    const had = byCode.get(key.n);
    if (had) had.parts.push(s); else { const n: Node = { code: key.n, key, parts: [s], rings: [], place: true }; byCode.set(key.n, n); nodes.push(n); }
  }
  for (const k of keys) if (!byCode.has(k.n)) faults.push(`${k.n} stands on no floor of its own`);
  for (const n of byCode.values()) { n.rings = floorOf([...n.parts, ...cuts]); if (!n.rings.length) n.rings = [n.parts[0]!.pts]; }

  const joints: Joint[] = [], had = (x: Node, y: Node, at: Pt, by: number) => joints.some((j) => ((j.a === x && j.b === y) || (j.a === y && j.b === x)) && dist(j.at, at) < by);
  const walled = (p: Pt) => walls.some((w) => nearestOnSeg(w, ...p).d < .04) && !doors.some((d) => dist([d.x, d.y], p) < .6);
  const boxes = new Map(nodes.map((n) => [n, boxOf(n.rings.flat())])), touching = (x: Node, y: Node) => { const p = boxes.get(x)!, q = boxes.get(y)!; return p[0] < q[2] + .8 && q[0] < p[2] + .8 && p[1] < q[3] + .8 && q[1] < p[3] + .8; };
  const add = (x: Node, y: Node, at: Pt, wide: number, door?: Door) => { if (!had(x, y, at, .6)) joints.push({ a: x, b: y, at, wide, ...(door ? { door } : {}) }); };

  /** A passage's line, run on past each end by `more`. */
  const run = (h: Shape, more: number): Pt[] => {
    const l = h.line!, on = (p: Pt, q: Pt): Pt => { const d = dist(p, q) || 1; return [p[0] + ((p[0] - q[0]) / d) * more, p[1] + ((p[1] - q[1]) / d) * more]; }, i = l.findIndex((p) => !same(p, l[0]!)), r = [...l].reverse(), k = r.findIndex((p) => !same(p, r[0]!));
    return i < 0 ? l : [on(l[0]!, l[i]!), ...l.slice(1, -1), on(r[0]!, r[k]!)];
  };
  const hits = (line: Pt[], n: Node) => ringSegs(line, false).flatMap((g) => n.rings.flatMap((r) => ringSegs(r).flatMap((e) => { const p = meet(g, e); return p ? [p] : []; })));
  // Short of a wall by up to half its width a passage still meets it, but only where that end meets nothing nearer.
  for (const more of [.12, .5]) for (const h of nodes) {
    if (!h.hall) continue;
    const w = h.hall.w ?? 1, ends = [h.hall.line![0]!, h.hall.line![h.hall.line!.length - 1]!], met = ends.map((e) => joints.some((j) => (j.a === h || j.b === h) && dist(j.at, e) < Math.max(.7, w * .75)));
    if (more > .2 && met.every(Boolean)) continue;
    const line = run(h.hall, more < .2 ? more : w / 2 + .12), all = more < .2;
    for (const n of nodes) {
      if (n === h || !touching(h, n)) continue;
      if (n.hall) {
        if (nodes.indexOf(n) > nodes.indexOf(h) && all) for (const g of ringSegs(line, false)) for (const e of ringSegs(run(n.hall, more), false)) { const p = meet(g, e); if (p) add(h, n, p, Math.min(w, n.hall.w ?? 1)); }
        ends.forEach((e, i) => { if (!all && met[i]) return; const m = along(n.hall!.line!, e); if (m.d < (n.hall!.w ?? 1) / 2 + (all ? .12 : w / 2 + .12) && !walled(e)) add(h, n, stretch(n.hall!.line!, m.s, m.s)[0] ?? e, Math.min(w, n.hall!.w ?? 1)); });
      } else for (const p of hits(line, n)) if ((all || ends.some((e, i) => !met[i] && dist(e, p) < w)) && !walled(p)) add(h, n, p, w);
    }
  }
  nodes.forEach((x, i) => nodes.slice(0, i).forEach((y) => {
    if ((x.hall && y.hall) || (!x.place && !y.place && !x.hall && !y.hall) || !touching(x, y) || x.hall?.rough || y.hall?.rough) return;
    const edges = x.rings.flatMap((r) => y.rings.flatMap((q) => shared(r, q)));
    for (const e of edges) {
      const l = Math.hypot(e[2] - e[0], e[3] - e[1]), on = (p: Pt) => ((p[0] - e[0]) * (e[2] - e[0]) + (p[1] - e[1]) * (e[3] - e[1])) / l, point = (s: number): Pt => [e[0] + ((e[2] - e[0]) * s) / l, e[1] + ((e[3] - e[1]) * s) / l], holes = [[0, l]] as [number, number][];
      const shut = (from: number, to: number) => { for (const h of holes.splice(0)) { if (to <= h[0] || from >= h[1]) { holes.push(h); continue; } if (from > h[0]) holes.push([h[0], from]); if (to < h[1]) holes.push([to, h[1]]); } };
      for (const d of doors) if (nearestOnSeg(e, d.x, d.y).d < .1) { const s = on([d.x, d.y]); if (s > -.1 && s < l + .1) { add(x, y, [d.x, d.y], d.w, d); shut(s - d.w / 2 - .06, s + d.w / 2 + .06); } }
      for (const w of walls) if (nearestOnSeg([e[0], e[1], e[2], e[3]], (w[0] + w[2]) / 2, (w[1] + w[3]) / 2).d < .06 || (Math.abs(on([w[0], w[1]]) - on([w[2], w[3]])) > .1 && nearestOnSeg(w, ...point(l / 2)).d < l / 2 + .06 && [[w[0], w[1]], [w[2], w[3]]].every((p) => Math.abs((p[0]! - e[0]) * (e[3] - e[1]) - (p[1]! - e[1]) * (e[2] - e[0])) / l < .06))) { const s = [on([w[0], w[1]]), on([w[2], w[3]])].sort((m, n) => m - n); shut(s[0]! - .03, s[1]! + .03); }
      for (const [f, t] of holes) if (t - f > .3) { const at = point((f + t) / 2); if (!had(x, y, at, (t - f) / 2 + .6)) add(x, y, at, t - f); }
    }
    if (!x.place || !y.place || edges.length) return;
    // Floors that lie over each other are open to each other where their outlines cross.
    const over = x.rings.flatMap((r) => ringSegs(r).flatMap((s) => y.rings.flatMap((q) => ringSegs(q).flatMap((t) => { const p = meet(s, t); return p ? [p] : []; }))));
    if (over.length > 1) { const far = over.reduce((m, p) => (dist(p, over[0]!) > dist(m, over[0]!) ? p : m)); if (dist(far, over[0]!) > .4) add(x, y, [(far[0] + over[0]![0]) / 2, (far[1] + over[0]![1]) / 2], dist(far, over[0]!)); }
  }));
  const loose: { door: Door; hall: Node }[] = [];
  for (const d of doors) {
    if (joints.some((j) => j.door === d)) continue;
    const j = joints.filter((x) => !x.door && dist(x.at, [d.x, d.y]) < Math.max(.75, d.w * .7)).sort((x, y) => dist(x.at, [d.x, d.y]) - dist(y.at, [d.x, d.y]))[0];
    if (j) { j.door = d; continue; }
    const hall = nodes.find((n) => n.hall && lineDistance(n.hall.line!, d.x, d.y) < (n.hall.w ?? 1) / 2);
    if (hall) loose.push({ door: d, hall }); else faults.push(`the ${low(doorWord(d.kind))} at ${d.x.toFixed(1)}, ${d.y.toFixed(1)} leads nowhere`);
  }
  return { nodes, joints, loose, faults };
}

/** Every way out of `from`: through passages only, by the shortest course, to every other opening on a place and every way off the map. */
interface Leg { hall: Node; from: number; to: number }
interface Course { end: Joint | Sym; node?: Node; legs: Leg[]; doors: string[]; line: Pt[] }
function courses(from: Joint, first: Node, joints: Joint[], loose: { door: Door; hall: Node }[], offs: { sym: Sym; hall: Node }[]): Course[] {
  const where = (h: Node, p: Pt) => (h.hall ? along(h.hall.line!, p).s : 0), out: Course[] = [];
  type Step = { at: Pt; joint: Joint; hall: Node; far: number; legs: Leg[]; doors: string[]; line: Pt[] };
  const open: Step[] = [{ at: from.at, joint: from, hall: first, far: 0, legs: [], doors: [], line: [] }], done = new Set<Joint>();
  while (open.length) {
    const n = open.splice(open.reduce((b, x, i) => (x.far < open[b]!.far ? i : b), 0), 1)[0]!;
    if (done.has(n.joint)) continue;
    done.add(n.joint);
    const go = (at: Pt) => {
      const [s, t] = [where(n.hall, n.at), where(n.hall, at)], line = n.hall.hall ? stretch(n.hall.hall.line!, s, t) : [n.at, at], between = loose.filter((l) => l.hall === n.hall && n.hall.hall).map((l) => ({ k: l.door.kind, s: where(n.hall, [l.door.x, l.door.y]) })).filter((l) => l.s > Math.min(s, t) && l.s < Math.max(s, t)).sort((p, q) => (p.s - q.s) * (t > s ? 1 : -1)).map((l) => l.k);
      return { legs: [...n.legs, { hall: n.hall, from: s, to: n.hall.hall ? t : dist(n.at, at) }], line: [...n.line, ...line.filter((p, i) => i || !n.line.length || !same(n.line[n.line.length - 1]!, p, .01))], doors: [...n.doors, ...between] };
    };
    for (const o of offs) if (o.hall === n.hall) out.push({ end: o.sym, ...go([o.sym.x, o.sym.y]) });
    for (const j of joints) {
      if (done.has(j) || (j.a !== n.hall && j.b !== n.hall)) continue;
      const next = j.a === n.hall ? j.b : j.a, g = go(j.at);
      if (next.place) { if (!out.some((c) => c.end === j)) out.push({ end: j, node: next, ...g }); continue; }
      open.push({ at: j.at, joint: j, hall: next, far: n.far + longOf(go(j.at).line) - longOf(n.line), ...g, doors: [...g.doors, ...(j.door ? [j.door.kind] : [])] });
    }
  }
  return out;
}

export function read(map: GameMap): Reading {
  if (map.land) return map.land.town ? readTown(map) : survey(map);
  const { nodes, joints, loose, faults } = plan(map), { per, unit } = map.scale, { items } = map, places = nodes.filter((n) => n.place);
  const measure = (squares: number) => { const v = squares * per; return v >= 10 ? Math.round(v / 5) * 5 : Math.round(v * 2) / 2; }, say = (squares: number) => `${measure(squares)} ${unit}`;
  const holds = (n: Node, p: Pt) => inFloor(n.rings, ...p);
  const syms = those(items, 'symbol'), homeOf = (p: Pt) => places.find((n) => holds(n, p)) ?? nodes.find((n) => !n.place && (n.hall ? lineDistance(n.hall.line!, ...p) <= (n.hall.w ?? 1) / 2 + .2 : holds(n, p)));
  const offs = syms.filter((s) => s.kind === 'way-out').flatMap((sym) => { const hall = homeOf([sym.x, sym.y]) ?? nodes.filter((n) => n.hall).sort((p, q) => lineDistance(p.hall!.line!, sym.x, sym.y) - lineDistance(q.hall!.line!, sym.x, sym.y))[0]; return hall ? [{ sym, hall }] : []; });

  // ---- the ways ----
  const ways: Way[] = [], leads = new Map<Joint, Map<Node, { to: string; far: number }[]>>();
  const lead = (j: Joint, from: Node, to: string, far: number) => { const m = leads.get(j) ?? new Map<Node, { to: string; far: number }[]>(); m.set(from, [...(m.get(from) ?? []), { to, far }]); leads.set(j, m); };
  for (const j of joints) {
    if (j.a.place && j.b.place) {
      lead(j, j.a, j.b.code, 0); lead(j, j.b, j.a.code, 0);
      ways.push({ a: j.a.code, b: j.b.code, doors: [j.door?.kind ?? null, j.door?.kind ?? null], between: [], long: 0, wide: measure(j.wide), line: [j.at], says: `${doorWord(j.door?.kind)} in the wall they share, ${say(j.wide)} wide.` });
      continue;
    }
    const place = j.a.place ? j.a : j.b.place ? j.b : null; if (!place) continue;
    for (const c of courses(j, j.a.place ? j.b : j.a, joints, loose, offs)) {
      const long = longOf(c.line), sym = 'kind' in c.end ? c.end : null, end = sym ? null : (c.end as Joint);
      lead(j, place, sym ? offMap(sym) : c.node!.code, long);
      if (end && joints.indexOf(end) < joints.indexOf(j)) continue;
      ways.push({ a: place.code, b: sym ? '' : c.node!.code, ...(sym ? { off: sym.to ?? 'Out' } : {}), doors: [j.door?.kind ?? null, end?.door?.kind ?? null], between: c.doors, long: measure(long), wide: measure(Math.min(...c.legs.map((l) => l.hall.hall?.w ?? j.wide))), line: c.line, says: course(c, j, end) });
    }
  }
  function offMap(s: Sym) { return s.to && s.to !== 'Out' ? `${s.to.replace(/^to /i, '')}, off this map` : 'the way out, off this map'; }
  function course(c: Course, from: Joint, to: Joint | null): string {
    // Pieces of one make and width that follow each other are one piece.
    const pieces: { rough: boolean; wide: number; far: number }[] = [];
    for (const l of c.legs) { const r = !!l.hall.hall?.rough, w = l.hall.hall?.w ?? 0, far = Math.abs(l.to - l.from), last = pieces[pieces.length - 1]; if (far < .05) continue; if (last && last.rough === r && last.wide === w) last.far += far; else pieces.push({ rough: r, wide: w, far }); }
    const made = (r: boolean) => (r ? 'rough-hewn rock' : 'built stone'), first = pieces[0];
    const legs: { way: string; far: number }[] = [];
    for (const g of ringSegs(c.line, false)) { const far = Math.hypot(g[2] - g[0], g[3] - g[1]), way = wind(g[2] - g[0], g[3] - g[1]), last = legs[legs.length - 1]; if (far < .1) continue; if (last?.way === way) last.far += far; else legs.push({ way, far }); }
    const p = c.line[0]!, q = c.line[c.line.length - 1]!, bends = legs.length > 6 ? `Winds ${wind(q[0] - p[0], q[1] - p[1])}` : cap(legs.map((l, i) => `${i ? 'then ' : 'runs '}${l.way} ${say(l.far)}`).join(', '));
    return [`Passage, ${first?.wide ? `${say(first.wide)} wide, ` : ''}${say(longOf(c.line))} long, of ${made(!!first?.rough)}${pieces.slice(1).map((x, i) => ` for ${say(pieces[i]!.far)}, then ${made(x.rough)}${x.wide && x.wide !== pieces[i]!.wide ? ` ${say(x.wide)} wide` : ''}`).join('')}.`,
      legs.length ? `${bends}.` : '', `${doorWord(from.door?.kind)} at its start${to ? `, ${low(doorWord(to.door?.kind))} at its end` : ''}.`, c.doors.length ? `On the way: ${and(c.doors.map((d) => a(doorWord(d))))}.` : ''].filter(Boolean).join(' ');
  }

  // ---- what a visitor finds ----
  const segs = outlineSegs(map), doors = those(items, 'door'), shut = doors.filter((d) => !letsSight(d)).map(doorSeg), gaps = doors.filter(letsSight).map(doorSeg);
  const clear = (p: Pt, q: Pt) => { const ray: Seg = [...p, ...q] as Seg; return !shut.some((s) => meet(ray, s)) && !segs.some((s) => { const m = meet(ray, s); return m && !gaps.some((g) => nearestOnSeg(g, ...m).d < .12); }); };
  const exits: Exit[] = syms.filter((s) => s.to !== undefined || s.kind === 'way-out').map((s) => ({ from: homeOf([s.x, s.y])?.code ?? '', kind: s.kind, to: s.to ?? 'Out', at: [s.x, s.y] }));

  const out = places.map((n): Place => {
    const outer = n.rings.reduce((p, q) => (span(q) > span(p) ? q : p)), box = boxOf(outer), [x0, y0, x1, y1] = box, mid: Pt = [(x0 + x1) / 2, (y0 + y1) / 2], sides = sidesOf(outer, (x, y) => inFloor(n.rings, x, y)), curved = (s: Side) => s.long < 1.3 && sides.length > 8;
    const says: string[] = [], key = n.key!, forms = n.parts.map((p) => p.form), wide = x1 - x0, tall = y1 - y0, cave = forms.every((f) => f === 'cave');
    const across = Math.abs(wide - tall) < .26 ? `${say(wide)} across` : `${say(wide)} east to west and ${say(tall)} north to south`;
    const four = sides.length === 4 && sides.every((s, i) => Math.abs(s.out[0] * sides[(i + 1) % 4]!.out[0] + s.out[1] * sides[(i + 1) % 4]!.out[1]) < .03), square = four && sides.every((s) => Math.min(Math.abs(s.out[0]), Math.abs(s.out[1])) < .02);
    const what = cave ? `Cave, about ${across}` : square ? `Room, ${across}` : four ? `Room, ${say(sides[0]!.long)} by ${say(sides[1]!.long)}, set at an angle`
      : forms.length === 1 && forms[0] === 'round' ? `${Math.abs(wide - tall) < .26 ? 'Round' : 'Oval'} room, ${across}` : sides.length === 8 && !sides.some(curved) && regular(sides) ? `Eight-sided room, ${across}` : sides.length === 6 && regular(sides) ? `Six-sided room, ${across}`
      : `Room of ${sides.some(curved) ? 'straight and curved walls' : `${sides.length} walls`}, at most ${across}`;
    says.push(`${what}${key.high ? `, ${key.high} ${unit} high` : ''}.${!cave && forms.includes('cave') ? ' Part of it is rough rock.' : ''}`);
    for (const h of n.rings) if (h !== outer) { const b = boxOf(h); says.push(`Rock stands ${spot([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2])}, ${say(b[2] - b[0])} by ${say(b[3] - b[1])}.`); }
    for (const kind of ['water', 'sky'] as const) {
      const of = those(items, 'area').filter((r) => r.kind === kind); if (!of.length) continue;
      let all = 0; const wet: Pt[] = [];
      for (let x = x0 + .25; x < x1; x += .5) for (let y = y0 + .25; y < y1; y += .5) if (holds(n, [x, y])) { all++; if (of.some((r) => inRing(r.pts, x, y))) wet.push([x, y]); }
      if (!wet.length || wet.length < all * .02) continue;
      const c: Pt = [wet.reduce((s, p) => s + p[0], 0) / wet.length, wet.reduce((s, p) => s + p[1], 0) / wet.length], part = wet.length > all * .96 ? '' : `${Math.max(5, Math.round((wet.length / all) * 20) * 5)}% of the floor, ${spot(c)}`;
      says.push(kind === 'water' ? (part ? `Water covers ${part}.` : 'Water covers the whole floor.') : part ? `Open to the sky over ${part}.` : 'Open to the sky.');
    }
    for (const g of those(items, 'area')) if (g.kind === 'gap') {
      const b = boxOf(g.pts), cut: [number, number, number, number] = [Math.max(b[0], x0), Math.max(b[1], y0), Math.min(b[2], x1), Math.min(b[3], y1)], c: Pt = [(cut[0] + cut[2]) / 2, (cut[1] + cut[3]) / 2];
      if (cut[2] > cut[0] && cut[3] > cut[1] && holds(n, c)) says.push(`A gap in the floor ${spot(c)}, ${say(cut[2] - cut[0])} by ${say(cut[3] - cut[1])}.`);
    }
    const inner = those(items, 'wall').filter((w) => w.pts.every((p) => holds(n, p) && n.rings.every((r) => lineDistance(r, ...p, true) > .15)) || (w.pts.some((p) => holds(n, p) && n.rings.every((r) => lineDistance(r, ...p, true) > .15))));
    for (const w of inner) { const p = w.pts[0]!, q = w.pts[w.pts.length - 1]!; says.push(`Inner wall, ${say(longOf(w.pts))} long, running ${wind(q[0] - p[0], q[1] - p[1])} from a point ${spot(p)}.`); }

    const mine = joints.filter((j) => j.a === n || j.b === n).map((j) => ({ j, side: at(j.at), turn: (turnOf(j.at[0] - mid[0], j.at[1] - mid[1]) + 382) % 360 })).sort((p, q) => p.turn - q.turn);
    for (const { j, side } of mine) {
      const to = (leads.get(j)?.get(n) ?? []).sort((p, q) => p.far - q.far), direct = to.length === 1 && to[0]!.far === 0;
      says.push(`${doorWord(j.door?.kind)} ${place(side, 'in')}${Math.abs(j.wide * per - 10) > 1 || !j.door ? `, ${say(j.wide)} wide` : ''}, ${!to.length ? 'to a dead end' : direct ? `to ${to[0]!.to}` : `to a passage to ${and(to.map((t) => `${t.to} (${say(t.far)})`))}`}.`);
    }
    const things = syms.filter((s) => holds(n, [s.x, s.y]) && s.kind !== 'way-out');
    for (const s of things) says.push(`${MARKS.get(s.kind)?.label ?? cap(s.kind)} ${spot([s.x, s.y])}${s.to ? `, to ${s.to}` : ''}.`);
    for (const { sym } of offs) if (holds(n, [sym.x, sym.y])) says.push(`Way out ${spot([sym.x, sym.y])}, ${offMap(sym).replace(/^(?!(out|up|down|along|into|through)\b)/, 'to ')}.`);   // a way named for where it goes, not for a place
    for (const t of those(items, 'text')) if (holds(n, [t.x, t.y])) says.push(`The map says "${t.text}" ${spot([t.x, t.y])}.`);
    // From a step inside each entrance.
    for (const { j, side } of mine) {
      const eye = step(j.at), hid = things.filter((s) => !clear(eye, [s.x, s.y])).map((s) => `the ${low(MARKS.get(s.kind)?.label ?? s.kind)} ${spot([s.x, s.y])}`), seen = places.filter((q) => q !== n && joints.some((k) => k !== j && (k.a === q || k.b === q) && past(j, eye, k, q))).map((q) => q.code);
      if (hid.length || seen.length) says.push(`From the ${low(doorWord(j.door?.kind))} ${place(side, 'in')}: ${[seen.length ? `sees into ${and(seen)}` : '', hid.length ? `does not see ${and(hid)}` : ''].filter(Boolean).join('; ')}.`);
    }
    return { code: n.code, name: key.name, at: [key.x, key.y], box, outline: n.rings, says };

    /** The wall a point is on, and where along it. */
    function at(p: Pt): { side: Side; f: number } { const side = sides.reduce((b, s) => (nearestOnSeg(s.seg, ...p).d < nearestOnSeg(b.seg, ...p).d - 1e-6 ? s : b)); return { side, f: dist([side.seg[0], side.seg[1]], nearestOnSeg(side.seg, ...p).p) }; }
    function place({ side, f }: ReturnType<typeof at>, how: 'in' | 'against'): string {
      if (curved(side)) { const c: Pt = [(side.seg[0] + side.seg[2]) / 2, (side.seg[1] + side.seg[3]) / 2]; return `${how} the wall to the ${wind(c[0] - mid[0], c[1] - mid[1])}`; }
      const name = `the ${wind(...side.out)} wall`, off = f - side.long / 2, twin = sides.filter((s) => !curved(s) && wind(...s.out) === wind(...side.out)).length > 1, which = twin ? ` (the one ${say(side.long)} long)` : '';
      if (Math.abs(off) < Math.max(.3, side.long * .06)) return `${how} ${how === 'in' ? 'the middle of ' : 'the middle of '}${name}${which}`;
      const [ex, ey, ox, oy] = off < 0 ? side.seg : [side.seg[2], side.seg[3], side.seg[0], side.seg[1]];
      return `${how} ${name}${which}, ${say(Math.min(f, side.long - f))} from its ${wind(ex! - ox!, ey! - oy!)} end`;
    }
    /** Where in the room a point is. */
    function spot(p: Pt): string {
      const near = sides.map((s) => ({ s, d: nearestOnSeg(s.seg, ...p).d })).filter((x) => x.d < 1.15).sort((x, y) => x.d - y.d), one = near[0];
      if (!one) { const dx = p[0] - mid[0], dy = p[1] - mid[1]; return Math.hypot(dx / wide, dy / tall) < .12 ? 'in the middle' : `toward the ${wind(dx / wide, dy / tall)}, ${say(Math.min(...sides.map((s) => nearestOnSeg(s.seg, ...p).d)))} from the wall`; }
      const two = near.find((x) => !curved(x.s) && !curved(one.s) && Math.abs(x.s.out[0] * one.s.out[0] + x.s.out[1] * one.s.out[1]) < .8);
      if (two) return `in the ${wind(two.s.out[0] + one.s.out[0], two.s.out[1] + one.s.out[1])} corner`;
      return place(at(p), 'against');
    }
    function step(p: Pt): Pt { const { side } = at(p); return [p[0] - side.out[0] * .45, p[1] - side.out[1] * .45]; }
  });
  /** Whether a place shows through its opening `k` from a point just inside `j`, looking into the room and not back out. */
  function past(j: Joint, eye: Pt, k: Joint, q: Node): boolean {
    const c = q.key!, d = dist(k.at, [c.x, c.y]) || 1, by = Math.min(.6, d), to: Pt = [k.at[0] + ((c.x - k.at[0]) / d) * by, k.at[1] + ((c.y - k.at[1]) / d) * by];
    return nearestOnSeg([...eye, ...to] as Seg, ...j.at).d > .4 && clear(eye, to);
  }

  // ---- loops: places and passages joined at every opening, less what it takes to join them once ----
  const root = new Map<Node, Node>(), find = (n: Node): Node => { const r = root.get(n); return !r || r === n ? n : find(r); };
  let spare = 0;
  for (const j of joints) { const [p, q] = [find(j.a), find(j.b)]; if (p === q) spare++; else root.set(p, q); }
  const parts = new Map<Node, Node[]>(); for (const n of places) parts.set(find(n), [...(parts.get(find(n)) ?? []), n]);
  for (const p of [...parts.values()].sort((x, y) => y.length - x.length).slice(1)) if (!p.some((n) => exits.some((e) => e.from === n.code))) faults.push(`no way leads to ${and(p.map((n) => n.code))}`);
  return { places: out, ways, exits, loops: spare, faults };
}
const span = (r: Pt[]) => { const b = boxOf(r); return (b[2] - b[0]) * (b[3] - b[1]); };
/** Sides that turn by the same angle at every corner. */
const regular = (s: Side[]) => s.every((x, i) => { const y = s[(i + 1) % s.length]!; return Math.abs(x.out[0] * y.out[0] + x.out[1] * y.out[1] - Math.cos((2 * Math.PI) / s.length)) < .08; });
