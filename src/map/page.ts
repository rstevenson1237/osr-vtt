// A map as a page of a book: fitted to a box, each place marked with its code, with its scale, its compass and a key to its marks.
import { boxOf, doorSeg, floorOf, inFloor, itemBox, ringSegs, type Box, type Seg } from '../lib/geo';
import type { GameMap, Item, Pt } from '../lib/model';
import { LOOKS, MARKS, type MapColours } from './catalog';
import { coloursOf, door, ground, mark, those, unfound, writing } from './paint';
import type { Place } from './read';
import { SvgSurface, textWidth } from './surface';

export interface PageAsk {
  /** The room there is, and what it is measured in. */
  fit: { w: number; h: number; unit: 'px' | 'mm' };
  /** Left out, the one kind of place shown is every place. */
  part?: string[];
  /** For the players: no codes, no notes, and nothing secret. */
  players?: boolean;
  /** Numbers along the edges, for whoever is drawing it. */
  rulers?: boolean;
  /** Only these squares, as "x,y". */
  seen?: string[];
  font?: string;
}
const FONT = "'Alegreya Sans', 'Segoe UI', Helvetica, Arial, sans-serif", MARGIN = 1.4;
/** Doors that need telling from a plain one. */
const KEYED: Record<string, string> = { locked: 'Locked door', secret: 'Secret door', double: 'Double door', trapped: 'Trapped door', portcullis: 'Bars', oneway: 'One-way door', window: 'Window' };
const meets = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

