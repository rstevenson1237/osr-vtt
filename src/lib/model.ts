// What a campaign is. Everything here is plain JSON: it is what the browser stores and what a backup file holds.
import type { MapColours, MapKind, Table } from './content';
import { RULES, STARTER_TABLES } from './content';
import type { Throw } from './dice';

/** Square maps use grid cells, hex maps use hex-widths-from-centre units. Never pixels. */
export type Pt = [number, number];
export interface Shape { id: string; t: 'shape'; form: 'rect' | 'round' | 'poly' | 'cave' | 'corridor'; cut?: boolean; pts: Pt[]; line?: Pt[]; w?: number;
  /** A passage with cave walls. */
  rough?: boolean;
  /** Its squares, turned by so many degrees about its first corner. */
  turn?: number }
export interface Wall { id: string; t: 'wall'; pts: Pt[];
  /** Of a town: which of content/town.kdl it is. */
  kind?: string; name?: string }
/** Part of a building seen from above, or all of it. */
export interface House { id: string; t: 'house'; kind: string; pts: Pt[]; name?: string;
  /** Its doors, on its outline. */
  doors?: Pt[] }
export interface Door { id: string; t: 'door'; x: number; y: number; a: number; kind: string; open?: boolean; w: number;
  /** Whether the players are kept from what it is. Left out, veil.ts says by its kind. */
  hid?: boolean }
export interface Sym { id: string; t: 'symbol'; kind: string; x: number; y: number; a: number; s: number;
  /** Where a stair, a shaft or a way out leads, off this map. */
  to?: string;
  /** As a door's. */
  hid?: boolean }
/** Ground that differs: water or open sky over the floor, a gap where the floor has fallen away, or the deck of a ship under it. */
export interface Area { id: string; t: 'area'; kind: 'water' | 'sky' | 'gap' | 'deck'; pts: Pt[] }
export interface Text { id: string; t: 'text'; x: number; y: number; text: string; size: number }
export interface Pen { id: string; t: 'pen'; pts: Pt[] }
export interface Key { id: string; t: 'key'; n: string; name: string; note: string; x: number; y: number; link?: string;
  /** Kept from the players until the referee shows it. Left out, veil.ts says by its map. */
  hid?: boolean;
  /** From floor to ceiling, in the map's unit. */
  high?: number;
  /** Creatures its setting puts here, by name, and how many: 4, or 3-6. */
  who?: Met[] }
export interface Met { name: string; count: string }
/** A creature from a setting's Bestiary, or one of its Named Creatures. */
export interface Creature { name: string; ad: string; ma: number; special: string; numbers: string; note: string; named?: boolean }
export interface Line { id: string; t: 'road' | 'river'; pts: Pt[]; name?: string;
  /** Against the usual width. A track is a narrow road. In a town, how many squares wide. */
  w?: number;
  /** Of a town: which paving of content/town.kdl. */
  kind?: string }
/** A stretch of country of one kind, from content/terrain.kdl. What is laid later lies on top. */
export interface Ground { id: string; t: 'ground'; kind: string; pts: Pt[]; name?: string }
/** A line of equal height, in feet above the sea. The ground inside it is higher, or with `down`, lower. */
export interface Contour { id: string; t: 'contour'; high: number; down?: boolean; pts: Pt[] }
/** The edge of a region, whose key it belongs to. */
export interface Border { id: string; t: 'border'; pts: Pt[] }
/** `o` is a thing's place among the others. Only rooms use it, where lists are put together from pieces that arrive in any order. */
export type Item = (Shape | Area | Wall | Door | Sym | Text | Pen | Key | Line | Ground | Contour | Border | House) & { o?: number;
  /** The place it belongs to, by its key's number. Without one, the key that stands on a floor says it. */
  of?: string;
  /** Laid on top of a map that is locked (lock.ts). */
  over?: true };

export interface Scale { per: number; unit: string }
/** What a new map of each kind starts from. */
export type Scales = Partial<Record<MapKind, Scale>>;
export interface Hex { t?: string; c?: string }
export interface GameMap {
  id: string; name: string; kind: MapKind; o?: number;
  scale: Scale;
  /** The book this map came from and its name there, as setting/id, so that opening it again finds this one. */
  source?: string;
  /** Stays as it was drawn until the referee unlocks it (lock.ts), as a finished map file does from the start. */
  locked?: boolean;
  /** The setting's region it lies in, as setting/code. */
  region?: string;
  /** The colours it was made in, over those of the look the app is in. */
  look?: Partial<MapColours>;
  /** What lies round the floors in place of rock. */
  around?: 'sea';
  /** A map of open country, `size` squares across and down, with one kind of ground under everything laid on it. */
  land?: { base: string; size: Pt; /** A town, a village or a castle: its buildings and streets are drawn at their size. */ town?: boolean };
  /** The players' own: they draw it, and nothing on it is kept from them. */
  players?: boolean;
  /** The party has been here, so its name is no secret. */
  been?: boolean;
  /** The referee's alone: the players draw this place themselves, on the map with this id. That is where tokens and fights are. */
  drawn?: string;
  /** While the players draw it: where the referee's marker for the party stands, and how far off their map what was last copied to it lies. */
  party?: Pt; laid?: Pt;
  /** Where its corner stands in the world: east, north and up. */
  at?: [number, number, number];
  items: Item[];
  hexes: Record<string, Hex>;
  /** What has been explored, as "x,y" cells or "q,r" hexes. Only used while `on`. */
  fog: { on: boolean; seen: Record<string, 1>; radius: number };
  image?: { src: string; x: number; y: number; w: number; h: number; opacity: number; locked: boolean;
    /** The picture is the floor: people see and walk across it until a wall, a shut door or dug rock stops them. */
    ground?: boolean;
    /** Show the walls laid over it, which otherwise only appear while walls are being drawn. */
    lines?: boolean };
}
export type Side = 'party' | 'foe';
export type FieldType = 'number' | 'counter' | 'roll' | 'dice' | 'text';
export interface Field { id: string; label: string; type: FieldType; start: string;
  /** Only this side's sheets have it. */
  on?: Side }
