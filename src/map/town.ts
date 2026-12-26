// Paints a town, a village or a castle from above: its ground, streets, walls, and every roof at its size. country.ts hands it each map that is one.
import { boxOf, clipped, dist, inRing, joined, lineDistance, nearestOnSeg, openOf, rect, ringSegs } from '../lib/geo';
import type { Door, GameMap, House, Line, Pt, Wall } from '../lib/model';
import { BUILDINGS, PAVINGS, RAMPARTS, SOLID, TERRAIN, TOWN_GROUNDS, WET, type Building } from './catalog';
import { across, curved, heights, lakesOf, shores } from './country';
import { door, mark, smooth, squares, those, trace, unfound, type GroundOptions } from './paint';
import type { Ctx, Surface } from './surface';

const INK = '#2b231a', FEET: Record<string, number> = { feet: 1, yards: 3 };
export const colourOf = (kind: string) => TOWN_GROUNDS.get(kind)?.color ?? TERRAIN.get(kind)?.color ?? '#ffffff';
const hash = (x: number, y: number) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
/** A colour nearer white, or nearer black below nought. */
const shade = (hex: string, by: number) => `#${[1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(by > 0 ? v + (255 - v) * by : v * (1 + by)).toString(16).padStart(2, '0'); }).join('')}`;
/** What a ground is covered with, whether it is a town's own or open country come close. */
export function coverOf(kind: string): string {
  const own = TOWN_GROUNDS.get(kind)?.marks; if (own) return own; const t = TERRAIN.get(kind); if (!t) return '';
  if (WET.has(kind)) return 'wave'; if (t.trees || t.glyphs.some((g) => ['tree', 'pine', 'palm'].includes(g))) return 'tree'; const g = t.glyphs[0]!;
  return g === 'field' ? 'row' : ['dune', 'dot'].includes(g) ? 'dot' : ['stone', 'mesa', 'peak', 'hill'].includes(g) ? 'crack' : g === 'reed' ? 'reed' : 'tuft';
}
const COVER: Record<string, { size: number; ink: string; a: number; draw: (c: Ctx, n: number) => void }> = {
  tuft: { size: 6, ink: '#4c6a2c', a: .4, draw: (c, n) => strew(n, 9, (x, y) => { c.moveTo(x - .14, y - .12); c.lineTo(x, y + .1); c.lineTo(x + .14, y - .12); }) },
  reed: { size: 4, ink: '#3d5c43', a: .55, draw: (c, n) => strew(n, 9, (x, y) => { for (const d of [-.12, 0, .12]) { c.moveTo(x + d, y + .16); c.lineTo(x + d * 1.4, y - .18); } }) },
  dot: { size: 4, ink: '#8a7347', a: .5, draw: (c, n) => strew(n, 11, (x, y) => { c.moveTo(x, y); c.lineTo(x + .03, y); }) },
  crack: { size: 5, ink: '#4b4338', a: .4, draw: (c, n) => strew(n, 7, (x, y) => { const a = hash(x, y) * 6.3; c.moveTo(x - .3 * Math.cos(a), y - .3 * Math.sin(a)); c.lineTo(x, y + .06); c.lineTo(x + .3 * Math.cos(a + .5), y + .3 * Math.sin(a + .5)); }) },
  wave: { size: 5, ink: '#1f5c80', a: .4, draw: (c, n) => strew(n, 5, (x, y) => { c.moveTo(x - .35, y); c.quadraticCurveTo(x - .17, y - .14, x, y); c.quadraticCurveTo(x + .17, y + .14, x + .35, y); }) },
  row: { size: 1, ink: '#6d6a2c', a: .45, draw: (c) => { for (const y of [.2, .7]) { c.moveTo(0, y); c.lineTo(1, y); } } },
  flag: { size: 2, ink: '#77716a', a: .35, draw: (c) => { for (const y of [0, .5, 1, 1.5]) { c.moveTo(0, y); c.lineTo(2, y); for (const x of [.25, 1.25]) { c.moveTo(x + (y % 1 ? .5 : 0), y); c.lineTo(x + (y % 1 ? .5 : 0), y + .5); } } } },
  grave: { size: 1.5, ink: '#4a4a40', a: .6, draw: (c) => { c.moveTo(.6, .9); c.lineTo(.6, .55); c.quadraticCurveTo(.75, .35, .9, .55); c.lineTo(.9, .9); } },
  cap: { size: 1.4, ink: '#5b437a', a: .6, draw: (c) => { for (const [x, y] of [[.35, .4], [1, 1]] as Pt[]) { c.moveTo(x - .2, y); c.quadraticCurveTo(x, y - .34, x + .2, y); c.lineTo(x - .2, y); c.moveTo(x, y); c.lineTo(x, y + .17); } } },
};
/** So many places in a tile of `size`, clear of its edges so that none is cut. */
function strew(size: number, n: number, at: (x: number, y: number) => void) { const side = Math.ceil(Math.sqrt(n)), step = (size - .8) / side; for (let i = 0; i < n; i++) at(.4 + ((i % side) + .15 + hash(i, 3) * .7) * step, .4 + (Math.floor(i / side) + .15 + hash(i, 8) * .7) * step); }
function covering(s: Surface, kind: string): string | CanvasPattern | null {
  const v = COVER[coverOf(kind)]; if (!v) return null; const ink = coverOf(kind) === 'cap' ? '#5b437a' : v.ink;
  return s.tile(`town-${coverOf(kind)}`, v.size, (c) => { c.strokeStyle = ink; c.globalAlpha = v.a; c.lineWidth = .055; c.lineCap = 'round'; c.beginPath(); v.draw(c, v.size); c.stroke(); });
}
/** The crowns of a wood: one to every two squares or so, wherever its ground still shows. */
function crowns(c: Ctx, kind: string, rings: Pt[][], clear: (p: Pt, r: number) => boolean) {
  const colour = colourOf(kind), at: { p: Pt; r: number }[] = [], step = 1.75;
  for (const ring of rings) { const b = boxOf(ring); for (let i = Math.floor(b[0] / step); i * step < b[2]; i++) for (let j = Math.floor(b[1] / step); j * step < b[3]; j++) { const p: Pt = [(i + .15 + hash(i, j) * .7) * step, (j + .15 + hash(j, i + 40) * .7) * step]; const r = .75 + hash(i + 9, j) * .4; if (inRing(ring, ...p) && clear(p, r)) at.push({ p, r }); } }
  for (const [grow, fill] of [[.09, shade(colour, -.55)], [0, shade(colour, -.12)], [-.35, shade(colour, .14)]] as const) { c.beginPath(); for (const { p, r } of at) { const q = r + grow, off = grow < 0 ? -.14 : 0; c.moveTo(p[0] + off + q, p[1] + off); c.arc(p[0] + off, p[1] + off, q, 0, 7); } c.fillStyle = fill; c.fill(); }
}

