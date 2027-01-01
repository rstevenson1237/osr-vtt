// Paints the ground of a map on squares: rock, floors, water, walls, squares, marks and doors. The table and a book's page both
// come through ground(), so that one file gives one picture. Order, bottom to top, is the order below.
import { floorOf, inFloor, type Box } from '../lib/geo';
import type { Area, Door, GameMap, Item, Pt, Shape, Sym } from '../lib/model';
import { MARK_LINE, MARKS, type MapColours } from './catalog';
import { country } from './country';
import type { Ctx, Surface } from './surface';

type Of<T, I = Item> = I extends { t: infer U } ? (T extends U ? I : never) : never;
export const those = <T extends Item['t']>(items: Item[], t: T) => items.filter((i) => i.t === t) as unknown as Of<T>[];
export const trace = (c: Ctx, pts: Pt[], close: boolean) => { pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); if (close) c.closePath(); };
export const smooth = (c: Ctx, pts: Pt[]) => {
  if (pts.length < 3) { trace(c, pts, false); return; }
  c.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    c.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
};
export function squares(c: Ctx, [x0, y0, x1, y1]: Box, colour: string, width: number) {
  c.beginPath();
  for (let x = Math.ceil(x0); x <= x1; x++) { c.moveTo(x, y0); c.lineTo(x, y1); }
  for (let y = Math.ceil(y0); y <= y1; y++) { c.moveTo(x0, y); c.lineTo(x1, y); }
  c.strokeStyle = colour; c.lineWidth = width; c.stroke();
}
/** What only the referee sees until somebody finds it. */
export const unfound = (i: Item) => (i.t === 'door' && i.kind === 'secret' && !i.open && i.hid !== false) || (i.t === 'symbol' && (i.hid ?? !!MARKS.get(i.kind)?.secret));
/** Rivers and roads. */
export function lines(c: Ctx, items: Item[], times = 1) {
  for (const l of [...those(items, 'river'), ...those(items, 'road')]) {
    const river = l.t === 'river', t = times * (l.w ?? 1);
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); smooth(c, l.pts); c.strokeStyle = river ? '#ffffffb0' : '#fff8e8c0'; c.lineWidth = (river ? .3 : .24) * t; c.stroke();
    c.beginPath(); smooth(c, l.pts); c.strokeStyle = river ? '#2f74a3' : '#6b4a2a'; c.lineWidth = (river ? .17 : .1) * t; if (!river) c.setLineDash([.28 * times, .2 * times]); c.stroke(); c.setLineDash([]);
  }
}
/** What is drawn and written freehand, `halo` keeping the words clear of what is under them. With `k`, how many pixels a square is, it stays large enough to read. */
export function writing(c: Ctx, items: Item[], ink: string, halo: string, font: string, k = Infinity) {
  c.strokeStyle = ink; c.lineWidth = Math.max(.08, 2.5 / k); c.lineCap = 'round'; c.lineJoin = 'round';
  for (const i of those(items, 'pen')) { c.beginPath(); smooth(c, i.pts); c.stroke(); }
  for (const i of those(items, 'text')) {
    const size = Math.max(i.size, 13 / k); c.font = `500 ${size}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.strokeStyle = halo; c.lineWidth = size * .28; c.strokeText(i.text, i.x, i.y); c.fillStyle = ink; c.fillText(i.text, i.x, i.y);
  }
}
/** The colours a map is drawn in: its own over a look's. */
export const coloursOf = (map: GameMap, look: MapColours): MapColours => ({ water: '#b9d3de', sky: '#f4f4f1', deck: '#b9b3a8', ...look, ...map.look });
const id = (colour: string) => colour.replace('#', '');

// ---- fillings that repeat ----
const HATCH = 4;
/** Clusters of three short strokes at odd angles, which meet themselves at the tile's edges. */
function hatching(c: Ctx, colour: string) {
  c.strokeStyle = colour; c.lineWidth = .05; c.lineCap = 'round';
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const n = 7, step = HATCH / n;
  c.beginPath();
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = (i + .5 + (rnd() - .5) * .35) * step, y = (j + .5 + (rnd() - .5) * .35) * step, a = rnd() * Math.PI, len = step * .46, cos = Math.cos(a), sin = Math.sin(a);
    for (const ox of [-HATCH, 0, HATCH]) for (const oy of [-HATCH, 0, HATCH]) for (const k of [-1, 0, 1]) {
      const px = x + ox - sin * k * step * .26, py = y + oy + cos * k * step * .26;
      if (px < -step || py < -step || px > HATCH + step || py > HATCH + step) continue;
      c.moveTo(px - cos * len, py - sin * len); c.lineTo(px + cos * len, py + sin * len);
    }
  }
  c.stroke();
}
const hatch = (s: Surface, col: MapColours) => { const size = col.fine ? HATCH / 2 : HATCH; return s.tile(`hatch-${id(col.hatch)}-${size}`, size, (c) => { c.scale(size / HATCH, size / HATCH); hatching(c, col.hatch); }); };
const FILL: Record<Area['kind'], (c: Ctx, ink: string) => void> = {
  water: (c, ink) => { c.strokeStyle = ink; c.globalAlpha = .55; c.lineWidth = .045; c.lineCap = 'round'; c.beginPath(); for (const [x, y] of [[.15, .4], [1.15, 1.4]] as Pt[]) { c.moveTo(x, y); c.bezierCurveTo(x + .12, y - .18, x + .22, y - .18, x + .33, y); c.bezierCurveTo(x + .44, y + .18, x + .54, y + .18, x + .66, y); } c.stroke(); },
  sky: (c, ink) => { c.strokeStyle = ink; c.globalAlpha = .6; c.lineWidth = .035; c.lineCap = 'round'; c.beginPath(); for (const [x, y] of [[.15, .3], [.9, .15], [1.5, .55], [.5, .85], [1.2, 1.05], [1.75, 1.4], [.2, 1.45], [.8, 1.75]] as Pt[]) { c.moveTo(x, y); c.lineTo(x + .1, y); } c.stroke(); },
  gap: () => {},
  deck: () => {},
};
const ripples = (s: Surface, kind: 'water' | 'sky', ink: string) => s.tile(`${kind}-${id(ink)}`, 1.3, (c) => { c.scale(.65, .65); FILL[kind](c, ink); });

// ---- marks and doors ----
/** A mark across a square of side `size` with its middle on the origin. */
export function mark(s: Surface, kind: string, size: number, ink: string, floor: string) {
  const m = MARKS.get(kind) ?? MARKS.get('trap')!, c = s.c;
  c.save(); c.scale(size / 20, size / 20); c.lineWidth = MARK_LINE; c.lineJoin = 'round'; c.lineCap = 'round'; c.setLineDash([]);
  for (const { how, d } of m.parts) s.path(d, how === 'solid' ? ink : how === 'line' ? null : floor, how === 'line' || how === 'blank' ? ink : null);
  c.restore();
}
/** A door across the origin, its wall running along x. One unit is a square. */
export function door(c: Ctx, d: Pick<Door, 'kind' | 'open' | 'w'> & { a?: number }, wall: string, floor: string, thick = 1, font = 'sans-serif') {
  const h = d.w / 2, half = .1 * thick, t = Math.max(.13, half + .03), lw = .055;
  c.lineWidth = lw; c.strokeStyle = wall; c.fillStyle = floor; c.lineCap = 'butt'; c.lineJoin = 'miter';
  const gap = () => { c.fillStyle = floor; c.fillRect(-h, -half, d.w, half * 2); };
  const jambs = () => { c.fillStyle = wall; c.fillRect(-h - .03, -t + .01, .12, t * 2 - .02); c.fillRect(h - .09, -t + .01, .12, t * 2 - .02); };
  const leaf = (x: number, w: number) => { c.fillStyle = floor; c.beginPath(); c.rect(x, -t, w, t * 2); c.fill(); c.stroke(); };
  if (d.kind === 'arch') { gap(); jambs(); return; }
  if (d.kind === 'window') { gap(); c.strokeRect(-h * .8, -.07, d.w * .8, .14); c.beginPath(); c.moveTo(-h * .8, 0); c.lineTo(h * .8, 0); c.stroke(); return; }
  if (d.kind === 'portcullis') { gap(); jambs(); c.fillStyle = wall; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(-h + .18 + (i * (d.w - .36)) / 4, 0, .05, 0, 7); c.fill(); } return; }
  if (d.kind === 'secret') {
    if (d.open) { gap(); jambs(); } else blind(c, d.w, wall, thick);
    c.rotate((-(d.a ?? 0) * Math.PI) / 180);
    c.fillStyle = floor; c.beginPath(); c.arc(0, 0, .25, 0, Math.PI * 2); c.fill();
    c.fillStyle = wall; c.font = `700 .46px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('S', 0, .02); return;
  }
  gap(); jambs();
  const w = d.w - .24;
  if (d.open) { c.beginPath(); c.moveTo(-w / 2, 0); c.lineTo(-w / 2, -w * (d.kind === 'double' ? .5 : 1)); if (d.kind === 'double') { c.moveTo(w / 2, 0); c.lineTo(w / 2, -w * .5); } c.lineWidth = lw * 1.6; c.stroke(); return; }
  if (d.kind === 'double') { leaf(-w / 2, w / 2); leaf(0, w / 2); return; }
  leaf(-w / 2, w);
  if (d.kind === 'locked') { c.fillStyle = wall; c.beginPath(); c.arc(0, 0, .07, 0, Math.PI * 2); c.fill(); }
  if (d.kind === 'trapped') { c.beginPath(); c.moveTo(-.1, -.09); c.lineTo(.1, .09); c.moveTo(.1, -.09); c.lineTo(-.1, .09); c.stroke(); }
  if (d.kind === 'oneway') { c.fillStyle = wall; c.beginPath(); c.moveTo(-.1, .18); c.lineTo(.1, .18); c.lineTo(0, .36); c.fill(); }
}
/** Plain wall where a door is that nobody has found. */
function blind(c: Ctx, w: number, wall: string, thick: number) { c.strokeStyle = wall; c.lineCap = 'butt'; c.lineWidth = .1 * thick; c.beginPath(); c.moveTo(-w / 2, 0); c.lineTo(w / 2, 0); c.stroke(); }