export interface Actor {
  id: string; name: string; letter: string; color: string; side: Side; o?: number;
  fields: Record<string, string>; note: string;
  mapId?: string; x: number; y: number; init?: number; down?: boolean;
  /** A square portrait, as a data URL. */
  pic?: string;
  /** The letters were typed by hand, so a new name leaves them alone. */
  ownLetter?: boolean;
  /** Stood in a place the party had not found, and not moved since. */
  waiting?: boolean;
  /** Which Action Dice they declare in a fight, by field. */
  die?: string;
  /** Every die they rolled this round, highest first, when there was more than one. Each is a turn of its own. */
  rolls?: number[];
  /** The Party page's id for the sheet this came from. */
  sheet?: string;
}
export interface Timer { id: string; name: string; left: number; every: number; table?: string;
  /** With a table: how many times in six the check comes up. Left out, it always does. */
  chance?: number }
export interface Entry { id: string; at: number; clock: number; type: 'note' | 'roll' | 'table' | 'time' | 'fight'; title: string; text?: string;
  /** In a room: whose it is, the dice thrown for it, and whether only the referee is to see it. */
  by?: string; dice?: Throw[]; secret?: boolean;
  /** The colour of the dice, when one person or creature threw them all. */
  colour?: string }
/** A setting's region, and what passing time rolls there: rows is its d6 table of Events, Encounters or Danger. */
export interface Place { id: string; name: string; rating: 'SAFE' | 'WILD' | 'DANGEROUS'; die: number; rows: Record<string, string>; weather: Record<string, string>; distance: Record<string, string> }
/** How things stand in the region the party is in. `events` is the day Events was last rolled in this stay, and `met` what a FAILURE in the wild has still to roll. */
export interface Passing { region: string; danger: number; events: number; met: '' | 'Encounter' | 'Distance'; weather: { n: number; until: number }; last: { title: string; text: string; /** Rolled in secret. */ secret?: boolean };
  /** The book's map the party is on, by its name there, and nothing on a map the book does not have. The book and the table both move the party by it. */
  map?: string;
  /** The map the party last stood on in each region it has been to, by the region's code. */
  stood?: Record<string, string>;
  /** A player's Move failed where a failure lowers the Danger die, and the referee has yet to say whether it does. */
  waits?: boolean }
export interface Fight { mode: 'side' | 'each'; round: number; turn: number; first?: 'party' | 'foe';
  /** Whose turn it is when everybody acts alone. */
  who?: string;
  /** Which of that one's rolls is acting, for a creature with Multiple Attack. */
  nth?: number;
  /** Encounter Initiative, before the round's dice are thrown. */
  declaring?: boolean }

export interface Campaign {
  format: 'solo-vtt'; version: 1;
  /** Which of content/rules.kdl it is played by. Left out, the first. */
  rules?: string;
  id: string; name: string; made: number; changed: number; backedUp?: number;
  /** The map the party is on. Which one a person has open is their own affair. */
  mapId: string; maps: GameMap[];
  actors: Actor[]; fields: Field[];
  tables: Table[];
  /** The creatures of the setting its regions came from. */
  creatures?: Creature[];
  places?: Place[];
  /** Its setting's scales, or the last ones chosen here. */
  scales?: Scales;
  /** How its maps show, for everybody at the table: without their grid, and in the look's colours in place of their own. */
  gridless?: boolean; plain?: boolean;
  passing?: Passing;
  /** The setting's book it is one campaign with in this browser: they share the clock and the party. `brought` has been at the table, and `maps` is where the book lists its maps. No id says that the two were left apart. */
  book?: { id: string; brought: string[]; maps?: string };
  /** Minutes since the campaign began. */
  clock: number; timers: Timer[];
  fight?: Fight;
  log: Entry[];
}

