// Paints open country: its ground, coast, heights, waters, roads and borders. paint.ts hands it every map that is land.
import { clipped, COUNTRY_HEX, hexAt, hexCentre, hexCorners, hexKey, inFloor, inRing, joined, lineDistance, nearestOnSeg, rect, ringSegs, boxOf, withinRing, type Box } from '../lib/geo';
import type { GameMap, Ground, Item, Pt, Sym } from '../lib/model';
import { TERRAIN, WET, type MapColours } from './catalog';
import { drawGlyphs } from './glyphs';
import { lines, mark, squares, those, trace, unfound, type GroundOptions } from './paint';
import type { Ctx, Surface } from './surface';
import { town } from './town';

const dry = new WeakMap<object, Pt[][]>();
/** Everything that is not water, as outlines. */
export function dryOf(map: GameMap): Pt[][] {
  const had = dry.get(map.items); if (had) return had;
  let out: Pt[][] = WET.has(map.land!.base) ? [] : [rect([0, 0], map.land!.size)], wait: Pt[][] = [];
  const join = () => { if (wait.length) out = joined([...out, ...wait]); wait = []; };
  for (const g of those(map.items, 'ground')) if (WET.has(g.kind)) { join(); out = out.flatMap((r) => clipped(r, [g.pts], true)); } else wait.push(g.pts);
  join(); dry.set(map.items, out); return out;
}
/** The water of a map whose country is dry: its lakes and channels, as outlines. */
export function lakesOf(map: GameMap): Pt[][] {
  let out: Pt[][] = []; for (const g of those(map.items, 'ground')) out = WET.has(g.kind) ? joined([...out, g.pts]) : out.flatMap((r) => clipped(r, [g.pts], true)); return out;
}
const boxes = new WeakMap<Pt[], Box>();
/** What lies at a point: the last ground laid there. */
export function groundAt(map: GameMap, x: number, y: number, laid: Ground[] = those(map.items, 'ground')): string {
  for (let i = laid.length - 1; i >= 0; i--) {
    const { pts, kind } = laid[i]!; let b = boxes.get(pts); if (!b) boxes.set(pts, b = boxOf(pts));
    if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && inRing(pts, x, y)) return kind;
  }
  return map.land!.base;
}
/** The lines to draw along an outline. A ring that holds an island is cut through to reach it, and that cut is no shore. */
export function shores(rings: Pt[][]): { pts: Pt[]; whole: boolean }[] {
  return rings.flatMap((ring) => {
    const segs = ringSegs(ring), seam = segs.map(([ax, ay, bx, by], i) => segs.some((s, j) => i !== j && Math.abs(i - j) > 1 && Math.hypot(ax - bx, ay - by) > .05 && [[ax * .7 + bx * .3, ay * .7 + by * .3], [ax * .3 + bx * .7, ay * .3 + by * .7]].every(([x, y]) => nearestOnSeg(s, x!, y!).d < .012)));
    if (!seam.includes(true)) return [{ pts: ring, whole: true }];
    const out: { pts: Pt[]; whole: boolean }[] = [], from = seam.indexOf(true); let run: Pt[] = [];
    for (let n = 1; n <= segs.length; n++) { const i = (from + n) % segs.length, [ax, ay, bx, by] = segs[i]!; if (seam[i]) { if (run.length) out.push({ pts: run, whole: false }); run = []; } else run = run.length ? [...run, [bx, by]] : [[ax, ay], [bx, by]]; }
    return out;
  });
}
/** The ground's own marks, scattered, at a size to read whatever the map is shown at. */
function scatter(s: Surface, kind: string, k: number): string | CanvasPattern {
  const t = TERRAIN.get(kind)!, size = Math.min(8, Math.max(.5, 2 ** Math.round(Math.log2(44 / k)))), wet = WET.has(kind);
  return s.tile(`land-${kind}-${String(size).replace('.', '_')}`, size, (c) => {
    c.globalAlpha = wet ? .28 : .5; const at: Pt[] = wet ? [[.28, .3], [.76, .78]] : [[.18, .2], [.68, .16], [.42, .52], [.9, .56], [.16, .82], [.66, .86]], r = size * (wet ? .15 : .1);
    at.forEach(([x, y], i) => { c.save(); c.translate(x * size, y * size); drawGlyphs(c, [t.glyphs[i % t.glyphs.length]!], r, t.ink); c.restore(); });
  });
}
/** A closed line with its corners rounded, through the middle of each of its sides. Long sides stay straight. */
export function curved(c: Ctx, r: Pt[]) {
  if (r.length < 8) { trace(c, r, true); return; }
  const near = (a: Pt, b: Pt): Pt => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, f = Math.min(.5, .2 / d); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  r.forEach((p, i) => { const a = near(p, r[(i + r.length - 1) % r.length]!), b = near(p, r[(i + 1) % r.length]!); if (i) c.lineTo(...a); else c.moveTo(...a); c.quadraticCurveTo(...p, ...b); }); c.closePath();
}
const outline = (c: Ctx, rings: Pt[][]) => { c.beginPath(); for (const r of rings) curved(c, r); };

