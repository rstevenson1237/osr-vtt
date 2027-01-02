// Reads a backup file. Nothing in it is trusted: each part is rebuilt piece by piece, so a damaged file opens with
// what can be saved of it and can never stop the app from starting.
import type { Part, Throw } from './dice';
import { RULES, TERRAIN, type Table } from './content';
import { colour, item, list, manner, num, scale, str } from '../map/items';
import { newCampaign, newMap, uid, type Actor, type Campaign, type Creature, type Entry, type Field, type Fight, type GameMap, type Item, type Passing, type Place, type Pt, type Scales, type Timer } from './model';

/** Only a plain picture held in the file itself. Nothing here can reach the network or break out of a style. */
const PORTRAIT = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
/** Hands out each id once; a missing or repeated one is replaced. */
const ids = () => { const used = new Set<string>(); return (v: unknown) => { let id = str(v, '', 60); if (!id || used.has(id)) id = uid(); used.add(id); return id; }; };
export { item };
/** The creatures of a setting, each with a name of its own. */
export function creatures(v: unknown): Creature[] {
  const all = list(v, 1000).map((c): Creature => ({ name: str(c.name, '', 200).trim(), ad: str(c.ad, '1d6', 20), ma: Math.floor(num(c.ma, 1, 1, 40)), special: str(c.special, '', 2000), numbers: str(c.numbers, '1', 20), note: str(c.note), ...(c.named ? { named: true } : {}) }));
  return all.filter((c, i) => c.name && all.findIndex((x) => x.name === c.name) === i);
}
/** What new maps start from, by kind. */
export const scales = (v: any): Scales => Object.fromEntries((['square', 'hex'] as const).filter((k) => v?.[k] && typeof v[k] === 'object').map((k) => [k, scale(v[k], newMap(k, '').scale)]));
/** How the maps show. */
export const display = (v: any): Pick<Campaign, 'gridless' | 'plain'> => ({ ...(v.gridless === true ? { gridless: true } : {}), ...(v.plain === true ? { plain: true } : {}) });
const rows = (v: any): Record<string, string> => Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [n, str(v?.[n], '', 2000)]));
/** A setting's region, or null when its rating or its die is not one there is. */
export function place(p: any): Place | null {
  if (!p || typeof p !== 'object' || !p.id || !['SAFE', 'WILD', 'DANGEROUS'].includes(p.rating) || ![4, 6, 8, 10, 12].includes(p.die)) return null;
  return { id: str(p.id, '', 200), name: str(p.name, '', 200), rating: p.rating, die: p.die, rows: rows(p.rows), weather: rows(p.weather), distance: rows(p.distance) };
}
export const passing = (t: any): Passing => ({ region: str(t.region, '', 200), danger: Math.round(num(t.danger, 6, 1, 6)), events: num(t.events, 0, 0), met: t.met === 'Encounter' || t.met === 'Distance' ? t.met : '', weather: { n: Math.round(num(t.weather?.n, 0, 0, 6)), until: num(t.weather?.until, 0, 0) }, last: { title: str(t.last?.title, '', 200), text: str(t.last?.text, '', 2000), ...(t.last?.secret ? { secret: true } : {}) },
  ...(typeof t.map === 'string' ? { map: t.map.slice(0, 90) } : {}), ...(t.stood && typeof t.stood === 'object' ? { stood: Object.fromEntries(Object.entries(t.stood).slice(0, 500).map(([k, v]) => [k.slice(0, 90), str(v, '', 90)])) } : {}), ...(t.waits === true ? { waits: true } : {}) });