// ---- walls ----
/** How thick a wall is, in squares. */
export const thickOf = (map: GameMap, w: Wall) => (RAMPARTS.get(w.kind ?? 'stone')?.feet ?? 8) / (map.scale.per * (FEET[map.scale.unit] ?? 1));
/** A wall's own gates: the doors that stand on its line. */
export const gatesOf = (map: GameMap, w: Wall): Door[] => those(map.items, 'door').filter((d) => ringSegs(w.pts, false).some((s) => nearestOnSeg(s, d.x, d.y).d < .2));
/** The runs of a wall between its gates. */
export function runsOf(map: GameMap, w: Wall): Pt[][] {
  const gates = gatesOf(map, w), long = w.pts.slice(1).reduce((n, p, i) => n + dist(p, w.pts[i]!), 0), gaps: [number, number][] = []; let at = 0;
  for (const s of ringSegs(w.pts, false)) { const l = Math.hypot(s[2] - s[0], s[3] - s[1]); for (const g of gates) { const n = nearestOnSeg(s, g.x, g.y); if (n.d > .2) continue; const m = at + dist([s[0], s[1]], n.p); gaps.push([m - g.w / 2, m + g.w / 2]); } at += l; }
  gaps.sort((a, b) => a[0] - b[0]); const out: Pt[][] = []; let from = 0;
  for (const [a, b] of [...gaps, [long, long] as [number, number]]) { if (a - from > .05) out.push(along(w.pts, from, a)); from = Math.max(from, b); }
  return out;
}
/** The stretch of a line from one distance along it to another. */
export function along(line: Pt[], from: number, to: number): Pt[] {
  const out: Pt[] = []; let at = 0;
  for (const s of ringSegs(line, false)) { const l = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1e-9, p = (v: number): Pt => [s[0] + ((s[2] - s[0]) * (v - at)) / l, s[1] + ((s[3] - s[1]) * (v - at)) / l]; if (at + l >= from && at <= to) { if (!out.length) out.push(p(Math.max(from, at))); out.push(p(Math.min(to, at + l))); } at += l; }
  return out.filter((p, i) => !i || dist(p, out[i - 1]!) > 1e-6);
}
function rampart(c: Ctx, kind: string, runs: Pt[][], thick: number, px: number) {
  const line = () => { c.beginPath(); for (const r of runs) trace(c, r, dist(r[0]!, r[r.length - 1]!) < .01); }, draw = (colour: string, w: number, dash: number[] = []) => { line(); c.setLineDash(dash); c.strokeStyle = colour; c.lineWidth = w; c.stroke(); c.setLineDash([]); };
  c.lineJoin = 'miter'; c.lineCap = 'butt';
  if (kind === 'stone' || kind === 'inner') { draw('#00000030', thick + .35); draw(INK, thick); draw('#b4b0a8', Math.max(thick * .5, thick - .22)); if (kind === 'stone') draw(INK, Math.max(.07, thick * .14), [.3, .3]); return; }
  if (kind === 'rubble') { draw(INK, thick, [.55, .3]); draw('#bcb6aa', Math.max(.12, thick - .22), [.55, .3]); return; }
  if (kind === 'hedge') { c.lineCap = 'round'; draw('#33502a', thick + .12, [.02, thick * .8]); draw('#6f9a55', thick * .75, [.02, thick * .8]); return; }
  if (kind === 'bank') { draw('#8a7446', thick); draw('#c9b47e', thick * .72); draw('#8a7446', thick * .7, [.06, .3]); return; }
  if (kind === 'palisade') { draw('#6b4c2b', Math.max(1.4 * px, thick * .4)); c.beginPath(); for (const r of runs) { const l = r.slice(1).reduce((n, p, i) => n + dist(p, r[i]!), 0), n = Math.max(1, Math.round(l / Math.max(.4, thick * 1.35))); for (let i = 0; i <= n; i++) { const p = along(r, (l * i) / n, (l * i) / n)[0] ?? r[0]!; c.moveTo(p[0] + thick * .5, p[1]); c.arc(p[0], p[1], thick * .5, 0, 7); } } c.fillStyle = '#c59a62'; c.fill(); c.strokeStyle = '#3f2a14'; c.lineWidth = Math.max(.7 * px, .05); c.stroke(); return; }
  draw('#6b4c2b', Math.max(1.2 * px, .09)); draw('#6b4c2b', Math.max(3 * px, .28), [.09, .7]);
}