/** The map that the party's tokens and fights are on: the players' own, where they draw the place themselves. */
export const tableOf = (c: Pick<Campaign, 'maps' | 'mapId'>): string => { const to = c.maps.find((m) => m.id === c.mapId)?.drawn; return to && c.maps.some((m) => m.id === to) ? to : c.mapId; };
/** Everybody on the table's map with an initiative, highest first. */
export const turnOrder = (c: Campaign): Actor[] => c.actors.filter((a) => a.mapId === tableOf(c) && a.init !== undefined).sort((a, b) => b.init! - a.init!);
/** Stands for the whole party on a map of the referee's own. It is part of the map, and no actor of the campaign. */
export const MARKER = 'party-marker';
export const markerOf = (m: GameMap): Actor | undefined => (m.drawn !== undefined && m.party ? { id: MARKER, name: 'The party', letter: 'P', color: COLOURS[3]!, side: 'party', fields: {}, note: '', mapId: m.id, x: m.party[0], y: m.party[1] } : undefined);
/** A map from a book by its name there. */
export const codeOf = (m: GameMap) => m.source?.slice(m.source.indexOf('/') + 1) ?? '';
/** What a map is called. Its code is the referee's alone: it says that there are others. */
export function titleOf(m: GameMap, referee = true): string {
  const code = codeOf(m), bare = code && (m.name === code || m.name.startsWith(`${code} `)) ? m.name.slice(code.length).trim() : m.name;
  return referee && code ? `${code} ${bare}`.trim() : bare || 'Somewhere';
}
export const uid = () => Math.random().toString(36).slice(2, 9);
export const COLOURS = ['#b3331f', '#c77812', '#2f7d4a', '#23598f', '#6d4a99', '#a8325e', '#3d4a55'];
/** What a foe comes in. No look has an accent near it, so a foe's dice are never taken for the referee's own. */
export const FOE = COLOURS[4]!;
/** What somebody new of the party comes in: a colour nobody here has, with the foes' left out and red, an accent, last. */
export const partyColour = (here: { color: string }[]): string => { const own = [...COLOURS.slice(1), COLOURS[0]!].filter((c) => c !== FOE); return own.find((c) => !here.some((a) => a.color === c)) ?? own[0]!; };

export const newMap = (kind: MapKind, name: string): GameMap => ({
  id: uid(), name, kind, items: [], hexes: {},
  scale: kind === 'hex' ? { per: 6, unit: 'miles' } : { per: 10, unit: 'feet' },
  fog: { on: false, seen: {}, radius: kind === 'hex' ? 1 : 4 },
});

export function newCampaign(name: string, map: GameMap, rules = ''): Campaign {
  const now = Date.now(), set = RULES.find((r) => r.id === rules) ?? RULES[0]!;
  return {
    format: 'solo-vtt', version: 1, ...(set !== RULES[0] ? { rules: set.id } : {}), id: uid(), name, made: now, changed: now, mapId: map.id, maps: [map],
    actors: [], tables: STARTER_TABLES.map((t) => ({ ...t, id: uid() })),
    fields: set.fields.map((f) => ({ ...f })),
    clock: 8 * 60, timers: [], log: [],
  };
}

export const TURN = 10, WATCH = 240, DAY = 1440;
/** Ground crossed by the watch, not by the turn: hexes, and squares measured in miles. */
export const isWide = (m: GameMap) => m.kind === 'hex' || /^(mi|mile|miles|km)$/i.test(m.scale.unit.trim());
/** `words` counts in days, watches and turns, as setting_builder does, down to the one named. */
export function clockText(minutes: number, wide: boolean, words?: 'day' | 'watch' | 'turn') {
  const day = Math.floor(minutes / DAY) + 1, m = minutes % DAY;
  const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  if (words) return `Day ${day}${words !== 'day' ? `, watch ${Math.floor(m / WATCH) + 1}` : ''}${words === 'turn' ? `, turn ${Math.floor((m % WATCH) / TURN) + 1}` : ''}`;
  return wide ? `Day ${day}, watch ${Math.floor(m / WATCH) + 1}` : `Day ${day}, ${time}`;
}

/** Goblin, or Goblin 1 to 3 for three; numbers already used are skipped. */
export function batchNames(name: string, count: number, taken: string[]): string[] {
  if (count === 1 && !taken.includes(name)) return [name];
  const out: string[] = [];
  for (let n = 1; out.length < count; n++) if (!taken.includes(`${name} ${n}`)) out.push(`${name} ${n}`);
  return out;
}
/** Goblin 3 is a Goblin. */
export const kindOf = (name: string) => name.replace(/\s*\d+$/, '').trim().toLowerCase();
export function nextLetter(taken: string[]): string {
  for (let i = 0; ; i++) {
    const s = i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1, 65 + (i % 26));
    if (!taken.includes(s)) return s;
  }
}
export function nextKey(map: GameMap): string {
  const used = map.items.flatMap((i) => (i.t === 'key' ? [parseInt(i.n, 10) || 0] : []));
  return String(Math.max(0, ...used) + 1);
}