export function page(map: GameMap, places: Place[], ask: PageAsk): { svg: string; unplaced: string[] } {
  const font = ask.font ?? FONT, px = ask.fit.unit === 'mm' ? 96 / 25.4 : 1, W = ask.fit.w * px, H = ask.fit.h * px, u = ask.fit.unit === 'mm' ? .82 : 1;
  const col = coloursOf(map, LOOKS[0]!.map), items = ask.players ? map.items.filter((i) => !(i.t === 'symbol' && unfound(i))) : map.items, shown = ask.part ? places.filter((p) => ask.part!.includes(p.code)) : places;
  const all = ask.part ? shown.map((p) => p.box) : items.filter((i) => !(i.t === 'shape' && i.cut) && i.t !== 'key').map(itemBox);
  if (!all.length) throw new Error(ask.part ? `This map holds no ${ask.part.join(', ')}.` : 'This map holds nothing to draw.');
  const [bx0, by0, bx1, by1] = boxOf(all.flatMap((b): Pt[] => [[b[0], b[1]], [b[2], b[3]]])), box: Box = [bx0 - MARGIN, by0 - MARGIN, bx1 + MARGIN, by1 + MARGIN], bw = box[2] - box[0], bh = box[3] - box[1];

  // ---- the key and the scale stand beside the map or under it, whichever leaves the map larger ----
  const entries = keyOf(items, col, !!ask.players), row = 21 * u, small = 12 * u, colW = 40 * u + Math.max(60 * u, ...entries.map((e) => textWidth(e.name, small)));
  const side = (cols: number) => { const rows = Math.ceil(entries.length / cols); return { w: Math.max(140 * u, cols * colW + 10 * u), h: rows ? rows * row + 12 * u : 0, rows }; };
  const right = side(1), rightK = Math.min((W - right.w - 10 * u) / bw, H / bh), across = Math.max(1, Math.floor((W - 140 * u) / colW)), under = side(across), underH = Math.max(46 * u, under.h) + 8 * u, underK = Math.min(W / bw, (H - underH) / bh);
  const beside = rightK >= underK && right.h + 56 * u <= H, k = Math.min(64 * u, Math.max(.5, beside ? rightK : underK)), mw = bw * k, mh = bh * k;
  const pageW = beside ? mw + 10 * u + right.w : Math.max(mw, 140 * u + under.w), pageH = beside ? Math.max(mh, right.h + 56 * u) : mh + underH;

  const s = new SvgSurface(), { c } = s, world = () => c.setTransform(k, 0, 0, k, -box[0] * k, -box[1] * k), flat = () => c.setTransform(1, 0, 0, 1, 0, 0);
  c.save(); c.beginPath(); c.rect(0, 0, mw, mh); c.clip(); world();
  if (ask.seen) { c.beginPath(); for (const q of ask.seen) { const [x, y] = q.split(',').map(Number) as [number, number]; c.rect(x, y, 1, 1); } c.clip(); }
  ground(s, { ...map, items }, col, { box, k: Math.max(k, 10), grid: true, players: ask.players, font });
  writing(c, items, col.ink, col.floor, font); flat(); c.restore();
  c.strokeStyle = col.ink; c.lineWidth = u; c.strokeRect(.5 * u, .5 * u, mw - u, mh - u);

  if (ask.rulers) for (const [a, b, across] of [[box[0], box[2], true], [box[1], box[3], false]] as const) for (let v = Math.ceil(a / 2) * 2; v < b; v += 2) words(String(v), across ? (v - a) * k : 9 * u, across ? 8 * u : (v - a) * k, 9 * u, true);

  const unplaced = ask.players ? [] : labels(s, map, shown, { k, u, font, col, at: ([x, y]) => [(x - box[0]) * k, (y - box[1]) * k], w: mw, h: mh });
  const x = beside ? mw + 10 * u : 0, y = beside ? 0 : mh + 8 * u;
  scaleBar(x + .5 * u, y + .5 * u, beside ? right.w - u : 132 * u);
  if (entries.length) key(beside ? x + .5 * u : 140 * u, beside ? 56 * u : y + .5 * u, beside ? right : under, beside ? 1 : across);
  const size = (v: number): string => `${Math.round((v / px) * 100) / 100}${ask.fit.unit === 'mm' ? 'mm' : ''}`;
  return { svg: s.svg(pageW, pageH, [size(pageW), size(pageH)]), unplaced };

  function frame(fx: number, fy: number, w: number, h: number) { c.beginPath(); c.roundRect(fx, fy, w, h, 4 * u); c.fillStyle = '#ffffff'; c.fill(); c.strokeStyle = col.ink; c.lineWidth = u; c.stroke(); }
  function words(t: string, tx: number, ty: number, fs: number, mid = false) { c.font = `${fs}px ${font}`; c.textAlign = mid ? 'center' : 'left'; c.textBaseline = 'middle'; c.fillStyle = col.ink; c.fillText(t, tx, ty); }
  function scaleBar(fx: number, fy: number, w: number) {
    frame(fx, fy, w, 45 * u);
    const room = w - 52 * u, n = [40, 30, 20, 10, 8, 6, 5, 4, 3, 2, 1].find((v) => v * k <= room) ?? 1, long = Math.min(room, n * k), bar = fx + 10 * u, top = fy + 18 * u, parts = n > 1 ? 2 : 1, tidy = (v: number) => String(Math.round(v * 100) / 100);
    for (let i = 0; i < parts; i++) { c.beginPath(); c.rect(bar + (long / parts) * i, top, long / parts, 4.5 * u); c.fillStyle = i ? '#ffffff' : col.ink; c.fill(); c.strokeStyle = col.ink; c.lineWidth = .8 * u; c.stroke(); }
    words('0', bar, top - 7 * u, 10.5 * u, true); words(`${tidy(n * map.scale.per)} ${map.scale.unit}`, bar + long, top - 7 * u, 10.5 * u, true); words(`1 square is ${tidy(map.scale.per)} ${map.scale.unit}`, bar - 2 * u, top + 16 * u, 10 * u);
    const nx = fx + w - 13 * u; c.beginPath(); c.moveTo(nx, fy + 6 * u); c.lineTo(nx + 5 * u, fy + 21 * u); c.lineTo(nx, fy + 17.5 * u); c.lineTo(nx - 5 * u, fy + 21 * u); c.closePath(); c.fillStyle = col.ink; c.fill(); words('N', nx, fy + 29 * u, 10.5 * u, true);
  }
  function key(fx: number, fy: number, b: { h: number; w: number; rows: number }, cols: number) {
    frame(fx, fy, beside ? b.w - u : Math.min(cols, Math.ceil(entries.length / b.rows)) * colW + 8 * u, b.h);
    entries.forEach((e, i) => { const ex = fx + 8 * u + Math.floor(i / b.rows) * colW, ey = fy + 6 * u + (i % b.rows) * row + row / 2; c.save(); c.translate(ex + 9 * u, ey); e.draw(s, 17 * u); c.restore(); words(e.name, ex + 25 * u, ey, small); });
  }
  function keyOf(list: Item[], colours: MapColours, players: boolean) {
    const out: { name: string; draw: (s: SvgSurface, size: number) => void }[] = [], once = (l: string[]) => [...new Set(l)];
    for (const kind of once(those(list, 'symbol').map((i) => i.kind))) if (kind !== 'way-out') out.push({ name: MARKS.get(kind)?.label ?? kind, draw: (q, size) => mark(q, kind, size, colours.ink, colours.floor) });
    for (const kind of once(those(list, 'door').map((i) => i.kind))) if (KEYED[kind] && !(players && kind === 'secret')) out.push({ name: KEYED[kind]!, draw: (q, size) => { q.c.scale(size, size); q.c.strokeStyle = colours.wall; q.c.lineWidth = .12; q.c.beginPath(); q.c.moveTo(-.75, 0); q.c.lineTo(.75, 0); q.c.stroke(); door(q.c, { kind, w: .8, a: 0 }, colours.wall, colours.floor, 1, font); } });
    for (const [kind, name] of [['water', 'Water'], ['sky', 'Open to the sky']] as const) if (those(list, 'area').some((i) => i.kind === kind)) out.push({ name, draw: (q, size) => { q.c.beginPath(); q.c.rect(-size / 2, -size * .36, size, size * .72); q.c.fillStyle = colours[kind]!; q.c.fill(); q.c.strokeStyle = colours.ink; q.c.lineWidth = size * .05; q.c.stroke(); } });
    return out;
  }
}

