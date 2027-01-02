// Draws a map on a 2D canvas: the screen, exports and thumbnails all come through paint(). The ground of a map on squares is
// painted by ../map/paint.ts, which a book uses too; what only a table has is painted here.
import { SITES, TERRAIN, type Look } from './content';
import type { Actor, GameMap, Item, Key, Pt } from './model';
import { groundOf, hexAt, hexCentre, hexCorners, hexKey, hexOf, itemBox } from './geo';
import { drawGlyphs } from '../map/glyphs';
import { canHide, forPlayers, isHid } from './veil';
import { coloursOf, ground, lines, mark, squares, those, trace, writing } from '../map/paint';
import type { Surface } from '../map/surface';

type Ctx = CanvasRenderingContext2D;
export interface View { x: number; y: number; k: number }
export interface PaintOptions {
  look: Look; w: number; h: number; view: View;
  grid?: boolean; keys?: boolean; tokens?: Actor[]; selected?: string[]; actorId?: string; turnIds?: string[];
  /** 0 to 1: how solid unexplored ground is. */
  fog?: number;
  /** Draw the walls over a picture that is itself the ground. Its own art usually shows them already. */
  walls?: boolean;
  /** In the look's colours, though the map has its own. */
  plain?: boolean;
  /** Drawn for the players: nothing on it that only the referee knows. */
  players?: boolean;
  /** Say what the players are not shown: a ring round each such thing, and an eye by each name they have. */
  veils?: boolean; images?: (src: string) => HTMLImageElement | null; onImage?: () => void;
}
const TAU = Math.PI * 2;
/** The type of the look being painted. */
export let FONT = 'Jost, sans-serif';

// ---- pictures of sites ----
const pictures = new Map<string, HTMLImageElement>();
const ART = new Map(SITES.map((s) => [s.id, s.svg]));
export const artSvg = (svg: string, ink: string, fill: string, size = 160) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-10 -10 20 20">${svg.replaceAll('{ink}', ink).replaceAll('{fill}', fill)}</svg>`;
function picture(kind: string, ink: string, fill: string, onImage?: () => void): HTMLImageElement | null {
  const id = `${kind}|${ink}|${fill}`;
  let img = pictures.get(id);
  if (!img) {
    img = new Image();
    if (onImage) img.addEventListener('load', onImage, { once: true });
    img.src = `data:image/svg+xml,${encodeURIComponent(artSvg(ART.get(kind) ?? '', ink, fill))}`;
    pictures.set(id, img);
  } else if (!img.complete && onImage) img.addEventListener('load', onImage, { once: true });
  return img.complete && img.naturalWidth ? img : null;
}
/** Waits for every picture a map needs, so an export never misses one. */
export async function preload(map: GameMap) {
  const kinds = Object.values(map.hexes).flatMap((h) => (h.c ? [h.c] : []));
  for (const k of new Set(kinds)) picture(k, '#14222d', '#ffffff');
  await Promise.all([...pictures.values()].map((i) => i.decode().catch(() => {})));
}

// ---- the canvas as something to paint on ----
/** DOTS is how many pixels a repeated filling has to a square. */
const tiles = new Map<string, HTMLCanvasElement>(), DOTS = 128, paths = new Map<string, Path2D>();
export const canvasSurface = (c: Ctx): Surface => ({
  c,
  path(d, fill, stroke) { let p = paths.get(d); if (!p) paths.set(d, (p = new Path2D(d))); if (fill) { c.fillStyle = fill; c.fill(p); } if (stroke) { c.strokeStyle = stroke; c.stroke(p); } },
  tile(id, size, marks) {
    let t = tiles.get(id);
    if (!t) { tiles.set(id, (t = document.createElement('canvas'))); t.width = t.height = size * DOTS; const g = t.getContext('2d')!; g.scale(DOTS, DOTS); marks(g); }
    const p = c.createPattern(t, 'repeat')!; p.setTransform(new DOMMatrix().scale(1 / DOTS)); return p;
  },
});