/** One map, rebuilt from whatever was read. */
export function map(m: any, id: string): GameMap {
  const base = newMap(m.kind === 'hex' ? 'hex' : 'square', str(m.name, 'Map', 200) || 'Map'), own = ids(), cell = /^-?\d{1,5},-?\d{1,5}$/;
  const hexes = Object.fromEntries(Object.entries(m.hexes && typeof m.hexes === 'object' ? m.hexes : {}).slice(0, 100_000).filter(([k, h]) => cell.test(k) && h && typeof h === 'object')
    .map(([k, h]: [string, any]) => [k, { ...(TERRAIN.has(h.t) ? { t: h.t } : {}), ...(typeof h.c === 'string' ? { c: h.c.slice(0, 60) } : {}) }]).filter(([, h]) => Object.keys(h as object).length));
  const seen = Object.fromEntries(Object.keys(m.fog?.seen && typeof m.fog.seen === 'object' ? m.fog.seen : {}).filter((k) => cell.test(k)).map((k) => [k, 1 as const]));
  const im = m.image, spot = (v: any): Pt | undefined => (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? [num(v[0]), num(v[1])] : undefined), party = spot(m.party), laid = spot(m.laid);
  return {
    ...base, id, ...(m.source ? { source: str(m.source, '', 200) } : {}), ...(typeof m.locked === 'boolean' ? { locked: m.locked } : {}), ...(m.region ? { region: str(m.region, '', 200) } : {}), hexes, items: list(m.items).map((i) => item(i, own(i.id))).filter((i): i is Item => !!i),
    scale: scale(m.scale, base.scale), ...manner(m), ...(m.players ? { players: true } : {}), ...(m.been ? { been: true } : {}), ...(typeof m.drawn === 'string' ? { drawn: m.drawn.slice(0, 60), ...(party ? { party } : {}), ...(laid ? { laid } : {}) } : {}),
    fog: { on: !!m.fog?.on, radius: num(m.fog?.radius, base.fog.radius, 0, 30), seen },
    // A picture travels inside the file. A link to somewhere else is never followed.
    ...(im && typeof im === 'object' && /^data:image\//.test(String(im.src)) ? { image: { src: String(im.src), x: num(im.x), y: num(im.y), w: num(im.w, 30, 0.1), h: num(im.h, 30, 0.1), opacity: num(im.opacity, 0.6, 0, 1), locked: !!im.locked, ...(im.ground ? { ground: true } : {}), ...(im.lines ? { lines: true } : {}) } } : {}),
  };
}

type Ids = ReturnType<typeof ids>;
export const readTables = (v: unknown, own: Ids = ids()): Table[] => list(v, 2000).map((t) => ({ id: own(t.id), name: str(t.name, 'Table', 200), rows: list(t.rows).map((r) => ({ text: str(r.text), weight: num(r.weight, 1, 0.001) })) }));
export const readFields = (v: unknown, own: Ids = ids()): Field[] => list(v, 100).map((f) => ({ id: own(f.id), label: str(f.label, 'Field', 60), type: ['number', 'counter', 'roll', 'dice', 'text'].includes(f.type) ? f.type : 'text', start: str(f.start, '', 200), ...(f.on === 'party' || f.on === 'foe' ? { on: f.on } : {}) }));
export const actor = (a: any, id: string): Actor => ({
  id, name: str(a.name, 'Nobody', 200), letter: str(a.letter, '?', 3) || '?', color: colour(a.color, '#3d4a55'), side: a.side === 'foe' ? 'foe' : 'party',
  fields: Object.fromEntries(Object.entries(a.fields && typeof a.fields === 'object' ? a.fields : {}).slice(0, 200).map(([k, v]) => [k, str(v, '', 2000)])), note: str(a.note), x: num(a.x), y: num(a.y),
  ...(typeof a.mapId === 'string' && a.mapId ? { mapId: a.mapId } : {}), ...(Number.isFinite(a.init) ? { init: a.init } : {}), ...(typeof a.down === 'boolean' ? { down: a.down } : {}), ...(a.waiting ? { waiting: true } : {}), ...(a.ownLetter ? { ownLetter: true } : {}), ...(a.die ? { die: str(a.die, '', 60) } : {}), ...(a.sheet ? { sheet: str(a.sheet, '', 60) } : {}), ...(Array.isArray(a.rolls) ? { rolls: a.rolls.slice(0, 40).map((n: unknown) => num(n)) } : {}), ...(typeof a.pic === 'string' && a.pic.length < 2e6 && PORTRAIT.test(a.pic) ? { pic: a.pic } : {}),
});
export const readTimers = (v: unknown, tables: Table[], own: Ids = ids()): Timer[] => list(v, 200).map((t) => ({ id: own(t.id), name: str(t.name, 'Timer', 100), left: num(t.left, 0, 0), every: num(t.every, 0, 0), ...(tables.some((b) => b.id === t.table) ? { table: t.table } : {}), ...(Number.isFinite(t.chance) ? { chance: num(t.chance, 1, 1, 6) } : {}) }));
/** Dice somebody else threw, to be shown here as well. */
const thrown = (t: any): Throw => ({ say: str(t.say, '', 2000), parts: list(t.parts, 100).map((p): Part => ({
  pool: { dice: [], bonus: num(p.pool?.bonus), mode: p.pool?.mode === 'each' ? 'each' : 'sum', edge: '' }, dice: list(p.dice, 100).map((d) => ({ sides: num(d.sides, 6, 2, 1000), value: num(d.value, 1, 0, 1000), dropped: !!d.dropped })),
  total: num(p.total), title: str(p.title, '', 200), text: str(p.text, '', 400), bands: (Array.isArray(p.bands) ? p.bands : []).slice(0, 100).map((b: unknown) => str(b, '', 20)), ...(p.who ? { who: str(p.who, '', 200) } : {}), ...(p.tag ? { tag: str(p.tag, '', 20) } : {}), ...(p.colour ? { colour: colour(p.colour, '#3d4a55') } : {}) })) });
export const entry = (e: any, id: string): Entry => ({ id, at: num(e.at, 0, 0, 1e14), clock: num(e.clock, 0, 0, 1e9), type: ['note', 'roll', 'table', 'time', 'fight'].includes(e.type) ? e.type : 'note', title: str(e.title), ...(e.text ? { text: str(e.text) } : {}), ...(e.by ? { by: str(e.by, '', 60) } : {}), ...(e.secret ? { secret: true } : {}), ...(e.colour ? { colour: colour(e.colour, '#3d4a55') } : {}), ...(Array.isArray(e.dice) ? { dice: list(e.dice, 10).map(thrown) } : {}) });
/** A fight nobody rolled for is no fight. Without `actors`, what it says about them is taken as it stands. */
export function readFight(f: any, actors?: Actor[]): Fight | undefined {
  if (!f || typeof f !== 'object' || (actors && !f.declaring && !actors.some((a) => a.init !== undefined))) return undefined;
  const known = actors ? actors.some((a) => a.id === f.who) : typeof f.who === 'string';
  return { mode: f.mode === 'each' ? 'each' : 'side', round: num(f.round, 1, 1), turn: num(f.turn, 0, 0, 1), first: f.first === 'foe' ? 'foe' : 'party', ...(known ? { who: f.who } : {}), ...(Number.isInteger(f.nth) && f.nth > 0 ? { nth: num(f.nth, 0, 0, 40) } : {}), ...(f.declaring ? { declaring: true } : {}) };
}

export function readBackup(text: string): Campaign {
  let c: any;
  try { c = JSON.parse(text); } catch { throw new Error('That file is not an OSR VTT backup.'); }
  if (c?.format !== 'solo-vtt' || !list(c.maps).length) throw new Error('That file is not an OSR VTT backup.');
  if (c.version > 1) throw new Error('That backup was made by a newer version of OSR VTT. Reload this page and try again.');
  const mapId = ids(), maps = list(c.maps, 500).map((m) => map(m, mapId(m.id))), base = newCampaign(str(c.name, 'Campaign', 200) || 'Campaign', maps[0]!, str(c.rules, '', 60));
  const own = ids(), has = new Set(maps.map((m) => m.id));
  const tables = Array.isArray(c.tables) ? readTables(c.tables, own) : base.tables, fields = Array.isArray(c.fields) ? readFields(c.fields, own) : base.fields;
  const actors = list(c.actors, 2000).map((a) => { const x = actor(a, own(a.id)); if (x.mapId && !has.has(x.mapId)) delete x.mapId; return x; });
  const timers = readTimers(c.timers, tables, own), log = list(c.log, 100_000).map((e) => entry(e, own(e.id))), fight = readFight(c.fight, actors);
  return { ...base, id: str(c.id, '', 60) || base.id, made: num(c.made, base.made, 0, 1e14), changed: num(c.changed, base.changed, 0, 1e14), ...(RULES.some((r) => r.id === c.rules) ? { rules: c.rules } : {}), ...(Number.isFinite(c.backedUp) ? { backedUp: c.backedUp } : {}),
    maps, mapId: has.has(c.mapId) ? c.mapId : maps[0]!.id, tables, fields, actors, ...(list(c.creatures).length ? { creatures: creatures(c.creatures) } : {}), ...(list(c.places).length ? { places: list(c.places, 500).map(place).filter((p): p is Place => !!p) } : {}), ...(c.scales && typeof c.scales === 'object' ? { scales: scales(c.scales) } : {}), ...(c.passing && typeof c.passing === 'object' ? { passing: passing(c.passing) } : {}), ...display(c), timers, log, clock: num(c.clock, 480, 0, 1e9), ...(fight ? { fight } : {}) };
}
