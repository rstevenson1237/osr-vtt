// Reads what is drawn on a map out of a file. Nothing in a file is trusted: each thing is rebuilt from the parts it should have.
import { BUILDINGS, DOORS, doorKind, isGround, PAVINGS, RAMPARTS } from './catalog';
import { band, roughen } from '../lib/geo';
import type { GameMap, Item, Pt, Scale } from '../lib/model';

export const num = (v: unknown, or = 0, lo = -1e5, hi = 1e5) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
export const str = (v: unknown, or = '', most = 20_000) => (typeof v === 'string' ? v.slice(0, most) : typeof v === 'number' ? String(v) : or);
export const list = (v: unknown, most = 20_000): any[] => (Array.isArray(v) ? v.slice(0, most).filter((x) => x && typeof x === 'object') : []);
export const colour = (v: unknown, or: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : or);
export const points = (v: unknown): Pt[] => (Array.isArray(v) ? v.slice(0, 50_000).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p): Pt => [num(p[0]), num(p[1])]) : []);
export const scale = (v: any, or: Scale): Scale => ({ per: num(v?.per, or.per, 0.01), unit: str(v?.unit, or.unit, 30) });

export function item(i: any, id: string): Item | null {
  const made = plain(i, id);
  if (made && i.of) made.of = str(i.of, '', 40);
  if (made && i.over) made.over = true;
  if ((made?.t === 'key' || made?.t === 'door' || made?.t === 'symbol') && typeof i.hid === 'boolean') made.hid = i.hid;
  return made;
}
function plain(i: any, id: string): Item | null {
  const pts = points(i.pts), x = num(i.x), y = num(i.y);
  switch (i.t) {
    case 'shape': {
      // A passage is its middle line and its width; its floor follows from them where a file leaves it out.
      if (pts.length < 3 && i.form === 'corridor' && points(i.line).length > 1) { const w = num(i.w, 1, 0.1, 50), floor = band(points(i.line), w, !!i.rough); return plain({ ...i, pts: i.rough ? roughen(floor) : floor }, id); }
      if (pts.length < 3) return null;
      const form = ['rect', 'round', 'poly', 'cave', 'corridor'].includes(i.form) ? i.form : 'poly', line = points(i.line), more = { ...(i.cut ? { cut: true } : {}), ...(i.turn ? { turn: num(i.turn) } : {}) };
      if (form !== 'corridor' || line.length < 2) return { id, t: 'shape', form: form === 'corridor' ? 'poly' : form, pts, ...more };
      return { id, t: 'shape', form, pts, line, w: num(i.w, 1, 0.1, 50), ...(i.rough ? { rough: true } : {}), ...more };
    }
    case 'area': return pts.length > 2 && ['water', 'sky', 'gap', 'deck'].includes(i.kind) ? { id, t: 'area', kind: i.kind, pts } : null;
    case 'pen': return pts.length > 1 ? { id, t: 'pen', pts } : null;
    case 'wall': return pts.length > 1 ? { id, t: 'wall', pts, ...(RAMPARTS.has(i.kind) ? { kind: i.kind } : {}), ...(i.name ? { name: str(i.name, '', 200) } : {}) } : null;
    case 'house': return pts.length > 2 ? { id, t: 'house', kind: BUILDINGS.has(i.kind) ? i.kind : 'home', pts, ...(i.name ? { name: str(i.name, '', 200) } : {}), ...(points(i.doors).length ? { doors: points(i.doors) } : {}) } : null;
    case 'road': case 'river': return pts.length > 1 ? { id, t: i.t, pts, ...(i.name ? { name: str(i.name, '', 200) } : {}), ...(i.w ? { w: num(i.w, 1, 0.1, 20) } : {}), ...(PAVINGS.has(i.kind) ? { kind: i.kind } : {}) } : null;
    case 'ground': return pts.length > 2 && isGround(i.kind) ? { id, t: 'ground', kind: i.kind, pts, ...(i.name ? { name: str(i.name, '', 200) } : {}) } : null;
    case 'contour': return pts.length > 2 ? { id, t: 'contour', high: num(i.high), ...(i.down ? { down: true } : {}), pts } : null;
    case 'border': return pts.length > 2 ? { id, t: 'border', pts } : null;
    case 'door': return { id, t: 'door', x, y, a: num(i.a), kind: DOORS.some((d) => d.id === i.kind) ? i.kind : doorKind('').id, w: num(i.w, 1, 0.1, 50), ...(typeof i.open === 'boolean' ? { open: i.open } : {}) };
    case 'symbol': return { id, t: 'symbol', kind: str(i.kind, 'trap', 60), x, y, a: num(i.a), s: num(i.s, 1, 0.1, 50), ...(i.to ? { to: str(i.to, '', 60) } : {}) };
    case 'text': return { id, t: 'text', x, y, text: str(i.text, '', 500), size: num(i.size, 0.6, 0.1, 20) };
    case 'key': return { id, t: 'key', n: str(i.n, '?', 12), name: str(i.name, '', 200), note: str(i.note), x, y, ...(i.high ? { high: num(i.high, 10, 1) } : {}), ...(i.link ? { link: str(i.link, '', 60) } : {}), ...(list(i.who).length ? { who: list(i.who, 20).map((w) => ({ name: str(w.name, '', 200), count: /^\d{1,3}(-\d{1,3})?$/.test(str(w.count)) ? str(w.count) : '1' })) } : {}) };
    default: return null;
  }
}

/** What a map says of itself beside its name, its scale and what is drawn on it. */
export function manner(m: any): Pick<GameMap, 'look' | 'around' | 'at' | 'land'> {
  const look: Record<string, unknown> = {}, l = m.look && typeof m.look === 'object' ? m.look : {}, at = Array.isArray(m.at) && m.at.length === 3 && m.at.every(Number.isFinite) ? m.at.map((v: number) => num(v, 0, -1e9, 1e9)) : null;
  for (const k of ['paper', 'rock', 'floor', 'wall', 'grid', 'ink', 'water', 'sky', 'deck', 'hatch']) if (colour(l[k], '') || (k === 'hatch' && l[k] === '')) look[k] = l[k];
  for (const k of ['full', 'fine', 'squares', 'hexes']) if (typeof l[k] === 'boolean') look[k] = l[k];
  if (l.thick) look.thick = num(l.thick, 1, 0.2, 5);
  return { ...(Object.keys(look).length ? { look } : {}), ...(m.around === 'sea' ? { around: 'sea' as const } : {}), ...(at ? { at } : {}), ...(isGround(m.land?.base) && points([m.land.size]).length ? { land: { base: m.land.base, size: [num(m.land.size[0], 10, 1, 2000), num(m.land.size[1], 10, 1, 2000)] as Pt, ...(m.land.town === true ? { town: true } : {}) } } : {}) };
}