/** In a look's own colours. What a map is drawn on is no colour, so open country in hexes stays in them. */
const plainly = (m: GameMap): GameMap => ({ ...m, look: m.look?.hexes ? { hexes: true } : undefined });

const parted = new WeakMap<GameMap, { map: GameMap; notes: Item[] }>();
/** A map without what was laid on top of it, and that by itself. */
function part(map: GameMap) {
  let got = parted.get(map); const notes = map.items.filter((i) => i.over);
  if (!got) parted.set(map, (got = notes.length ? { map: { ...map, items: map.items.filter((i) => !i.over) }, notes } : { map, notes }));
  return got;
}
/** The ink of what is laid on top of a locked map, told apart from the book's own at a glance. */
const NOTE = '#c2261c';
function drawNotes(c: Ctx, notes: Item[], k: number) {
  writing(c, notes, NOTE, '#ffffffd9', FONT, k);
  for (const i of those(notes, 'symbol')) { c.save(); c.translate(i.x, i.y); c.rotate((i.a * Math.PI) / 180); mark(canvasSurface(c), i.kind, Math.max(i.s, 15 / k), NOTE, '#ffffff'); c.restore(); }
}
/** Paints a map. Order, bottom to top: rock, image, floor, grid, walls, marks, unexplored ground, what was laid on top, tokens, selection. */
export function paint(c: Ctx, whole: GameMap, o: PaintOptions) {
  if (o.players) whole = forPlayers(whole);
  const { map, notes } = part(whole);
  FONT = o.look.font;
  const { view: v, w, h } = o, col = coloursOf(o.plain ? plainly(map) : map, o.look.map), dpr = c.getTransform().a, k = v.k;
  const sel = new Set(o.selected);
  const X0 = -v.x / k, Y0 = -v.y / k, X1 = (w - v.x) / k, Y1 = (h - v.y) / k;
  const world = () => c.setTransform(dpr * k, 0, 0, dpr * k, dpr * v.x, dpr * v.y);
  const screen = () => c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const px = 1 / k;
  screen(); c.globalAlpha = 1; c.setLineDash([]);
  c.fillStyle = map.kind === 'hex' ? o.look.map.fog : col.rock; c.fillRect(0, 0, w, h);
  world();
  if (map.image) {
    const img = o.images?.(map.image.src);
    if (img) { c.globalAlpha = map.image.opacity; c.drawImage(img, map.image.x, map.image.y, map.image.w, map.image.h); c.globalAlpha = 1; }
  }
  if (map.image?.ground && map.kind === 'square') {
    const { x, y, w: iw, h: ih } = map.image;
    c.save(); c.beginPath(); c.rect(x, y, iw, ih); c.clip();
    // Rock dug out of the picture covers it.
    c.beginPath(); c.rect(x, y, iw, ih); for (const r of groundOf(map)) trace(c, r, true); c.fillStyle = col.rock; c.fill('evenodd');
    if (o.grid && k > 9) { c.globalAlpha = .4; squares(c, [Math.max(x, X0), Math.max(y, Y0), Math.min(x + iw, X1), Math.min(y + ih, Y1)], col.grid, px); c.globalAlpha = 1; }
    c.restore();
  }
  const seenHexes = map.kind === 'hex' ? visibleHexes(X0, Y0, X1, Y1) : [];
  if (map.kind === 'square') {
    ground(canvasSurface(c), map, col, { box: [X0, Y0, X1, Y1], k, grid: o.grid, over: !!map.image, walls: wallsShow(map, o.walls), players: o.players, font: FONT });
  } else {
    for (const [q, r] of seenHexes) {
      const t = TERRAIN.get(map.hexes[hexKey([q, r])]?.t ?? '');
      c.beginPath(); trace(c, hexCorners(q, r), true);
      if (t) { c.fillStyle = t.color; c.fill(); }
      if (o.grid) { c.strokeStyle = t ? '#00000038' : col.grid; c.lineWidth = Math.max(px * .8, .02); c.stroke(); }
      if (t && k > 9) { const [x, y] = hexCentre(q, r); c.save(); c.translate(x, y); drawGlyphs(c, t.glyphs, .8, t.ink); c.restore(); }
    }
  }

  if (map.kind === 'hex') lines(c, map.items);
  if (map.kind === 'hex') for (const [q, r] of seenHexes) {
    const site = map.hexes[hexKey([q, r])]?.c;
    const img = site && picture(site, '#14222d', '#ffffff', o.onImage);
    if (img) { const [x, y] = hexCentre(q, r); c.fillStyle = '#ffffffd9'; c.beginPath(); c.arc(x, y, .5, 0, TAU); c.fill(); c.drawImage(img, x - .42, y - .42, .84, .84); }
  }
  writing(c, map.items, col.ink, map.kind === 'hex' ? '#ffffffcc' : col.floor, FONT);
  if (o.keys !== false) for (const i of those(map.items, 'key')) drawKey(o.veils && isHid(map, i) && map.land ? .5 : 1, c, i, k, sel.has(i.id) ? col.select : col.ink, map.kind === 'hex' ? '#ffffff' : col.floor, map.image?.ground ? 5 : 1.7);

  if (o.veils) drawVeils(c, whole, k);
  if (map.fog.on && (o.fog ?? 1) > 0) cover(c, map, o, dpr);
  world();
  if (notes.length) drawNotes(c, notes, k);
  if (o.tokens) drawTokens(c, map, o, px);
  if (sel.size) {
    c.save(); if ((o.fog ?? 1) === 1) toSeen(c, map);
    c.strokeStyle = col.select; c.lineWidth = 2 * px; c.lineJoin = 'round';
    for (const i of whole.items) if (sel.has(i.id)) outline(c, i, px);
    c.restore();
  }
  screen();
}