export function country(s: Surface, map: GameMap, col: MapColours, o: GroundOptions) {
  if (map.land!.town) { town(s, map, o); return; }
  const { c } = s, { k } = o, { base, size } = map.land!, px = 1 / k, { items } = map, laid = those(items, 'ground'), edge = rect([0, 0], size);
  const fill = (kind: string, path: () => void) => { path(); c.fillStyle = TERRAIN.get(kind)!.color; c.fill(); path(); c.fillStyle = scatter(s, kind, k); c.fill(); };
  // An island is drawn by its land, and dry country by its lakes.
  const island = WET.has(base), coast = col.hexes ? [] : island ? dryOf(map) : lakesOf(map);
  const line = shores(coast), along = () => { c.beginPath(); for (const l of line) if (l.whole) curved(c, l.pts); else trace(c, l.pts, false); };
  c.save(); outline(c, [edge]); c.clip();
  if (col.hexes) hexes(s, map, k, laid);
  else {
    fill(base, () => outline(c, [edge])); for (const g of laid) fill(g.kind, () => outline(c, [g.pts]));
    if (coast.length) {
      // The sea lightens toward the shore.
      c.save(); c.beginPath(); if (island) trace(c, edge, true); for (const r of coast) curved(c, r); c.clip('evenodd'); c.lineJoin = 'round';
      for (const [w, a] of [[15, .16], [8, .2], [3.5, .3]] as const) { along(); c.globalAlpha = a; c.strokeStyle = '#ffffff'; c.lineWidth = w * px; c.stroke(); }
      c.restore();
    }
    heights(c, map, px);
    if (coast.length) { along(); c.lineJoin = 'round'; c.strokeStyle = '#2d3a3f'; c.lineWidth = 1.3 * px; c.stroke(); }
  }
  // Hexes are the grid where there are any.
  if (o.grid && k > 5 && !col.hexes) { c.globalAlpha = .16; const by = o.square ?? 1, [x0, y0, x1, y1] = [Math.max(0, o.box[0]), Math.max(0, o.box[1]), Math.min(size[0], o.box[2]), Math.min(size[1], o.box[3])]; c.save(); c.scale(by, by); squares(c, [x0 / by, y0 / by, x1 / by, y1 / by], '#1d1d1d', (.7 * px) / by); c.restore(); c.globalAlpha = 1; }
  const wide = Math.min(4, Math.max(.3, 15 / k));
  // A river stops at the shore it runs out over.
  c.save(); if (coast.length) { outline(c, island ? coast : [edge, ...coast]); c.clip('evenodd'); } lines(c, items.filter((i) => i.t === 'river'), wide); c.restore(); lines(c, items.filter((i) => i.t !== 'river'), wide);
  c.lineJoin = 'round'; c.lineCap = 'butt';
  // The shore is an edge already, so a region's own is drawn only where it leaves it.
  const inland = edged(items).map((b) => { const runs: Pt[][] = []; let run: Pt[] = []; for (const [x0, y0, x1, y1] of ringSegs(b.pts)) { if (coast.some((q) => lineDistance(q, (x0 + x1) / 2, (y0 + y1) / 2, true) < .06)) { if (run.length) runs.push(run); run = []; } else run = run.length ? [...run, [x1, y1]] : [[x0, y0], [x1, y1]]; } if (run.length) runs.push(run); return runs; });
  for (const [colour, w, dash] of [['#ffffffa0', 4, []], ['#2a2018', 1.8, [7, 4]]] as const) for (const runs of inland) { c.beginPath(); for (const r of runs) trace(c, r, false); c.strokeStyle = colour; c.lineWidth = w * px; c.setLineDash(dash.map((d) => d * px)); c.stroke(); c.setLineDash([]); }
  c.restore();
  c.strokeStyle = col.wall; c.lineWidth = 4.5 * px; for (const i of those(items, 'wall')) { c.beginPath(); trace(c, i.pts, false); c.stroke(); }
  for (const i of those(items, 'symbol')) if (!(o.players && unfound(i))) { c.save(); c.translate(i.x, i.y); c.rotate((i.a * Math.PI) / 180); mark(s, i.kind, across(i, k), '#1d1712', '#ffffff'); c.restore(); }
}
/** The regions drawn with an edge: a town inside a wild region is its mark and name alone. */
export const edged = (items: Item[]) => { const all = those(items, 'border'); return all.filter((b) => !all.some((r) => withinRing(b.pts, r.pts))); };
/** How large a mark is drawn: its own size, or as small as can be read. */
export const across = (i: Sym, k: number) => Math.min(26 / k, Math.max(i.s, 15 / k));