// ---- roofs ----
/** A building whose floor is under others, or under the ground. */
export const under = (h: House) => BUILDINGS.get(h.kind)?.form === 'under';
function roof(c: Ctx, h: House, b: Building, px: number) {
  const r = h.pts, line = Math.max(1.1 * px, .07), colour = b.roof, path = () => { c.beginPath(); trace(c, r, true); };
  c.lineJoin = 'miter'; c.lineCap = 'butt';
  if (b.form === 'ruin') { path(); c.fillStyle = colour; c.globalAlpha = .6; c.fill(); c.globalAlpha = 1; path(); c.strokeStyle = INK; c.lineWidth = line * 2.6; c.setLineDash([.7, .25, .3, .35]); c.stroke(); c.setLineDash([]); return; }
  if (b.form === 'under') { path(); c.setLineDash([.28, .2]); c.strokeStyle = '#ffffffd0'; c.lineWidth = line * 3; c.stroke(); c.strokeStyle = INK; c.lineWidth = line * 1.3; c.stroke(); c.setLineDash([]); return; }
  if (b.form !== 'cut') { c.beginPath(); trace(c, r.map(([x, y]): Pt => [x + .16, y + .2]), true); c.fillStyle = '#000000'; c.globalAlpha = .22; c.fill(); c.globalAlpha = 1; }
  path(); c.fillStyle = colour; c.fill();
  const [cx, cy] = r.reduce<Pt>((n, p) => [n[0] + p[0] / r.length, n[1] + p[1] / r.length], [0, 0]), dark = (q: Pt[]) => { const m = q.reduce<Pt>((n, p) => [n[0] + p[0] / q.length, n[1] + p[1] / q.length], [0, 0]), way = (m[0] - cx) * .6 + (m[1] - cy) * .8, d = Math.hypot(m[0] - cx, m[1] - cy) || 1; c.beginPath(); trace(c, q, true); c.globalAlpha = Math.abs(way / d) * .2; c.fillStyle = way > 0 ? '#000000' : '#ffffff'; c.fill(); c.globalAlpha = 1; }, ridge = (...q: Pt[][]) => { c.beginPath(); for (const p of q) trace(c, p, false); c.strokeStyle = INK; c.globalAlpha = .75; c.lineWidth = line * .8; c.stroke(); c.globalAlpha = 1; };
  if (b.form === 'flat' || b.form === 'cut') { const inner = r.map(([x, y]): Pt => { const d = dist([x, y], [cx, cy]) || 1, by = Math.min(.45, .28 * d) / d; return [x + (cx - x) * by, y + (cy - y) * by]; }); c.beginPath(); trace(c, inner, true); if (b.form === 'flat') { c.fillStyle = shade(colour, .25); c.fill(); } else c.setLineDash([.25, .2]); c.strokeStyle = INK; c.lineWidth = line * .7; c.stroke(); c.setLineDash([]); }
  else if (r.length === 4 && b.form !== 'tent') {
    // The ridge runs the longer way; a hipped roof slopes in at its ends too.
    const flip = dist(r[0]!, r[1]!) < dist(r[1]!, r[2]!), [p, q, u, v] = (flip ? [r[1]!, r[2]!, r[3]!, r[0]!] : r) as [Pt, Pt, Pt, Pt], mid = (a: Pt, d: Pt): Pt => [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2], a = mid(p, v), d = mid(q, u), l = dist(a, d), inn = b.form === 'hip' ? Math.min(l * .5, dist(p, v) * .5) / l : 0, e: Pt = [a[0] + (d[0] - a[0]) * inn, a[1] + (d[1] - a[1]) * inn], f: Pt = [d[0] + (a[0] - d[0]) * inn, d[1] + (a[1] - d[1]) * inn];
    dark([p, q, f, e]); dark([v, u, f, e]); if (inn) { dark([p, v, e]); dark([q, u, f]); ridge([e, f], [p, e, v], [q, f, u]); } else ridge([a, d]);
  } else if (r.length > 4 && !convex(r)) ridge(...r.map((p): Pt[] => [p, [p[0] + (cx - p[0]) * .18, p[1] + (cy - p[1]) * .18]]));
  else { const n = Math.max(1, Math.round(r.length / 8)), corner = r.filter((_, i) => i % n === 0); corner.forEach((p, i) => dark([p, corner[(i + 1) % corner.length]!, [cx, cy]])); ridge(...corner.map((p) => [p, [cx, cy] as Pt])); }
  path(); c.strokeStyle = INK; c.lineWidth = line * 1.5; if (b.form === 'cut') c.setLineDash([.5, .15]); c.stroke(); c.setLineDash([]);
}
const convex = (r: Pt[]) => { let way = 0; return r.every((p, i) => { const q = r[(i + 1) % r.length]!, s = r[(i + 2) % r.length]!, z = (q[0] - p[0]) * (s[1] - q[1]) - (q[1] - p[1]) * (s[0] - q[0]); if (Math.abs(z) < 1e-6) return true; if (!way) way = Math.sign(z); return Math.sign(z) === way; }); };
/** The way a door in a building's side faces: out from it, as an angle in degrees with nought at north. */
export function facing(h: House, d: Pt): number {
  const s = ringSegs(h.pts).reduce((a, b) => (nearestOnSeg(b, ...d).d < nearestOnSeg(a, ...d).d ? b : a)), l = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1; let n: Pt = [(s[3] - s[1]) / l, -(s[2] - s[0]) / l]; if (inRing(h.pts, d[0] + n[0] * .05, d[1] + n[1] * .05)) n = [-n[0], -n[1]];
  return ((Math.atan2(n[0], -n[1]) * 180) / Math.PI + 360) % 360;
}