/** On the referee's map: a red ring round what the players are not shown, and an eye by each name that they see. */
function drawVeils(c: Ctx, map: GameMap, k: number) {
  c.lineWidth = 2 / k; c.strokeStyle = NOTE;
  for (const i of map.items) {
    if (i.over || !canHide(i) || !('x' in i)) continue;
    const hid = isHid(map, i);
    if (i.t !== 'key') { if (hid) { c.beginPath(); c.arc(i.x, i.y, Math.max(.55, 11 / k), 0, TAU); c.stroke(); } continue; }
    if (hid || !i.name || !isSeen(map, i.x, i.y)) continue;
    const s = Math.max(1, 24 / k), x = i.x - .62 * s, y = i.y - .42 * s;
    c.beginPath(); c.ellipse(x, y, .24 * s, .15 * s, 0, 0, TAU); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = .05 * s; c.strokeStyle = '#16232e'; c.stroke();
    c.beginPath(); c.arc(x, y, .08 * s, 0, TAU); c.fillStyle = '#16232e'; c.fill(); c.lineWidth = 2 / k; c.strokeStyle = NOTE;
  }
}
export function visibleHexes(x0: number, y0: number, x1: number, y1: number): Pt[] {
  const out: Pt[] = [], R3 = Math.sqrt(3);
  for (let q = Math.floor((x0 - 1) / 1.5); q <= Math.ceil((x1 + 1) / 1.5); q++)
    for (let r = Math.floor(y0 / R3 - q / 2 - 1); r <= Math.ceil(y1 / R3 - q / 2 + 1); r++) out.push([q, r]);
  return out;
}
/** Keys keep a readable size on screen when the map is far away. */
/** Keys grow as the map shrinks, by up to `most`: further on a picture, whose squares are many and small. */
function drawKey(alpha: number, c: Ctx, i: Key, k: number, ink: string, paper: string, most: number) {
  const s = Math.min(most, Math.max(1, (most > 2 ? 24 : 29) / k));
  c.save(); c.globalAlpha = alpha; c.translate(i.x, i.y); c.scale(s, s); c.translate(-i.x, -i.y);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `600 .5px ${FONT}`;
  // A player has the name of a book's place, and nothing says that it has a number.
  const y = i.n ? i.y + .56 : i.y;
  if (i.n) {
    const w = Math.max(.62, c.measureText(i.n).width + .26);
    c.fillStyle = ink; c.beginPath(); c.roundRect(i.x - w / 2, i.y - .31, w, .62, .16); c.fill();
    c.fillStyle = paper; c.fillText(i.n, i.x, i.y + .03);
  }
  if (i.name && (!i.n || k > 19)) {
    c.font = `500 .36px ${FONT}`; c.lineJoin = 'round'; c.lineWidth = .14; c.strokeStyle = paper; c.fillStyle = ink;
    c.strokeText(i.name, i.x, y); c.fillText(i.name, i.x, y);
  }
  c.restore();
}
let coverCanvas: HTMLCanvasElement | null = null;
/** Unexplored ground is plain paper: the map seems to draw itself as the party goes. Where it shows through, stripes tell it from the rest. */
function cover(c: Ctx, map: GameMap, o: PaintOptions, dpr: number) {
  const f = (coverCanvas ??= document.createElement('canvas')), W = Math.ceil(o.w * dpr), H = Math.ceil(o.h * dpr);
  if (f.width !== W || f.height !== H) { f.width = W; f.height = H; }
  const g = f.getContext('2d')!, k = o.view.k * dpr;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over';
  g.fillStyle = o.look.map.fog; g.fillRect(0, 0, W, H);
  if ((o.fog ?? 1) < 1) stripes(g, o, dpr);
  g.globalCompositeOperation = 'destination-out'; g.setTransform(k, 0, 0, k, o.view.x * dpr, o.view.y * dpr);
  found(g, map); g.fill();
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = o.fog ?? 1; c.drawImage(f, 0, 0); c.globalAlpha = 1;
}
/** The outline of what is explored. */
function found(c: Ctx, map: GameMap) {
  c.beginPath();
  for (const s of Object.keys(map.fog.seen)) {
    const [x, y] = hexOf(s);
    if (map.kind === 'hex') trace(c, hexCorners(x, y, 1.04), true); else c.roundRect(x - .42, y - .42, 1.84, 1.84, .3);
  }
}
/** Draws only on explored ground from here on, so that a line round a thing does not give away the rest of it. */
export function toSeen(c: Ctx, map: GameMap) { if (map.fog.on) { found(c, map); c.clip(); } }
/** Slanting lines as far apart at any zoom, which move with the map. */
function stripes(g: Ctx, o: PaintOptions, dpr: number) {
  const gap = 12, at = (((o.view.x + o.view.y) % gap) + gap) % gap;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.strokeStyle = o.look.map.hatch || o.look.map.wall; g.globalAlpha = .5; g.lineWidth = 1;
  g.beginPath(); for (let s = at; s < o.w + o.h; s += gap) { g.moveTo(s, 0); g.lineTo(s - o.h, o.h); } g.stroke(); g.globalAlpha = 1;
}
/** Whether walls are drawn, and so can be picked. */
export const wallsShow = (map: GameMap, asked = false) => !map.image?.ground || !!map.image.lines || asked;
export const isSeen = (map: GameMap, x: number, y: number) =>
  !map.fog.on || !!map.fog.seen[map.kind === 'hex' ? hexKey(hexAt(x, y)) : `${Math.floor(x)},${Math.floor(y)}`];