/** Lines of equal height, every fifth stronger, and the ground a little darker with each. A line with ticks has lower ground inside it. */
export function heights(c: Ctx, map: GameMap, px: number) {
  const all = those(map.items, 'contour').filter((l) => l.high > 0), step = all.reduce((n, l) => Math.min(n, l.high), Infinity); c.lineJoin = 'round';
  for (const l of [...all].sort((a, b) => a.high - b.high)) { c.beginPath(); curved(c, l.pts); c.fillStyle = l.down ? '#ffffff' : '#3a2408'; c.globalAlpha = l.down ? .09 : .055; c.fill(); }
  c.strokeStyle = '#5a3a18';
  for (const l of all) {
    c.globalAlpha = .55; c.beginPath(); curved(c, l.pts); c.lineWidth = (Math.round(l.high / step) % 5 ? .7 : 1.3) * px; c.stroke();
    if (!l.down) continue;
    c.beginPath(); let run = 0; l.pts.forEach((p, i) => { const q = l.pts[(i + 1) % l.pts.length]!, d = Math.hypot(q[0] - p[0], q[1] - p[1]); for (; run < d; run += 9 * px) { const m: Pt = [p[0] + ((q[0] - p[0]) * run) / d, p[1] + ((q[1] - p[1]) * run) / d], n: Pt = [((q[1] - p[1]) / d) * 3.5 * px, ((p[0] - q[0]) / d) * 3.5 * px], way = inRing(l.pts, m[0] + n[0] * .2, m[1] + n[1] * .2) ? 1 : -1; c.moveTo(...m); c.lineTo(m[0] + n[0] * way, m[1] + n[1] * way); } run -= d; }); c.lineWidth = .7 * px; c.stroke();
  }
  c.globalAlpha = 1;
}

const R = COUNTRY_HEX;
/** The hexes of a map a square across each, and what lies in the middle of every one. */
export function hexesOf(map: GameMap, laid = those(map.items, 'ground')): { at: Pt; kind: string; q: number; r: number }[] {
  const out: { at: Pt; kind: string; q: number; r: number }[] = [], [w, h] = map.land!.size, seen = new Set<string>();
  for (let x = 0; x <= w; x += .5) for (let y = 0; y <= h; y += .5) { const [q, r] = hexAt(x / R, y / R) as [number, number], id = hexKey([q, r]); if (seen.has(id)) continue; seen.add(id); const [a, b] = hexCentre(q, r); out.push({ q, r, at: [a * R, b * R], kind: groundAt(map, Math.min(w - .01, Math.max(.01, a * R)), Math.min(h - .01, Math.max(.01, b * R)), laid) }); }
  return out;
}
function hexes(s: Surface, map: GameMap, k: number, laid: Ground[]) {
  const { c } = s;
  for (const h of hexesOf(map, laid)) {
    const t = TERRAIN.get(h.kind)!; c.beginPath(); trace(c, hexCorners(h.q, h.r).map((p): Pt => [p[0] * R, p[1] * R]), true); c.fillStyle = t.color; c.fill(); c.strokeStyle = '#00000038'; c.lineWidth = Math.max(.8 / k, .012); c.stroke();
    if (k > 7) { c.save(); c.translate(...h.at); drawGlyphs(c, t.glyphs, .8 * R, t.ink); c.restore(); }
  }
}
/** Whether a point is on dry land. */
export const onLand = (map: GameMap, x: number, y: number) => inFloor(dryOf(map), x, y);
