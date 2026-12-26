// Reads a region from a setting's own site: its maps, with every location keyed by its code and its write-up.
// setting_builder writes the file in tools/tabletop.py; a change to the format is a change to both.
import type { DungeonSpec } from 'artgen-mapgen/dungeon/spec.js';
import { creatures, map as clean, place, scales } from './backup';
import { SYMBOLS } from './content';
import { dungeonItems, entranceOf } from './generate';
import { isMapFile, open as openMap } from '../map/file';
import { boxOf, type Box } from './geo';
import { newMap, uid, type Campaign, type Creature, type GameMap, type Item, type Key, type Place, type Pt, type Scales } from './model';
import { ratio, regrid, resized, sightOf } from './scale';

export interface Region { book: string; title: string; name: string;
  /** Each map, and by key id the maps and locations beyond it that a key leads to. */
  maps: GameMap[]; leads: Map<string, string[]>;
  /** Every creature of the setting, not only this region's. */
  creatures: Creature[];
  /** Its die and the tables time rolls there. */
  place: Place | null;
  /** What a new map starts from in its campaign. */
  scales: Scales }
const FORMAT = 'setting-tabletop', MOST = 1000;
const list = (v: unknown): any[] => (Array.isArray(v) ? v.slice(0, 5000).filter((x) => x && typeof x === 'object') : []);
const slug = (v: unknown) => String(v ?? '').replace(/[^\w.-]+/g, '-').slice(0, 90);

export const isRegion = (j: any): boolean => !!j && typeof j === 'object' && j.format === FORMAT;

/** The marks artgen's file draws in its rooms, and each stair or shaft that leaves the map, against its wall. */
function marks(spec: any): Item[] {
  const sym = (kind: unknown, x: number, y: number): Item[] => (SYMBOLS.some((s) => s.id === kind) ? [{ id: uid(), t: 'symbol', kind: String(kind), x, y, a: 0, s: 1 }] : []);
  const wall: Record<string, (r: any) => Pt> = { n: (r) => [r.x + r.w / 2, r.y + 1], s: (r) => [r.x + r.w / 2, r.y + r.h - 1], w: (r) => [r.x + 1, r.y + r.h / 2], e: (r) => [r.x + r.w - 1, r.y + r.h / 2] };
  return [...list(spec.overlay?.symbols).flatMap((s) => sym(s.kind, s.x, s.y)),
    ...list(spec.rooms).flatMap((r) => list(r.exits).flatMap((e) => sym(e.kind, ...(wall[e.side] ?? wall.n!)(r))))];
}
const svgUrl = (svg: string) => `data:image/svg+xml;base64,${btoa(Array.from(new TextEncoder().encode(svg), (b) => String.fromCharCode(b)).join(''))}`;

export function readRegion(j: any): Region {
  if (!isRegion(j)) throw new Error('That file does not hold a region.');
  if (j.version > 3) throw new Error('That region was made for a newer version of OSR VTT. Reload this page and try again.');
  const book = slug(j.setting) || 'setting', code = String(j.region ?? ''), leads: Region['leads'] = new Map(), maps: GameMap[] = [];
  const here = place({ ...j, id: `${book}/${slug(code)}`, die: Number(/^d(\d+)$/.exec(String(j.die))?.[1]) });
  for (const m of list(j.maps).slice(0, 50)) {
    const inHexes = !!m.hexes && typeof m.hexes === 'object' && Object.keys(m.hexes).length > 0;
    if (!inHexes && !isMapFile(m.map) && !(m.cols > 0 && m.rows > 0 && m.cols <= MOST && m.rows <= MOST)) continue;
    const base = newMap(inHexes ? 'hex' : 'square', [m.id, m.name].filter(Boolean).join(' ')), items: Item[] = [];
    if (inHexes) {
      // A region drawn in hexes is a hex map like any other: its terrain, rivers and roads can be painted over, and its border is a pen line.
      base.hexes = Object.fromEntries(Object.entries(m.hexes).map(([k, t]) => [k, { t: String(t) }]));
      const lines = (t: 'river' | 'road' | 'pen', v: unknown) => { for (const pts of Array.isArray(v) ? v.slice(0, 500) : []) items.push({ id: uid(), t, pts }); };
      lines('river', m.rivers); lines('road', m.roads); lines('pen', [m.border]);
    } else if (isMapFile(m.map)) {
      const made = openMap(m.map); Object.assign(base, { look: made.look, around: made.around, at: made.at, land: made.land }); base.fog.on = !made.land;
      if (!made.land) { items.push(...made.items); m.scale = made.scale; } else {
        // Open country comes in whole on the squares its setting asks for, with the places of this region alone.
        const own = new Set([...list(m.keys).map((k) => k.code), ...bordered(made)]), size = m.scale ? ratio(made.scale, { per: Number(m.scale.per), unit: String(m.scale.unit) }) : 1;
        made.items = made.items.filter((i) => !(i.t === 'key' && !own.has(i.n)) && !(i.t === 'symbol' && i.of && !own.has(i.of)));
        if (size > 0 && size !== 1) regrid(made, m.scale, []); else m.scale = made.scale;
        Object.assign(base, { land: made.land }); items.push(...made.items);
      }
    } else if (m.dungeon) {
      // artgen's cells are its own: the map's squares are what the setting's scale says.
      const size = ratio({ per: Number(m.dungeon.scale?.perCell), unit: String(m.dungeon.scale?.unit) }, { per: Number(m.scale?.per), unit: String(m.scale?.unit) });
      if (!(size > 0)) continue;
      try { items.push(...dungeonItems(m.dungeon as DungeonSpec, size).items, ...marks(m.dungeon).map((i) => resized(i, size))); } catch { continue; }
      base.fog.on = true;
    } else if (typeof m.picture === 'string' && m.picture.startsWith('<svg ')) base.image = { src: svgUrl(m.picture), x: 0, y: 0, w: m.cols, h: m.rows, opacity: 1, locked: true, ground: true };
    else continue;
    for (const k of list(m.keys)) {
      const drawn = items.find((i): i is Key => i.t === 'key' && i.n === k.code), id = drawn?.id ?? uid(), to = Array.isArray(k.to) ? k.to.filter((t: unknown): t is string => typeof t === 'string').slice(0, 20) : [];
      if (drawn) Object.assign(drawn, { name: k.name, note: k.note, who: k.creatures }); else items.push({ id, t: 'key', n: k.code, name: k.name, note: k.note, x: k.x, y: k.y, who: k.creatures });
      if (to.length) leads.set(id, to);
    }
    const made = clean({ ...base, scale: m.scale, items, source: `${book}/${slug(m.id)}`, ...(here ? { region: here.id } : {}) }, base.id);
    made.fog.radius = sightOf(made.kind, made.scale); maps.push(made);
  }
  if (!maps.length) throw new Error('That region holds no map that can be drawn.');
  return { book, title: String(j.title ?? '').slice(0, 200) || 'Untitled campaign', name: [code, j.name].filter(Boolean).join(' ').slice(0, 200), maps, leads, creatures: creatures(j.creatures), place: here, scales: scales(j.scales) };
}