function drawTokens(c: Ctx, map: GameMap, o: PaintOptions, px: number) {
  for (const a of o.tokens!) {
    if (a.side === 'foe' && (o.fog ?? 1) > .9 && !isSeen(map, a.x, a.y)) continue;
    const r = .4;
    c.globalAlpha = a.down ? .45 : 1;
    if (a.id === o.actorId || o.turnIds?.includes(a.id)) { c.beginPath(); c.arc(a.x, a.y, r + .1, 0, TAU); c.fillStyle = o.look.map.select; c.fill(); }
    c.beginPath();
    // The party is round and foes are square, so sides never depend on colour alone.
    if (a.side === 'party') c.arc(a.x, a.y, r, 0, TAU); else c.roundRect(a.x - r * .92, a.y - r * .92, r * 1.84, r * 1.84, .1);
    c.fillStyle = a.color; c.fill();
    const pic = a.pic && o.images?.(a.pic);
    if (pic) {
      // The colour stays as a ring round the picture.
      const s = r - .055; c.save(); c.beginPath();
      if (a.side === 'party') c.arc(a.x, a.y, s, 0, TAU); else c.roundRect(a.x - s * .92, a.y - s * .92, s * 1.84, s * 1.84, .07);
      c.clip(); c.drawImage(pic, a.x - s, a.y - s, s * 2, s * 2); c.restore();
      c.beginPath(); if (a.side === 'party') c.arc(a.x, a.y, r, 0, TAU); else c.roundRect(a.x - r * .92, a.y - r * .92, r * 1.84, r * 1.84, .1);
    }
    c.lineWidth = .05; c.strokeStyle = '#ffffff'; c.stroke();
    c.lineWidth = px; c.strokeStyle = '#000000aa'; c.stroke();
    if (pic) {
      // The letters move to a corner, so three goblins with one face can be told apart.
      c.font = `600 .24px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      const w = Math.max(.3, c.measureText(a.letter).width + .14), x = a.x + r - w / 2 + .06, y = a.y + r - .1;
      c.fillStyle = a.color; c.beginPath(); c.roundRect(x - w / 2, y - .15, w, .3, .1); c.fill(); c.lineWidth = .025; c.strokeStyle = '#ffffff'; c.stroke();
      c.fillStyle = '#ffffff'; c.fillText(a.letter, x, y + .015);
    } else { c.fillStyle = '#ffffff'; c.font = `600 ${a.letter.length > 2 ? .3 : a.letter.length > 1 ? .38 : .5}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(a.letter, a.x, a.y + .03); }
    if (a.down) { c.strokeStyle = o.look.map.select; c.lineWidth = .08; c.beginPath(); c.moveTo(a.x - .28, a.y - .28); c.lineTo(a.x + .28, a.y + .28); c.stroke(); }
    c.globalAlpha = 1;
  }
}
function outline(c: Ctx, i: Item, px: number) {
  c.beginPath();
  if (i.t === 'shape') { if (i.cut) c.setLineDash([6 * px, 4 * px]); trace(c, i.pts, true); }
  else if ('pts' in i) trace(c, i.pts, false);
  else { const [x0, y0, x1, y1] = itemBox(i), m = 3 * px; c.roundRect(x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m, 4 * px); }
  c.stroke(); c.setLineDash([]);
}

/** The map as a picture, `k` pixels to a cell, with a margin of one. */
export async function toPng(map: GameMap, box: [number, number, number, number], k: number, o: Omit<PaintOptions, 'w' | 'h' | 'view'>): Promise<Blob> {
  await document.fonts.ready; await preload(map);
  const m = 1.2, w = Math.ceil((box[2] - box[0] + 2 * m) * k), h = Math.ceil((box[3] - box[1] + 2 * m) * k);
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d')!; c.setTransform(1, 0, 0, 1, 0, 0);
  paint(c, map, { ...o, w, h, view: { k, x: (m - box[0]) * k, y: (m - box[1]) * k } });
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('That picture is too large for this browser. Choose a smaller size.'))), 'image/png'));
}