/** A deck's planks, along the longer way. */
function planks(c: Ctx, pts: Pt[]) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  c.beginPath();
  if (y1 - y0 > x1 - x0) for (let x = Math.ceil(x0 * 4) / 4; x < x1; x += .25) { c.moveTo(x, y0); c.lineTo(x, y1); } else for (let y = Math.ceil(y0 * 4) / 4; y < y1; y += .25) { c.moveTo(x0, y); c.lineTo(x1, y); }
}

export interface GroundOptions {
  /** Of open country: how many of its squares across one drawn square is. */
  square?: number;
  /** What is on the surface, in squares, and how many of its pixels one square is. */
  box: Box; k: number;
  grid?: boolean;
  /** Laid over a picture: no rock, and the floors let it through. */
  over?: boolean;
  walls?: boolean;
  /** For the players: what is secret is left out. */
  players?: boolean;
  font?: string;
}
export function ground(s: Surface, map: GameMap, col: MapColours, o: GroundOptions) {
  if (map.land) { country(s, map, col, o); return; }
  const { c } = s, { items } = map, { k } = o, px = 1 / k, thick = col.thick ?? 1, rings = floorOf(items), [X0, Y0, X1, Y1] = o.box;
  const floor = () => { c.beginPath(); for (const r of rings) trace(c, r, true); }, sheet = (fill: string | CanvasPattern) => { c.fillStyle = fill; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0); };
  const sea = map.around === 'sea';
  if (!o.over) {
    sheet(sea ? col.water! : col.rock);
    if (sea) sheet(ripples(s, 'water', col.ink));
    if (col.hatch && col.full && !sea) sheet(hatch(s, col));
    // A faint grid on the rock shows where to draw. Left out when tiny.
    if (o.grid && k > 9) { c.globalAlpha = col.squares ? .8 : col.full ? 0 : .28; if (c.globalAlpha) squares(c, o.box, col.grid, Math.max(px, .025)); c.globalAlpha = 1; }
  }
  for (const a of those(items, 'area')) if (a.kind === 'deck') {
    c.save(); c.beginPath(); trace(c, a.pts, true); c.fillStyle = col.deck!; c.fill(); c.clip(); planks(c, a.pts); c.strokeStyle = col.ink; c.globalAlpha = .3; c.lineWidth = .025; c.stroke(); c.restore();
    c.beginPath(); trace(c, a.pts, true); c.strokeStyle = col.wall; c.lineWidth = .2; c.lineJoin = 'round'; c.stroke();
  }
  c.lineJoin = 'round';
  if (col.hatch && !col.full && !sea) { floor(); if (!o.over) { c.strokeStyle = col.rock; c.lineWidth = 1.2; c.stroke(); } c.strokeStyle = hatch(s, col); c.lineWidth = 1.2; c.stroke(); }
  c.lineJoin = 'miter';
  floor(); c.strokeStyle = col.wall; c.lineWidth = .2 * thick; c.stroke();
  c.fillStyle = col.floor; if (o.over) c.globalAlpha = .8; c.fill('evenodd'); c.globalAlpha = 1;
  const areas = those(items, 'area').filter((a) => a.kind !== 'deck'), gaps = areas.filter((a) => a.kind === 'gap'), turned = those(items, 'shape').filter((i) => i.turn && !i.cut);
  if (areas.length || turned.length || (o.grid && k > 6)) {
    c.save(); floor(); c.clip('evenodd');
    for (const a of areas) if (a.kind !== 'gap') for (const fill of [a.kind === 'sky' ? col.sky! : col.water!, ripples(s, a.kind as 'water', col.ink)]) { c.beginPath(); trace(c, a.pts, true); c.fillStyle = fill; c.fill(); }
    if (o.grid && k > 6) {
      const inner: Box = [Math.max(X0, Math.min(...rings.flat().map((p) => p[0]))), Math.max(Y0, Math.min(...rings.flat().map((p) => p[1]))), Math.min(X1, Math.max(...rings.flat().map((p) => p[0]))), Math.min(Y1, Math.max(...rings.flat().map((p) => p[1])))];
      if (inner[2] > inner[0] && inner[3] > inner[1]) {
        // A turned floor has squares of its own.
        c.save(); if (turned.length) { c.beginPath(); c.rect(inner[0], inner[1], inner[2] - inner[0], inner[3] - inner[1]); for (const t of turned) trace(c, t.pts, true); c.clip('evenodd'); }
        squares(c, inner, col.grid, Math.max(px, .025)); c.restore();
      }
      for (const t of turned) turnedSquares(c, t, col.grid, Math.max(px, .025));
    }
    // Nothing of the floor shows in a gap, its squares least of all.
    for (const a of gaps) { c.beginPath(); trace(c, a.pts, true); c.fillStyle = col.ink; c.fill(); }
    c.restore();
  }
  floor(); c.strokeStyle = col.wall; c.lineWidth = .1 * thick; c.stroke();
  lines(c, items);
  c.strokeStyle = col.wall; c.lineWidth = .16 * Math.min(thick, 1.4); c.lineCap = 'square'; c.lineJoin = 'miter';
  if (o.walls !== false) { const walls = those(items, 'wall'); if (walls.length) { c.beginPath(); for (const i of walls) trace(c, i.pts, false); c.stroke(); } }
  for (const i of those(items, 'door')) { c.save(); c.translate(i.x, i.y); c.rotate((i.a * Math.PI) / 180); if (o.players && unfound(i)) blind(c, i.w, col.wall, thick); else door(c, i, col.wall, col.floor, Math.min(thick, 1.5), o.font); c.restore(); }
  for (const i of those(items, 'symbol')) {
    if (o.players && unfound(i)) continue;
    c.save(); c.translate(i.x, i.y);
    if (i.kind === 'way-out') wayOut(s, i, rings, col, thick); else { c.rotate((i.a * Math.PI) / 180); mark(s, i.kind, i.s, col.ink, col.floor); }
    c.restore();
  }
}
/** A passage that runs on past the map: its end stands open, with an arrow to say so. `s` is how wide it is, and `a` which way it goes. */
function wayOut(s: Surface, i: Sym, rings: Pt[][], col: MapColours, thick: number) {
  const { c } = s, r = (i.a * Math.PI) / 180, there = (d: number) => inFloor(rings, i.x + Math.sin(r) * d, i.y - Math.cos(r) * d);
  let d = 0; while (d < 3 && there(d + .05)) d += .05;
  c.rotate(r);
  if (d < 3) { c.fillStyle = col.floor; c.fillRect(-i.s / 2, -d - .16 * thick, i.s, .16 * thick + .12); }
  mark(s, 'way-out', .7, col.ink, col.floor);
}
function turnedSquares(c: Ctx, s: Shape, colour: string, width: number) {
  const [x, y] = s.pts[0]!, reach = Math.ceil(Math.max(...s.pts.map((p) => Math.hypot(p[0] - x, p[1] - y)))) + 1;
  c.save(); c.beginPath(); trace(c, s.pts, true); c.clip();
  c.translate(x, y); c.rotate((s.turn! * Math.PI) / 180); squares(c, [-reach, -reach, reach, reach], colour, width); c.restore();
}