/** The regions a map of open country is divided into, by code. */
const bordered = (m: GameMap) => m.items.flatMap((i) => (i.t === 'border' && i.of ? [i.of] : []));
const keysOf = (m: GameMap) => m.items.filter((i): i is Key => i.t === 'key');
/** Where the way into a map is: its first key that leads off it, a town's gate, or else what the map itself shows. */
export function wayIn(m: GameMap): Pt { const regions = bordered(m), sites = keysOf(m).filter((x) => !regions.includes(x.n)), gates = m.items.flatMap((i) => (m.land?.town && i.t === 'symbol' && i.to && i.of ? [i.of] : [])), k = sites.find((x) => x.link) ?? sites.find((x) => gates.includes(x.n)) ?? sites[0]; return k ? [k.x, k.y] : entranceOf(m); }

/** The stretch of a map of open country that its own region covers. */
export function regionBox(m: GameMap): Box | null { const code = m.region?.split('/').pop(), b = m.land && m.items.find((i) => i.t === 'border' && i.of === code); return b && b.t === 'border' ? boxOf(b.pts) : null; }

/** How far a setting has moved a whole map on its sheet since it came in, when every key it still has says the same. */
function movedBy(old: GameMap, now: GameMap, f: number): Pt {
  const by = keysOf(now).flatMap((k): Pt[] => { const was = keysOf(old).find((x) => x.n === k.n); return was ? [[k.x - was.x * f, k.y - was.y * f]] : []; }), [x, y] = by[0] ?? [0, 0];
  return by.every((p) => Math.hypot(p[0] - x, p[1] - y) < 0.05) ? [Math.round(x * 100) / 100, Math.round(y * 100) / 100] : [0, 0];
}

/** Adds the maps a campaign does not have yet, takes the setting's creatures as they are now, and joins keys to the maps they lead to, both ways. A map already here is put on the squares the setting has now.
 * Returns the region's first map, how many came in, and the maps whose squares changed or whose hexes could not. */
export function joinRegion(c: Campaign, r: Region): { first: string; added: number; regridded: GameMap[]; stale: GameMap[] } {
  const fresh = r.maps.filter((m) => !c.maps.some((x) => x.source === m.source));
  // A map already here stays as it was left; its keys only learn who is met there now, and it which region it is in.
  for (const m of r.maps) { const old = c.maps.find((x) => x.source === m.source); if (old && m.region) old.region = m.region; }
  const regridded: GameMap[] = [], stale: GameMap[] = [];
  for (const m of r.maps) {
    const old = c.maps.find((x) => x.source === m.source), f = old ? ratio(old.scale, m.scale) : 1;
    if (!old || (old.kind === m.kind && Math.abs(f - 1) < 1e-6)) continue;
    // Painted hexes have no other size to go to.
    if (old.kind === 'hex' || m.kind === 'hex' || !(f > 0)) { stale.push(old); continue; }
    regrid(old, m.scale, c.actors, movedBy(old, m, f)); regridded.push(old);
  }
  c.scales = { ...c.scales, ...r.scales };
  if (r.place) c.places = [...(c.places ?? []).filter((p) => p.id !== r.place!.id), r.place];
  for (const m of r.maps) for (const k of keysOf(m)) { const old = c.maps.find((x) => x.source === m.source)?.items.find((i): i is Key => i.t === 'key' && i.n === k.n); if (old && k.who) old.who = k.who; }
  c.maps.push(...fresh);
  if (r.creatures.length) c.creatures = [...(c.creatures ?? []).filter((x) => !r.creatures.some((y) => y.name === x.name)), ...r.creatures];
  const book = c.maps.filter((m) => m.source?.startsWith(`${r.book}/`));
  for (const m of fresh) for (const k of keysOf(m)) for (const to of r.leads.get(k.id) ?? []) {
    const there = book.find((x) => x !== m && x.source === `${r.book}/${slug(to)}`) ?? book.find((x) => x.id !== m.id && keysOf(x).some((y) => y.n === to));
    if (!there) continue;
    k.link ??= there.id;
    const back = keysOf(there).find((y) => y.n === to);
    if (back) back.link ??= m.id;
  }
  return { first: c.maps.find((m) => m.source === r.maps[0]!.source)!.id, added: fresh.length, regridded, stale };
}
