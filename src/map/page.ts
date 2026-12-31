// A map as a page of a book: fitted to a box, each place marked with its code, with its scale, its compass and a key to its marks.
import { boxOf, doorSeg, floorOf, inFloor, inRing, itemBox, ringSegs, withinRing, type Box, type Seg } from '../lib/geo';
import type { GameMap, Item, Pt } from '../lib/model';
import { BUILDINGS, groundLabel, LOOKS, MARKS, PAVINGS, RAMPARTS, TERRAIN, type MapColours } from './catalog';
import { across, edged, groundAt } from './country';
import { drawGlyphs } from './glyphs';
import { coloursOf, door, ground, lines, mark, those, trace, unfound, writing } from './paint';
import type { Place } from './read';
import { regionsOf } from './survey';
import { SvgSurface, textWidth } from './surface';
import { colourOf, coverOf, town } from './town';

export interface PageAsk {
  /** The room there is, and what it is measured in. */
  fit: { w: number; h: number; unit: 'px' | 'mm' };
  /** Only these places; of open country, only these regions, each with what stands in it. */
  part?: string[];
  /** Of open country: the regions alone, the dungeons marked in them, and the ways into what lies under them unmarked. */
  regions?: boolean;
  /** Of open country: squares this wide, in the map's unit, in place of its own. */
  square?: number;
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
/** Whether a code is a region's own and no place's in one: a dungeon marked on the country round it. */
const whole = (code: string) => !code.includes('.');
const meets = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

export function page(map: GameMap, places: Place[], ask: PageAsk): { svg: string; unplaced: string[] } {
  const font = ask.font ?? FONT, px = ask.fit.unit === 'mm' ? 96 / 25.4 : 1, W = ask.fit.w * px, H = ask.fit.h * px, u = ask.fit.unit === 'mm' ? .82 : 1;
  const col = coloursOf(map, LOOKS[0]!.map), land = map.land, country = land ? regionsOf(map) : [], chosen = land && ask.part ? country.filter((r) => ask.part!.includes(r.code)) : [];
  const stands = (i: Item) => i.t !== 'symbol' || !i.of || whole(i.of) || (ask.regions ? !!i.to && !map.items.some((q) => q.t === 'key' && q.n === i.to) : !chosen.length || chosen.some((r) => inRing(r.pts, i.x, i.y))), items = map.items.filter((i) => !(ask.players && i.t === 'symbol' && unfound(i)) && (!land || stands(i))), shown = ask.part ? places.filter((p) => ask.part!.includes(p.code)) : places;
  const all = land && !ask.part ? [[0, 0, ...land.size] as Box] : ask.part ? shown.map((p) => p.box) : items.filter((i) => !(i.t === 'shape' && i.cut) && i.t !== 'key').map(itemBox);
  if (!all.length) throw new Error(ask.part ? `This map holds no ${ask.part.join(', ')}.` : 'This map holds nothing to draw.');
  const tight = boxOf(all.flatMap((b): Pt[] => [[b[0], b[1]], [b[2], b[3]]])), long = Math.max(tight[2] - tight[0], tight[3] - tight[1]);
  // places asked for in open country are shown with the country round them, so a road's never makes a ribbon
  const [bx0, by0, bx1, by1] = land && ask.part && !chosen.length ? [0, 1, 2, 3].map((i) => tight[i]! + (i < 2 ? -1 : 1) * Math.max(long * .1, (long * .6 - (tight[i % 2 + 2]! - tight[i % 2]!)) / 2)) as Box : tight, box: Box = land ? [Math.max(0, Math.floor(bx0 - .5)), Math.max(0, Math.floor(by0 - .5)), Math.min(land.size[0], Math.ceil(bx1 + .5)), Math.min(land.size[1], Math.ceil(by1 + .5))] : [bx0 - MARGIN, by0 - MARGIN, bx1 + MARGIN, by1 + MARGIN], square = (ask.square ?? map.scale.per) / map.scale.per, bw = box[2] - box[0], bh = box[3] - box[1];

  // ---- the key and the scale stand beside the map or under it, whichever leaves the map larger ----
  const entries = keyOf(items, col, !!ask.players), row = 21 * u, small = 12 * u, colW = 40 * u + Math.max(60 * u, ...entries.map((e) => textWidth(e.name, small)));
  const side = (cols: number) => { const rows = Math.ceil(entries.length / cols); return { w: Math.max(140 * u, cols * colW + 10 * u), h: rows ? rows * row + 12 * u : 0, rows }; };
  const right = side(1), rightK = Math.min((W - right.w - 10 * u) / bw, H / bh), across = Math.max(1, Math.floor((W - 140 * u) / colW)), under = side(across), underH = Math.max(46 * u, under.h) + 8 * u, underK = Math.min(W / bw, (H - underH) / bh);
  const beside = rightK >= underK && right.h + 56 * u <= H, k = Math.min((land ? 240 : 64) * u, Math.max(.5, beside ? rightK : underK)), mw = bw * k, mh = bh * k;
  const pageW = beside ? mw + 10 * u + right.w : Math.max(mw, 140 * u + under.w), pageH = beside ? Math.max(mh, right.h + 56 * u) : mh + underH;

  const s = new SvgSurface(), { c } = s, world = () => c.setTransform(k, 0, 0, k, -box[0] * k, -box[1] * k), flat = () => c.setTransform(1, 0, 0, 1, 0, 0);
  c.save(); c.beginPath(); c.rect(0, 0, mw, mh); c.clip(); world();
  if (ask.seen) { c.beginPath(); for (const q of ask.seen) { const [x, y] = q.split(',').map(Number) as [number, number]; c.rect(x, y, 1, 1); } c.clip(); }
  ground(s, { ...map, items }, col, { box, k: land ? k : Math.max(k, 10), grid: true, square, players: ask.players, font });
  if (chosen.length) { c.beginPath(); c.rect(box[0], box[1], bw, bh); for (const r of chosen) trace(c, r.pts, true); c.fillStyle = '#ffffff'; c.globalAlpha = .38; c.fill('evenodd'); c.globalAlpha = 1; }
  if (!land) writing(c, items, col.ink, col.floor, font); flat(); c.restore();
  c.strokeStyle = col.ink; c.lineWidth = u; c.strokeRect(.5 * u, .5 * u, mw - u, mh - u);

  if (ask.rulers) for (const [a, b, across] of [[box[0], box[2], true], [box[1], box[3], false]] as const) for (let v = Math.ceil(a / 2) * 2; v < b; v += 2) words(String(v), across ? (v - a) * k : 9 * u, across ? 8 * u : (v - a) * k, 9 * u, true);

  const unplaced = (land?.town ? signs : land ? names : ask.players ? () => [] : labels)(s, land ? { ...map, items } : map, shown, { k, u, font, col, at: ([x, y]) => [(x - box[0]) * k, (y - box[1]) * k], w: mw, h: mh, players: ask.players, chosen: chosen.map((r) => r.code) });
  const x = beside ? mw + 10 * u : 0, y = beside ? 0 : mh + 8 * u;
  scaleBar(x + .5 * u, y + .5 * u, beside ? right.w - u : 132 * u);
  if (entries.length) key(beside ? x + .5 * u : 140 * u, beside ? 56 * u : y + .5 * u, beside ? right : under, beside ? 1 : across);
  const size = (v: number): string => `${Math.round((v / px) * 100) / 100}${ask.fit.unit === 'mm' ? 'mm' : ''}`;
  return { svg: s.svg(pageW, pageH, [size(pageW), size(pageH)]), unplaced };

  function frame(fx: number, fy: number, w: number, h: number) { c.beginPath(); c.roundRect(fx, fy, w, h, 4 * u); c.fillStyle = '#ffffff'; c.fill(); c.strokeStyle = col.ink; c.lineWidth = u; c.stroke(); }
  function words(t: string, tx: number, ty: number, fs: number, mid = false) { c.font = `${fs}px ${font}`; c.textAlign = mid ? 'center' : 'left'; c.textBaseline = 'middle'; c.fillStyle = col.ink; c.fillText(t, tx, ty); }
  function scaleBar(fx: number, fy: number, w: number) {
    frame(fx, fy, w, 45 * u);
    const room = w - 52 * u, n = [40, 30, 20, 10, 8, 6, 5, 4, 3, 2, 1, .5, .2, .1].find((v) => v * square * k <= room) ?? .1, long = Math.min(room, n * square * k), bar = fx + 10 * u, top = fy + 18 * u, parts = n > 1 ? 2 : 1, measure = (v: number) => `${Math.round(v * 100) / 100} ${v === 1 ? map.scale.unit.replace(/s$/, '') : map.scale.unit}`;
    for (let i = 0; i < parts; i++) { c.beginPath(); c.rect(bar + (long / parts) * i, top, long / parts, 4.5 * u); c.fillStyle = i ? '#ffffff' : col.ink; c.fill(); c.strokeStyle = col.ink; c.lineWidth = .8 * u; c.stroke(); }
    words('0', bar, top - 7 * u, 10.5 * u, true); words(measure(n * square * map.scale.per), bar + long, top - 7 * u, 10.5 * u, true); words(`1 ${col.hexes && land && !land.town ? `hex is ${measure(map.scale.per)}` : `square is ${measure(square * map.scale.per)}`}`, bar - 2 * u, top + 16 * u, 10 * u);
    const nx = fx + w - 13 * u; c.beginPath(); c.moveTo(nx, fy + 6 * u); c.lineTo(nx + 5 * u, fy + 21 * u); c.lineTo(nx, fy + 17.5 * u); c.lineTo(nx - 5 * u, fy + 21 * u); c.closePath(); c.fillStyle = col.ink; c.fill(); words('N', nx, fy + 29 * u, 10.5 * u, true);
  }
  function key(fx: number, fy: number, b: { h: number; w: number; rows: number }, cols: number) {
    frame(fx, fy, beside ? b.w - u : Math.min(cols, Math.ceil(entries.length / b.rows)) * colW + 8 * u, b.h);
    entries.forEach((e, i) => { const ex = fx + 8 * u + Math.floor(i / b.rows) * colW, ey = fy + 6 * u + (i % b.rows) * row + row / 2; c.save(); c.translate(ex + 9 * u, ey); e.draw(s, 17 * u); c.restore(); words(e.name, ex + 25 * u, ey, small); });
  }
  function keyOf(list: Item[], colours: MapColours, players: boolean) {
    const out: { name: string; draw: (s: SvgSurface, size: number) => void }[] = [], once = (l: string[]) => [...new Set(l)];
    if (land?.town) {
      const laid = those(list, 'ground'), here = ([x, y]: Pt) => x > box[0] && x < box[2] && y > box[1] && y < box[3], kinds = new Set<string>(), by = Math.max(bw, bh) / 60, chip = (size: number, q: SvgSurface) => { q.c.beginPath(); q.c.rect(-size / 2, -size * .36, size, size * .72); }, sample = (what: Item[], base: string, at: Pt, wide: number) => (q: SvgSurface, size: number) => { q.c.save(); chip(size, q); q.c.clip(); q.c.scale(size / wide, size / wide); q.c.translate(-at[0], -at[1]); town(q, { ...map, items: what, land: { base, size: [at[0] * 2, at[1] * 2], town: true } }, { box: [0, 0, at[0] * 2, at[1] * 2], k: 24, players }); q.c.restore(); chip(size, q); q.c.strokeStyle = colours.ink; q.c.lineWidth = size * .05; q.c.stroke(); };
      const floor = land.base === 'solid' ? 'cavern' : land.base, houses = those(list, 'house').filter((h) => h.pts.some(here) && !(players && h.kind === 'cellar'));
      for (const [id, b] of BUILDINGS) if (houses.some((h) => h.kind === id)) out.push({ name: b.label, draw: sample([{ id: '', t: 'house', kind: id, pts: [[.6, .9], [3.4, .9], [3.4, 2.7], [.6, 2.7]] }], floor, [2, 1.8], 4) });
      for (const [id, w] of RAMPARTS) if (those(list, 'wall').some((x) => (x.kind ?? 'stone') === id && x.pts.some(here))) out.push({ name: w.label, draw: sample([{ id: '', t: 'wall', kind: id, pts: [[-1, 1.8], [6, 1.8]] }], floor, [2, 1.8], 3.4) });
      for (const [id, v] of PAVINGS) if (those(list, 'road').some((x) => (x.kind ?? 'earth') === id && x.pts.some(here))) out.push({ name: v.label, draw: sample([{ id: '', t: 'road', kind: id, w: id === 'track' ? .7 : 1.4, pts: [[-1, 1.8], [6, 1.8]] }], floor, [2, 1.8], 3.4) });
      for (let x = box[0] + by / 2; x < box[2]; x += by) for (let y = box[1] + by / 2; y < box[3]; y += by) kinds.add(groundAt(map, x, y, laid));
      for (const id of kinds) out.push({ name: groundLabel(id), draw: coverOf(id) === 'tree' ? sample([{ id: '', t: 'ground', kind: id, pts: [[0, 0], [8, 0], [8, 8], [0, 8]] }], id, [3, 3], 4) : (q, size) => sample([], id, [3, 3], 3)(q, size) });
      if (those(list, 'river').some((l) => l.pts.some(here))) out.push({ name: 'Stream', draw: (q, size) => { chip(size, q); q.c.fillStyle = colourOf('water'); q.c.fill(); } });
      const level = those(list, 'contour'), step = level.reduce((n, l) => Math.min(n, Math.abs(l.high)), Infinity); if (level.length) out.push({ name: `Every ${step} feet up`, draw: (q, size) => { q.c.strokeStyle = '#5a3a18'; q.c.lineWidth = size * .05; for (const r of [.44, .24]) { q.c.beginPath(); q.c.arc(0, 0, size * r, 0, 7); q.c.stroke(); } } });
      for (const kind of once(those(list, 'symbol').filter((i) => here([i.x, i.y])).map((i) => i.kind))) if (kind !== 'way-out') out.push({ name: MARKS.get(kind)?.label ?? kind, draw: (q, size) => mark(q, kind, size, '#1d1712', '#ffffff') });
      return out;
    }
    if (land) {
      const laid = those(list, 'ground'), kinds = new Set<string>(), by = Math.max(bw, bh) / 90, here = (l: { pts: Pt[] }) => l.pts.some(([x, y]) => x > box[0] && x < box[2] && y > box[1] && y < box[3]), stroke = (q: SvgSurface, size: number, i: Item) => { q.c.save(); q.c.beginPath(); q.c.rect(-size / 2, -size * .36, size, size * .72); q.c.clip(); q.c.scale(size, size); lines(q.c, [i], 1.2); q.c.restore(); };
      for (let x = box[0] + by / 2; x < box[2]; x += by) for (let y = box[1] + by / 2; y < box[3]; y += by) kinds.add(groundAt(map, x, y, laid));
      for (const [id, t] of TERRAIN) if (kinds.has(id)) out.push({ name: t.label, draw: (q, size) => { q.c.beginPath(); q.c.rect(-size / 2, -size * .36, size, size * .72); q.c.fillStyle = t.color; q.c.fill(); drawGlyphs(q.c, t.glyphs.slice(0, 1), size * .3, t.ink); q.c.strokeStyle = colours.ink; q.c.lineWidth = size * .05; q.c.stroke(); } });
      const level = those(list, 'contour').filter(here), step = those(list, 'contour').reduce((n, l) => Math.min(n, Math.abs(l.high)), Infinity);
      if (level.length) out.push({ name: `Every ${step} feet up`, draw: (q, size) => { q.c.strokeStyle = '#5a3a18'; q.c.lineWidth = size * .05; for (const r of [.44, .24]) { q.c.beginPath(); q.c.arc(0, 0, size * r, 0, 7); q.c.stroke(); } } });
      for (const [t, name] of [['river', 'River'], ['road', 'Road or trail']] as const) if (those(list, t).some(here)) out.push({ name, draw: (q, size) => stroke(q, size, { id: '', t, pts: [[-.5, .1], [-.2, -.1], [.2, .1], [.5, -.1]] }) });
      if (edged(list).some(here)) out.push({ name: 'Edge of a region', draw: (q, size) => { q.c.beginPath(); q.c.moveTo(-size / 2, 0); q.c.lineTo(size / 2, 0); q.c.strokeStyle = '#2a2018'; q.c.lineWidth = size * .1; q.c.setLineDash([size * .3, size * .18]); q.c.stroke(); q.c.setLineDash([]); } });
      const seen = those(list, 'symbol').filter((i) => i.x > box[0] && i.x < box[2] && i.y > box[1] && i.y < box[3]); for (const kind of once(seen.map((i) => i.kind))) out.push({ name: MARKS.get(kind)?.label ?? kind, draw: (q, size) => mark(q, kind, size, '#1d1712', '#ffffff') });
      return out;
    }
    for (const kind of once(those(list, 'symbol').map((i) => i.kind))) if (kind !== 'way-out') out.push({ name: MARKS.get(kind)?.label ?? kind, draw: (q, size) => mark(q, kind, size, colours.ink, colours.floor) });
    for (const kind of once(those(list, 'door').map((i) => i.kind))) if (KEYED[kind] && !(players && kind === 'secret')) out.push({ name: KEYED[kind]!, draw: (q, size) => { q.c.scale(size, size); q.c.strokeStyle = colours.wall; q.c.lineWidth = .12; q.c.beginPath(); q.c.moveTo(-.75, 0); q.c.lineTo(.75, 0); q.c.stroke(); door(q.c, { kind, w: .8, a: 0 }, colours.wall, colours.floor, 1, font); } });
    for (const [kind, name] of [['water', 'Water'], ['sky', 'Open to the sky'], ['gap', 'Gap in the floor']] as const) if (those(list, 'area').some((i) => i.kind === kind)) out.push({ name, draw: (q, size) => { q.c.beginPath(); q.c.rect(-size / 2, -size * .36, size, size * .72); q.c.fillStyle = kind === 'gap' ? colours.ink : colours[kind]!; q.c.fill(); q.c.strokeStyle = colours.ink; q.c.lineWidth = size * .05; q.c.stroke(); } });
    return out;
  }
}

// ---- words on the map ----
interface Sheet { k: number; u: number; font: string; col: MapColours; at: (p: Pt) => Pt; w: number; h: number; players?: boolean; chosen: string[] }
const cuts = ([x0, y0, x1, y1]: Seg, b: Box) => { let lo = 0, hi = 1; for (const [p, q] of [[x0 - x1, x0 - b[0]], [x1 - x0, b[2] - x0], [y0 - y1, y0 - b[1]], [y1 - y0, b[3] - y0]] as const) { if (Math.abs(p) < 1e-9) { if (q < 0) return false; } else if (p < 0) lo = Math.max(lo, q / p); else hi = Math.min(hi, q / p); } return lo < hi; };
/** Writes each place's code and each note, clear of walls, doors, marks and each other. Hands back what found no room. */
function labels(s: SvgSurface, map: GameMap, places: Place[], v: Sheet, stood: Box[] = []): string[] {
  const { u, k, at } = v, taken: Box[] = [], unplaced: string[] = [], on = (b: Box): Box => [...at([b[0], b[1]]), ...at([b[2], b[3]])] as Box, grow = (b: Box, m: number): Box => [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
  const houses = those(map.items, 'house'), walls = [...floorOf(map.items).flatMap((r) => ringSegs(r)), ...houses.flatMap((h) => ringSegs(h.pts)), ...those(map.items, 'area').filter((a) => a.kind === 'gap').flatMap((a) => ringSegs(a.pts)), ...those(map.items, 'wall').flatMap((w) => ringSegs(w.pts, false))].map(([a, b, c, d]): Seg => [...at([a, b]), ...at([c, d])] as Seg), thick = .09 * (v.col.thick ?? 1) * k + 1;
  for (const i of those(map.items, 'symbol')) taken.push(on(grow(itemBox(i), i.kind === 'way-out' ? -.12 : -.06)));
  for (const d of those(map.items, 'door')) { const g = doorSeg(d); taken.push(on(grow([Math.min(g[0], g[2]), Math.min(g[1], g[3]), Math.max(g[0], g[2]), Math.max(g[1], g[3])], .14))); }
  const free = (b: Box) => b[0] > 2 && b[1] > 2 && b[2] < v.w - 2 && b[3] < v.h - 2 && !taken.some((t) => meets(t, b)), clear = (b: Box) => { const g = grow(b, thick); return !walls.some((w) => cuts(w, g)); };
  const put = (lines: string[], b: Box, fs: number, bold: boolean, inside: boolean) => {
    const { c } = s, halo = inside ? v.col.floor : v.col.hatch ? v.col.paper : v.col.floor; c.setTransform(1, 0, 0, 1, 0, 0); c.font = bold ? `700 ${fs}px ${v.font}` : `italic 500 ${fs}px ${v.font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    // Over hatching, words need plain paper behind them.
    if (!inside && v.col.hatch) { c.beginPath(); c.roundRect(b[0] - u, b[1] - u, b[2] - b[0] + 2 * u, b[3] - b[1] + 2 * u, 2 * u); c.fillStyle = halo; c.fill(); }
    lines.forEach((t, i) => { const x = (b[0] + b[2]) / 2, y = b[1] + fs * (.58 + i * 1.08); c.strokeStyle = halo; c.lineWidth = fs * .3; c.strokeText(t, x, y); c.fillStyle = v.col.ink; c.fillText(t, x, y); });
    taken.push(b); stood.push(b);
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
  // The smallest places choose first, and those under the ground last.
  const low = new Set(places.filter((p) => { const own = those(map.items, 'house').filter((h) => h.of === p.code); return own.length && own.every((h) => h.kind === 'cellar'); }));
  for (const p of [...places].sort((a, b) => +low.has(a) - +low.has(b) || (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]))) {
    const home = at(p.at); let best = null as { b: Box; fs: number; score: number } | null;
    for (const fs of [13 * u, 11 * u, 9.5 * u]) {
      const w = textWidth(p.code, fs, true) + 2 * u, h = fs * 1.1, step = Math.max(3 * u, k / 5), [x0, y0] = at([p.box[0], p.box[1]]), [x1, y1] = at([p.box[2], p.box[3]]);
      for (let x = x0 + w / 2; x <= x1 - w / 2 + .1; x += step) for (let y = y0 + h / 2; y <= y1 - h / 2 + .1; y += step) {
        const b: Box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2], q: Pt = [p.box[0] + (x - x0) / k, p.box[1] + (y - y0) / k], score = Math.hypot(x - home[0], y - home[1]);
        if ((!best || score < best.score) && inFloor(p.outline, ...q) && !houses.some((h) => h.of !== p.code && inRing(h.pts, ...q)) && free(b) && clear(b)) best = { b, fs, score };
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

/** Marks a town: its codes on their roofs, and each street's name along it. */
function signs(s: SvgSurface, map: GameMap, places: Place[], v: Sheet): string[] {
  const { u, k, at } = v, { c } = s, stood: Box[] = [], unplaced = v.players ? [] : labels(s, map, places, { ...v, col: { ...v.col, hatch: '', floor: '#ffffff', ink: '#1d1712' } }, stood), fs = Math.min(11.5 * u, Math.max(8.5 * u, k)), done = new Set<string>();
  const codes = [...places.map((p) => at(p.at)), ...stood.map((b): Pt => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2])];
  for (const r of those(map.items, 'road')) {
    if (!r.name || done.has(r.name)) continue; const w = textWidth(r.name, fs) + 6 * u, line = r.pts.map(at), lens = line.slice(1).map((q, i) => Math.hypot(q[0] - line[i]![0], q[1] - line[i]![1])), all = lens.reduce((a, b) => a + b, 0); if (all < w) continue;
    const point = (d: number): Pt => { let i = 0; while (i < lens.length - 1 && d > lens[i]!) d -= lens[i++]!; const f = Math.min(1, d / (lens[i]! || 1)), [a, b] = [line[i]!, line[i + 1]!]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
    // The straightest stretch, away from any place and from where its code was put.
    let best = null as { m: Pt; a: number; score: number } | null; for (let d = w / 2; d <= all - w / 2 + .1; d += 6 * u) { const [p, q, m] = [point(d - w / 2), point(d + w / 2), point(d)], bend = Math.hypot((p[0] + q[0]) / 2 - m[0], (p[1] + q[1]) / 2 - m[1]), close = codes.filter((x) => Math.hypot(x[0] - m[0], x[1] - m[1]) < w / 2 + 6 * u).length, score = bend + close * 14 + Math.abs(d - all / 2) * .02; if (m[0] < w / 2 || m[0] > v.w - w / 2 || m[1] < 8 * u || m[1] > v.h - 8 * u) continue; if (!best || score < best.score) best = { m, a: Math.atan2(q[1] - p[1], q[0] - p[0]), score }; }
    if (!best) continue; done.add(r.name); let a = best.a; if (Math.cos(a) < -.01) a += Math.PI;
    c.setTransform(1, 0, 0, 1, 0, 0); c.save(); c.translate(...best.m); c.rotate(a); c.font = `italic 500 ${fs}px ${v.font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.strokeStyle = '#fffaf0d0'; c.lineWidth = fs * .3; c.strokeText(r.name, 0, 0); c.fillStyle = '#4a3a22'; c.fillText(r.name, 0, 0); c.restore();
  }
  for (const t of those(map.items, 'text')) { const [x, y] = at([t.x, t.y]); c.font = `italic 500 ${11 * u}px ${v.font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.strokeStyle = '#ffffffd9'; c.lineWidth = 3.3 * u; c.strokeText(t.text, x, y); c.fillStyle = '#2b3c44'; c.fillText(t.text, x, y); }
  return unplaced;
}
/** Names open country: each region across its own ground, each place's code by its mark, and waters and hills in italics. */
function names(s: SvgSurface, map: GameMap, _: Place[], v: Sheet): string[] {
  const { u, k, at } = v, { c } = s, taken: Box[] = [], unplaced: string[] = [], regions = regionsOf(map), home = new Set(regions.map((r) => r.code)), called = new Map(those(map.items, 'key').map((n) => [n.n, `${n.n} ${n.name}`.trim()])), marks = those(map.items, 'symbol');
  const sites = marks.filter((i) => !v.players && (i.of || i.to) && (!v.chosen.length || regions.some((q) => v.chosen.includes(q.code) && inRing(q.pts, i.x, i.y)))).map((i) => ({ x: i.x, y: i.y, r: (across(i, k) * k) / 2, say: [i.of && !home.has(i.of) && (whole(i.of) ? called.get(i.of) ?? i.of : i.of), i.to && `to ${i.to}`].filter(Boolean).join(' ') }));
  // A town inside a region is named by its mark, as a place is.
  const towns = regions.filter((r) => regions.some((q) => q !== r && withinRing(r.pts, q.pts)));
  for (const r of towns) if (!v.chosen.length || regions.some((q) => q !== r && v.chosen.includes(q.code) && withinRing(r.pts, q.pts))) { const i = marks.find((m) => !m.of && inRing(r.pts, m.x, m.y)); sites.push({ x: i?.x ?? r.key.x, y: i?.y ?? r.key.y, r: i ? (across(i, k) * k) / 2 : 0, say: v.players ? r.key.name : called.get(r.code)! }); }
  const free = (b: Box) => b[0] > 2 && b[1] > 2 && b[2] < v.w - 2 && b[3] < v.h - 2 && !taken.some((t) => meets(t, b));
  const put = (words: string[], b: Box, sizes: number[], how: string, ink: string) => { c.setTransform(1, 0, 0, 1, 0, 0); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; let y = b[1]; words.forEach((t, i) => { const fs = sizes[i]!; c.font = `${how} ${fs}px ${v.font}`; y += fs * .56; c.strokeStyle = '#ffffffd9'; c.lineWidth = fs * .28; c.strokeText(t, (b[0] + b[2]) / 2, y); c.fillStyle = ink; c.fillText(t, (b[0] + b[2]) / 2, y); y += fs * .52; }); taken.push(b); };
  for (const i of those(map.items, 'symbol')) { const [x, y] = at([i.x, i.y]), r = (across(i, k) * k) / 2 - u; taken.push([x - r, y - r, x + r, y + r]); }
  // Codes come first, close to their marks.
  for (const i of [...sites].sort((a, b) => a.y - b.y)) {
    const [x, y] = at([i.x, i.y]); if (x < 0 || y < 0 || x > v.w || y > v.h) continue;
    const { say, r } = i; let done = !say;
    for (const fs of [12.5 * u, 11 * u, 9.5 * u]) for (let out = r + u; !done && out < r + 34 * u; out += 4 * u) for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [0, 1], [.8, -.8], [.8, .8], [-.8, -.8], [-.8, .8]] as const) { const w = textWidth(say, fs, true) + 2 * u, h = fs * 1.1, cx = x + dx * (out + w / 2), cy = y + dy * (out + h / 2), b: Box = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]; if (!free(b)) continue; put([say], b, [fs], '700', '#1d1712'); done = true; break; }
    if (!done) unplaced.push(say);
  }
  for (const r of regions) {
    if (towns.includes(r) || (v.chosen.length && !v.chosen.includes(r.code))) continue;
    const mid: Pt = [r.key.x, r.key.y], full = r.key.name, half = full.lastIndexOf(' ', Math.ceil(full.length / 2) + 2), forms = [[full], ...(half > 0 ? [[full.slice(0, half), full.slice(half + 1)]] : [])]; let best = null as { b: Box; score: number; words: string[]; sizes: number[] } | null;
    for (const fs of v.chosen.length ? [] : [15 * u, 13 * u, 11 * u, 9.5 * u]) {
      const box = boxOf(r.pts);
      for (const f of forms) {
        const words = v.players ? f : [r.code, ...f], sizes = words.map((_, i) => (i || v.players ? fs : fs * 1.5)), w = Math.max(...words.map((t, i) => textWidth(t, sizes[i]!, true))) + 4 * u, h = sizes.reduce((n, x) => n + x * 1.08, 2 * u);
        for (let x = box[0]; x < box[2]; x += .25) for (let y = box[1]; y < box[3]; y += .25) { const [px, py] = at([x, y]), b: Box = [px - w / 2, py - h / 2, px + w / 2, py + h / 2]; if (!free(b)) continue; const spill = [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]], [b[0], py], [b[2], py]].filter(([qx, qy]) => { const o = at([0, 0]); return !inRing(r.pts, (qx! - o[0]) / k, (qy! - o[1]) / k); }).length, score = spill * 3 + Math.hypot(x - mid[0], y - mid[1]) + (f.length - 1) * .2; if (!best || score < best.score) best = { b, score, words, sizes }; }
      }
      if (best && best.score < 5) break;
    }
    if (best) put(best.words, best.b, best.sizes, '700', '#2a1a0c'); else if (!v.chosen.length) unplaced.push(`${r.code} ${full}`);
  }
  // Waters and hills last: they are named where there is room.
  for (const [text, spots, ink] of [...[...new Set(those(map.items, 'river').map((l) => l.name).filter(Boolean) as string[])].map((n) => [n, those(map.items, 'river').filter((l) => l.name === n).flatMap((l) => l.pts), '#1d4a68'] as const), ...those(map.items, 'text').map((t) => [t.text, [[t.x, t.y] as Pt], '#3a2a1a'] as const)]) {
    const here = spots.map((p) => at(p)).filter(([x, y]) => x > 0 && y > 0 && x < v.w && y < v.h), fs = (v.chosen.length ? 11.5 : 9.5) * u, w = textWidth(text, fs) + 2 * u, h = fs * 1.1; if (!here.length) continue;
    const order = here.map((p, i) => ({ p, i })).sort((a, b) => Math.abs(a.i - here.length / 2) - Math.abs(b.i - here.length / 2)); let done = false;
    for (let out = 0; !done && out < 40 * u; out += 6 * u) for (const { p: [x, y] } of order) { const all = ([[1, 0], [-1, 0], [0, -1], [0, 1]] as const).map(([dx, dy]): Box => [x + dx * (w / 2 + out) - w / 2, y + dy * (h / 2 + out) - h / 2, x + dx * (w / 2 + out) + w / 2, y + dy * (h / 2 + out) + h / 2]), b = all.find(free); if (b) { put([text], b, [fs], 'italic 500', ink); done = true; break; } }
  }
  return unplaced;
}