/** Streets as they lie: every edge first, so that where two meet neither crosses the other. */
function streets(c: Ctx, map: GameMap, roads: Line[], px: number) {
  c.lineJoin = 'round'; const line = (r: Line) => { c.beginPath(); smooth(c, r.pts); }, of = (r: Line) => PAVINGS.get(r.kind ?? 'earth')!, over = (r: Line) => r.kind === 'boards' || r.kind === 'bridge';
  for (const set of [roads.filter((r) => !over(r)), roads.filter(over)]) {
    for (const edge of [true, false]) for (const r of set) { const v = of(r), w = r.w ?? 1; c.lineCap = over(r) ? 'butt' : 'round'; line(r); c.strokeStyle = edge ? v.edge : v.color; c.lineWidth = edge ? w + Math.max(.14, 1.6 * px) : w; if (r.kind === 'track' && edge) continue; c.stroke(); }
    for (const r of set) if (over(r)) { c.lineCap = 'butt'; line(r); c.strokeStyle = of(r).edge; c.globalAlpha = .5; c.lineWidth = (r.w ?? 1) * .96; c.setLineDash([.05, .32]); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
  }
}

export function town(s: Surface, map: GameMap, o: GroundOptions) {
  const { c } = s, { k, players } = o, px = 1 / k, { base, size } = map.land!, { items } = map, laid = those(items, 'ground'), edge = rect([0, 0], size), cave = base === SOLID;
  c.save(); c.beginPath(); trace(c, edge, true); c.clip();
  const lay = (kind: string, pts: Pt[]) => { const path = () => { c.beginPath(); if (TOWN_GROUNDS.get(kind)?.built) trace(c, pts, true); else curved(c, pts); }; path(); c.fillStyle = colourOf(kind); c.fill(); const v = covering(s, coverOf(kind) === 'tree' ? 'grassland' : kind); if (v) { path(); c.fillStyle = v; c.fill(); } };
  lay(base, edge); for (const g of laid) { lay(g.kind, g.pts); if (TOWN_GROUNDS.get(g.kind)?.built) { c.beginPath(); trace(c, g.pts, true); c.strokeStyle = shade(colourOf(g.kind), -.35); c.lineWidth = Math.max(.8 * px, .05); c.stroke(); } }
  // Rock has no slope to show.
  const rocky = cave || laid.some((g) => g.kind === SOLID); c.save(); if (rocky) { c.beginPath(); for (const r of openOf(map)) curved(c, r); c.clip('evenodd'); } heights(c, map, px); c.restore();
  // The shore, and the rock that shuts a cavern in.
  c.lineJoin = 'round'; c.lineCap = 'round';
  const shore = shores(WET.has(base) ? joined([edge]).flatMap(() => dryLand(map)) : lakesOf(map)); for (const [w, a, colour] of [[.9, .35, '#ffffff'], [Math.max(.1, 1.3 * px), 1, '#2d4a55']] as const) { c.beginPath(); for (const l of shore) if (l.whole) curved(c, l.pts); else trace(c, l.pts, false); c.globalAlpha = a; c.strokeStyle = colour; c.lineWidth = w; c.stroke(); } c.globalAlpha = 1;
  if (rocky) { const rock = shores(openOf(map)); for (const [w, a] of [[1.1, .22], [Math.max(.28, 2.4 * px), 1]] as const) { c.beginPath(); for (const l of rock) if (l.whole) curved(c, l.pts); else trace(c, l.pts, false); c.globalAlpha = a; c.strokeStyle = INK; c.lineWidth = w; c.stroke(); } c.globalAlpha = 1; }
  const wet = lakesOf(map); c.save(); if (wet.length) { c.beginPath(); trace(c, edge, true); for (const l of wet) curved(c, l); c.clip('evenodd'); }
  for (const r of those(items, 'river')) { c.lineCap = 'round'; for (const [colour, w] of [['#2d4a55', (r.w ?? 1) + .16], [colourOf('water'), r.w ?? 1]] as const) { c.beginPath(); smooth(c, r.pts); c.strokeStyle = colour; c.lineWidth = w; c.stroke(); } }
  c.restore();
  streets(c, map, those(items, 'road'), px);
  // A wood keeps off whatever people have built in it.
  const built = [...those(items, 'road').map((r) => ({ pts: r.pts, by: (r.w ?? 1) / 2, shut: false })), ...those(items, 'wall').map((w) => ({ pts: w.pts, by: thickOf(map, w) / 2 + .4, shut: false })), ...those(items, 'house').map((h) => ({ pts: h.pts, by: .2, shut: true }))], clear = (p: Pt, r: number) => !built.some((b) => lineDistance(b.pts, ...p, b.shut) < b.by + r * .7 || (b.shut && inRing(b.pts, ...p)));
  laid.forEach((g, i) => { if (coverOf(g.kind) !== 'tree') return; let left = [g.pts]; for (const o2 of laid.slice(i + 1)) left = left.flatMap((r) => clipped(r, [o2.pts], true)); crowns(c, g.kind, left, clear); });
  if (o.grid && k > 6) { c.globalAlpha = .13; const [x0, y0, x1, y1] = [Math.max(0, o.box[0]), Math.max(0, o.box[1]), Math.min(size[0], o.box[2]), Math.min(size[1], o.box[3])], by = o.square ?? 1; c.save(); c.scale(by, by); squares(c, [x0 / by, y0 / by, x1 / by, y1 / by], '#1d1d1d', (.7 * px) / by); c.restore(); c.globalAlpha = 1; }
  const walls = those(items, 'wall'); for (const w of walls) rampart(c, w.kind ?? 'stone', runsOf(map, w), thickOf(map, w), px);
  const houses = those(items, 'house'), rank = (h: House) => (under(h) ? 2 : BUILDINGS.get(h.kind)?.tall ? 1 : 0);
  for (const h of [...houses].sort((a, b) => rank(a) - rank(b))) if (!(players && under(h))) {
    roof(c, h, BUILDINGS.get(h.kind)!, px);
    for (const d of h.doors ?? []) { c.save(); c.translate(...d); c.rotate((facing(h, d) * Math.PI) / 180); const w = Math.max(.45, 5 * px); c.beginPath(); c.rect(-w / 2, -w * .28, w, w * .5); c.fillStyle = '#fff6df'; c.fill(); c.strokeStyle = INK; c.lineWidth = Math.max(1.1 * px, .06); c.stroke(); c.restore(); }
  }
  for (const d of those(items, 'door')) if (!(players && unfound(d))) { const wall = walls.find((w) => gatesOf(map, w).includes(d)), t = wall ? Math.max(.35, thickOf(map, wall)) : .4; c.save(); c.translate(d.x, d.y); c.rotate((d.a * Math.PI) / 180); c.fillStyle = INK; for (const x of [-d.w / 2 - .12, d.w / 2 - .12]) c.fillRect(x, -t * .7, .24, t * 1.4); c.scale(1, Math.min(1.6, Math.max(1, t * 1.2))); if (d.kind !== 'arch') door(c, { kind: d.kind, w: d.w, a: d.a, ...(d.open ? { open: true } : {}) }, INK, '#e9dcc0', 1, o.font); c.restore(); }
  for (const i of those(items, 'symbol')) if (!(players && unfound(i))) { c.save(); c.translate(i.x, i.y); c.rotate((i.a * Math.PI) / 180); mark(s, i.kind, i.kind === 'way-out' ? Math.max(1, 13 * px) : across(i, k), '#1d1712', '#ffffff'); c.restore(); }
  c.restore();
}
/** The land of a map whose ground is water. */
function dryLand(map: GameMap): Pt[][] { let out: Pt[][] = []; for (const g of those(map.items, 'ground')) out = WET.has(g.kind) ? out.flatMap((r) => clipped(r, [g.pts], true)) : joined([...out, g.pts]); return out; }