// ---- words on the map ----
interface Sheet { k: number; u: number; font: string; col: MapColours; at: (p: Pt) => Pt; w: number; h: number }
const cuts = ([x0, y0, x1, y1]: Seg, b: Box) => { let lo = 0, hi = 1; for (const [p, q] of [[x0 - x1, x0 - b[0]], [x1 - x0, b[2] - x0], [y0 - y1, y0 - b[1]], [y1 - y0, b[3] - y0]] as const) { if (Math.abs(p) < 1e-9) { if (q < 0) return false; } else if (p < 0) lo = Math.max(lo, q / p); else hi = Math.min(hi, q / p); } return lo < hi; };
/** Writes each place's code and each note, clear of walls, doors, marks and each other. Hands back what found no room. */
function labels(s: SvgSurface, map: GameMap, places: Place[], v: Sheet): string[] {
  const { u, k, at } = v, taken: Box[] = [], unplaced: string[] = [], on = (b: Box): Box => [...at([b[0], b[1]]), ...at([b[2], b[3]])] as Box, grow = (b: Box, m: number): Box => [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
  const walls = [...floorOf(map.items).flatMap((r) => ringSegs(r)), ...those(map.items, 'wall').flatMap((w) => ringSegs(w.pts, false))].map(([a, b, c, d]): Seg => [...at([a, b]), ...at([c, d])] as Seg), thick = .09 * (v.col.thick ?? 1) * k + 1;
  for (const i of those(map.items, 'symbol')) taken.push(on(grow(itemBox(i), i.kind === 'way-out' ? -.12 : -.06)));
  for (const d of those(map.items, 'door')) { const g = doorSeg(d); taken.push(on(grow([Math.min(g[0], g[2]), Math.min(g[1], g[3]), Math.max(g[0], g[2]), Math.max(g[1], g[3])], .14))); }
  const free = (b: Box) => b[0] > 2 && b[1] > 2 && b[2] < v.w - 2 && b[3] < v.h - 2 && !taken.some((t) => meets(t, b)), clear = (b: Box) => { const g = grow(b, thick); return !walls.some((w) => cuts(w, g)); };
  const put = (lines: string[], b: Box, fs: number, bold: boolean, inside: boolean) => {
    const { c } = s, halo = inside ? v.col.floor : v.col.hatch ? v.col.paper : v.col.floor; c.setTransform(1, 0, 0, 1, 0, 0); c.font = bold ? `700 ${fs}px ${v.font}` : `italic 500 ${fs}px ${v.font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    // Over hatching, words need plain paper behind them.
    if (!inside && v.col.hatch) { c.beginPath(); c.roundRect(b[0] - u, b[1] - u, b[2] - b[0] + 2 * u, b[3] - b[1] + 2 * u, 2 * u); c.fillStyle = halo; c.fill(); }
    lines.forEach((t, i) => { const x = (b[0] + b[2]) / 2, y = b[1] + fs * (.58 + i * 1.08); c.strokeStyle = halo; c.lineWidth = fs * .3; c.strokeText(t, x, y); c.fillStyle = v.col.ink; c.fillText(t, x, y); });
    taken.push(b);
  };
  // Notes stand by their marks; the codes, which can stand anywhere in a room, take what is left.
  for (const i of those(map.items, 'symbol')) {
    if (!i.to) continue;
    const say = i.kind === 'way-out' ? i.to : `${/up$/.test(i.kind) ? 'Up' : /down$/.test(i.kind) ? 'Down' : 'To'}${/(up|down)$/.test(i.kind) ? ' to' : ''} ${i.to}`, half = say.lastIndexOf(' ', Math.ceil(say.length / 2) + 1), forms = [[say], ...(half > 0 ? [[say.slice(0, half), say.slice(half + 1)]] : [])];
    const home = places.find((p) => inFloor(p.outline, i.x, i.y)), elsewhere = (q: Box) => { const m = back((q[0] + q[2]) / 2, (q[1] + q[3]) / 2); return places.some((p) => p !== home && inFloor(p.outline, ...m)); };
    let done = false;
    for (const fs of [11 * u, 9.5 * u]) for (const lines of forms) for (const strict of [true, false]) {
      if (done) break;
      const w = Math.max(...lines.map((t) => textWidth(t, fs))) + 2 * u, h = fs * 1.08 * lines.length + 1, b = around(at([i.x, i.y]), w, h, 1.6 * k + 14 * u, (q) => free(q) && (!strict || clear(q)) && !elsewhere(q));
      if (b) { put(lines, b, fs, false, onFloor(b)); done = true; }
    }
    if (!done) unplaced.push(say);
  }
  // The smallest places choose first.
  for (const p of [...places].sort((a, b) => (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]))) {
    const home = at(p.at); let best = null as { b: Box; fs: number; score: number } | null;
    for (const fs of [13 * u, 11 * u, 9.5 * u]) {
      const w = textWidth(p.code, fs, true) + 2 * u, h = fs * 1.1, step = Math.max(3 * u, k / 5), [x0, y0] = at([p.box[0], p.box[1]]), [x1, y1] = at([p.box[2], p.box[3]]);
      for (let x = x0 + w / 2; x <= x1 - w / 2 + .1; x += step) for (let y = y0 + h / 2; y <= y1 - h / 2 + .1; y += step) {
        const b: Box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2], q: Pt = [p.box[0] + (x - x0) / k, p.box[1] + (y - y0) / k], score = Math.hypot(x - home[0], y - home[1]);
        if ((!best || score < best.score) && inFloor(p.outline, ...q) && free(b) && clear(b)) best = { b, fs, score };
      }
      if (best) break;
    }
    if (best) { put([p.code], best.b, best.fs, true, true); continue; }
    // No room inside: beside it, tied to it by a line.
    const fs = 11 * u, w = textWidth(p.code, fs, true) + 2 * u, h = fs * 1.1, spot = around(home, w, h, 5 * k, (b) => free(b) && clear(b));
    if (!spot) { unplaced.push(p.code); continue; }
    const { c } = s; c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.moveTo((spot[0] + spot[2]) / 2, (spot[1] + spot[3]) / 2); c.lineTo(...home); c.strokeStyle = v.col.floor; c.lineWidth = 3 * u; c.stroke(); c.strokeStyle = v.col.ink; c.lineWidth = u; c.stroke();
    put([p.code], spot, fs, true, onFloor(spot));
  }
  return unplaced;
  function onFloor(b: Box) { return inFloor(floorOf(map.items), ...back((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)); }
  function back(x: number, y: number): Pt { const o = at([0, 0]); return [(x - o[0]) / k, (y - o[1]) / k]; }
  /** The nearest free box to a point, looking further and further out. */
  function around([x, y]: Pt, w: number, h: number, most: number, ok: (b: Box) => boolean): Box | null {
    for (let r = 0; r <= most; r += 3 * u) for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, cx = x + Math.cos(a) * (r + w / 2), cy = y + Math.sin(a) * (r + h / 2), b: Box = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]; if (ok(b)) return b; }
    return null;
  }
}
