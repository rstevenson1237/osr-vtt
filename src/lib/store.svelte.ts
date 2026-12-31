// The app's state: the open campaign, undo, saving to this browser, and what the interface is showing.
import { current, produce, type Draft } from 'immer';
import { createStore, del, get, keys, getMany, setMany } from 'idb-keyval';
import { LOOKS, TERRAIN, toolsFor, type Look, type Table, type ToolId } from './content';
import {
  clockText, COLOURS, isWide, MARKER, markerOf, newCampaign, newMap, tableOf, uid, type Actor, type Campaign, type Entry, type GameMap, type Item, type Passing, type Place, type Pt, type Scale, TURN, WATCH,
} from './model';
import { cellsBetween, hexAt, hexesWithin, hexKey, inRing, itemBox, moveItem, seenFrom } from './geo';
import { isSeen } from './draw';
import { joinRegion, wayIn, type Region } from './region';
import { measured, ratio, regrid, resized } from './scale';
import { forPlayers, visited } from './veil';
import { unfound } from '../map/paint';
import { isLocked, kept, NOTES } from './lock';
import { readShelf, type Shelf } from './shelf';
import { bumped, diceText, readDice, startFields, usesActionDice } from './rules';
import { dueIn, entering, harder, moved, passingIn, placeOf, rolled, stepOf as stepOn, unitOf, type Due } from './passing';
import { entranceOf, march, nearestFloor, standing } from './walk';
import { changesIn, joined, ordered, takenBack, undoable, withChanges, type Change } from './parts';
import { fitForRoom } from './pictures';
import type { Seat } from './cloud';
import { carried, differs, fromBook, inCloud, isBookKey, readBook, toBook } from './book';
import type { Person, Room, Table as RoomTable } from './room';
import { forgetRoom, myName, roomsSeen, sawRoom, setMyName, type RoomSeen } from './seen';
import { D6, emptyPool, roll, rollTable, type Part, type Pool, type Result, type Throw } from './dice';

// Everything kept under the name solo-vtt keeps it, and so do backup files: campaigns made before the app was renamed open by it.
const db = createStore('solo-vtt', 'campaigns');
export interface Summary { id: string; name: string; changed: number; maps: number; backedUp?: number;
  /** The books its maps came from. */
  books?: string[];
  /** The book it is one campaign with. */
  book?: string }
type Step = Pick<Campaign, 'maps' | 'mapId' | 'actors' | 'tables' | 'clock' | 'timers' | 'fight' | 'fields' | 'name' | 'rules' | 'passing' | 'scales'>;
const stepOf = (c: Campaign): Step => ({ maps: c.maps, mapId: c.mapId, actors: c.actors, tables: c.tables, clock: c.clock, timers: c.timers, fight: c.fight, fields: c.fields, name: c.name, rules: c.rules, passing: c.passing, scales: c.scales });


const saved = <T extends object>(key: string, start: T): T => {
  try { return { ...start, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return start; }
};
const dark = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
export type Tab = 'keys' | 'party' | 'tables' | 'journal';
export type Dialog = '' | 'start' | 'book' | 'export' | 'find' | 'help' | 'fields' | 'join';

export const partyToken = (c: Campaign): Actor => ({ id: uid(), name: 'Party', letter: 'P', color: COLOURS[3]!, side: 'party', fields: startFields(c.fields, 'party'), note: '', x: 0, y: 0 });

/** The books a campaign's maps came from. */
export const booksOf = (c: Campaign) => [...new Set(c.maps.flatMap((m) => (m.source ? [m.source.split('/')[0]!] : [])))];
/** Marks what somebody at a spot of a map can see as explored, and what they passed on the way from another. `map` is the map as it was. */
function explore(m: GameMap, map: GameMap, at: Pt, from?: Pt) {
  if (!m.fog.on) return;
  const seen = m.kind === 'hex' ? hexesWithin(hexAt(at[0], at[1]), m.fog.radius).map(hexKey) : cellsBetween(from ?? at, at).flatMap((p) => seenFrom(map, p, m.fog.radius));
  for (const s of seen) m.fog.seen[s] = 1;
}
const summaryOf = (c: Campaign): Summary => ({ id: c.id, name: c.name, changed: c.changed, maps: c.maps.length, backedUp: c.backedUp, books: booksOf(c), ...(c.book?.id ? { book: c.book.id } : {}) });

class App {
  doc = $state.raw<Campaign>(newCampaign('Untitled campaign', newMap('square', 'Level 1')));
  /** False until a campaign has been opened or started; nothing is saved before that. */
  open = $state(false);
  ready = $state(false);
  /** Showing a tour scene: nothing is written to this browser until the reader starts something of their own. */
  demo = $state(false);
  /** The look a tour scene asks for. The reader's own choice is left alone. */
  demoLook = $state('');
  /** What is half written in the journal, kept while other pages are open. */
  writing = $state('');

  tool = $state<ToolId>('select');
  selected = $state.raw<string[]>([]);
  actorId = $state('');
  tab = $state<Tab>('keys');
  panel = $state(typeof innerWidth === 'undefined' || innerWidth >= 1000);
  dialog = $state<Dialog>('');
  toast = $state<{ text: string; act?: { label: string; run: () => void } } | null>(null);
  status = $state<'saved' | 'saving' | 'failed'>('saved');
  /** Sees through unexplored ground for a moment. Never saved. */
  peek = $state(false);
  timersOpen = $state(false);
  /** The throws being played, one after another. Result.svelte acts them out and calls land(). */
  throws = $state.raw<Throw[]>([]);
  /** From the throw until the dice lie still. What they decided is already saved, but nothing on screen gives it away. */
  throwing = $state(false);
  /** The dice in the air are somebody else's, and hold nothing up here. */
  others = $state(false);
  /** The referee's rolls are for the referee alone. */
  secret = $state(false);
  throwAt = 0;
  #landed: (() => void)[] = [];
  focusKey = $state('');
  view = $state.raw({ x: 0, y: 0, k: 36 });
  size = $state.raw({ w: 800, h: 600 });

  set = $state(saved('solo-vtt:settings', {
    look: dark ? 'parchment' : 'graph', rules: 'dnd', grid: true, plain: false, dice3d: true,
    snap: 'cell' as 'cell' | 'half' | 'free',
    sides: 0, width: 1, brush: 2, autoDoors: false, autoKey: false, eraseBrush: false, together: true,
    door: 'door', symbol: 'chest', symbolAngle: 0, terrain: 'forest', site: 'village', lineOf: 0,
    recent: ['plains', 'forest', 'hills', 'mountains', 'swamp', 'water'],
  }));
  pool = $state.raw<Pool>(emptyPool());

  // ---- a room on the network ----
  /** The room this campaign is played in, or null when it is only here. */
  room = $state.raw<Room | null>(null);
  people = $state.raw<Person[]>([]);
  /** The characters of the room, or of the book this campaign is one with. */
  characters = $state.raw<Seat[]>([]);
  /** Tokens other people are holding, and where. */
  held = $state.raw<Record<string, Pt>>({});
  /** The maps of the book that this room's table was set up from, for its referee. */
  shelf = $state.raw<Shelf | null>(null);
  /** The next campaign started is for a room. */
  online = $state(false);
  /** The room a link asks for. */
  asked = '';
  /** What this person drew in the room, step by step. Rooms undo only that. */
  #drawn: Change[][] = $state.raw([]);
  #redrawn: Change[][] = $state.raw([]);
  /** Whether the last change can be undone in a room. */
  #drew = false;
  /** A room is being opened or joined; the number tells a late answer from a current one. */
  #going = $state(0);
  #goes = 0;

  #undo: Step[] = $state.raw([]);
  #redo: Step[] = $state.raw([]);
  #group = '';
  #groupAt = 0;
  #timer = 0;
  /** When the stored copy this tab works from was last changed. */
  #base = 0;
  #toastTimer = 0;
  #channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('solo-vtt');

  constructor() {
    this.#channel?.addEventListener('message', async (e) => {
      if (e.data === this.doc.id && this.open && this.status !== 'saving') {
        const c = await get<Campaign>(e.data, db);
        if (c && c.changed > this.doc.changed) { this.doc = c; this.#open(); this.#base = c.changed; this.#undo = []; this.#redo = []; this.say('Updated from your other tab.'); }
      }
    });
    if (typeof addEventListener !== 'undefined') addEventListener('storage', (e) => { if (this.book && isBookKey(e.key, this.book)) this.#open(true); });
  }

  // ---- one campaign with the book, in this browser ----
  /** The book this campaign shares its clock and party with here. In a room, the room is what they share. */
  get book() { const id = this.doc.book?.id; return id && this.open && !this.room && !this.demo && !inCloud(id) ? id : ''; }
  /** Takes the campaign as the book has it. What changed there since is not for Undo to take back. */
  #open(heard = false) {
    if (!this.book) return;
    const was = this.doc, now = fromBook(was, this.book), brought = new Set(was.book!.brought);
    this.characters = (readBook(this.book)?.party ?? []).map((c) => ({ id: c.id, owner: '', player: '', brought: brought.has(c.id), character: c }));
    if (now === was) return;
    if (heard) { this.#undo = this.#undo.map((s) => carried(s, was, now)); this.#redo = this.#redo.map((s) => carried(s, was, now)); }
    this.doc = { ...now, changed: Date.now() }; this.#later();
  }
  /** What the open campaign and a book do not say the same of. */
  differs(book: string) { return differs(this.doc, book); }
  /** Makes the open campaign one with a book from now on, by what the book says or by what this table says. No book leaves them apart. */
  join(book: string, by: 'book' | 'table' = 'table') {
    if (by === 'table' && book) toBook(this.doc, this.doc, book, true);
    this.doc = { ...this.doc, book: { id: book, brought: [] }, changed: Date.now() };
    this.#undo = []; this.#redo = []; this.#open(); this.#later();
  }
  /** Remembers that the table has had tokens of these characters, so that one taken off it stays off. */
  brought(ids: string[]) {
    if (this.room) { void this.room.brought(ids); return; }
    if (!this.doc.book) return;
    this.doc = { ...this.doc, book: { ...this.doc.book, brought: [...new Set([...this.doc.book.brought, ...ids])] }, changed: Date.now() };
    this.characters = this.characters.map((c) => (ids.includes(c.id) ? { ...c, brought: true } : c)); this.#later();
  }
  /** Saves in a moment. */
  #later() { this.status = 'saving'; clearTimeout(this.#timer); this.#timer = window.setTimeout(() => this.save(), 500); }

  get map(): GameMap { return this.doc.maps.find((m) => m.id === this.doc.mapId) ?? this.doc.maps[0]!; }
  get look(): Look { return LOOKS.find((l) => l.id === ((this.demo && this.demoLook) || this.set.look)) ?? LOOKS[0]!; }
  /** The map the party is on in the open place: the players' own, where they draw it themselves. */
  get table(): GameMap { const id = tableOf(this.doc); return this.doc.maps.find((m) => m.id === id) ?? this.map; }
  /** Everybody on the table's map. */
  get here(): Actor[] { const id = this.table.id; return this.doc.actors.filter((a) => a.mapId === id); }
  /** Everybody on the open map, and the party's marker on a map of the referee's own. */
  get tokens(): Actor[] { const m = this.map, mark = markerOf(m), on = this.doc.actors.filter((a) => a.mapId === m.id); return mark ? [...on, mark] : on; }
  /** The maps this person may open. */
  get maps(): GameMap[] { return this.referee ? this.doc.maps : this.doc.maps.filter((m) => m.drawn === undefined && this.named(m)); }
  /** Whether this person may know that a map is there: a player hears of one when the party goes to it. */
  named(m: GameMap) { return this.referee || m.id === this.doc.mapId || visited(this.doc, m); }
  /** What lies on the open map, as far as this person may know. */
  get shown(): Item[] { return this.blind ? forPlayers(this.map).items : this.map.items; }
  /** The map a key leads to, as this person sees that place. */
  mapFor(id = ''): GameMap | undefined { const m = this.doc.maps.find((x) => x.id === id); return this.doc.maps.find((x) => x.id === (this.referee ? m?.id : (m?.drawn ?? m?.id)) && (this.referee || x.drawn === undefined)); }
  /** The other map of the open place: the players' own, or the referee's. */
  get twin(): GameMap | undefined { const m = this.map; return this.doc.maps.find((x) => (m.drawn !== undefined ? x.id === m.drawn : x.drawn === m.id)); }
  /** Unexplored ground shows through: for a moment, or because nobody else sees this map. */
  get through() { return this.peek || this.map.drawn !== undefined; }
  /** Whether what the referee has hidden on the open map is kept from this person. */
  get blind() { return !this.referee && !this.map.players; }
  /** Everybody a fight here can reach: foes set waiting out of sight stay out of it until the party finds them. */
  get facing(): Actor[] { return this.here.filter((a) => !a.waiting || isSeen(this.table, a.x, a.y)); }
  get canUndo() { return (this.room ? this.#drawn : this.#undo).length > 0; }
  get canRedo() { return (this.room ? this.#redrawn : this.#redo).length > 0; }
  /** Whether this person may see what the party has not found. Alone, you are the referee. */
  get referee() { return !this.room || this.room.referee; }
  get entering() { return this.#going > 0; }
  /** Whether the open map is the book's: it is annotated, not edited. */
  get locked() { return isLocked(this.map); }
  get tools() { return toolsFor(this.map.kind).map((g) => g.filter((t) => (t.id === 'fog' ? this.referee : !this.locked || ['select', 'measure', ...NOTES].includes(t.id)))).filter((g) => g.length); }
  /** The regions of the book with maps that are not on this table yet. */
  get waiting() {
    const { book, regions } = this.shelf ?? { book: '', regions: [] }, here = new Set(this.doc.maps.map((m) => m.source));
    return regions.map((r) => ({ ...r, maps: r.maps.filter((m) => !here.has(`${book}/${m.id}`)) })).filter((r) => r.maps.length);
  }
  /** Whether this person knows somebody is there: a player does not see foes the party has not found. */
  known(a: Actor) { return this.referee || a.side === 'party' || (a.mapId === this.map.id && isSeen(this.map, a.x, a.y)); }
  get items(): Item[] { return this.map.items.filter((i) => this.selected.includes(i.id)); }

  keepSettings() { const now = JSON.stringify(this.set); if (this.demo) return; try { localStorage.setItem('solo-vtt:settings', now); } catch { /* storage is off; settings last for this visit */ } }

  // ---- changing the campaign ----
  /** Every change goes through here. Changes with the same `group` in a row undo as one. */
  edit(change: (d: Draft<Campaign>) => void, group = '') {
    const next = produce(this.doc, (d) => { change(d); }), now = Date.now();
    if (next === this.doc) return;
    if (now - this.#groupAt > 1500) this.#group = '';
    this.#groupAt = now; this.#stale();
    if (this.room) {
      const step = undoable(this.#put(next), this.tool === 'fog'), goesOn = !!group && group === this.#group && this.#drew;
      if (step.length) { this.#drawn = goesOn ? [...this.#drawn.slice(0, -1), joined(this.#drawn[this.#drawn.length - 1]!, step)] : [...this.#drawn.slice(-199), step]; this.#redrawn = []; }
      this.#drew = step.length > 0; this.#group = group;
      return;
    }
    if (!group || group !== this.#group) this.#undo = [...this.#undo.slice(-199), stepOf(this.doc)];
    this.#group = group; this.#redo = [];
    this.#put(next);
  }
  editMap(change: (m: Draft<GameMap>) => void, group = '') {
    const id = this.map.id;
    if (this.locked) {
      const was = this.map, now = kept(was, produce(was, (m) => { change(m); }), this.referee);
      if (now !== was) this.edit((d) => { d.maps[d.maps.findIndex((m) => m.id === id)] = now as Draft<GameMap>; }, group);
      return;
    }
    this.edit((d) => change(d.maps.find((m) => m.id === id)!), group);
  }
  /** An offer to undo is only good until the next change. */
  #stale() { if (this.toast?.act?.label === 'Undo') this.toast = null; }
  endGroup() { this.#group = ''; }
  undo() { if (this.room) this.#stepDrawn(true); else this.#step('#undo'); }
  redo() { if (this.room) this.#stepDrawn(false); else this.#step('#redo'); }
  /** Undo in a room takes back what this person drew. Moves, turns and sheets stay, and so does what others have changed since. */
  #stepDrawn(back: boolean) {
    const from = back ? this.#drawn : this.#redrawn, step = from[from.length - 1];
    if (!step) return;
    const changes = takenBack(this.doc, step);
    if (back) this.#drawn = from.slice(0, -1); else this.#redrawn = from.slice(0, -1);
    this.#group = ''; this.#stale(); this.#drew = false;
    if (!changes.length) { this.say('Somebody has changed that since, so it stays as it is.'); return; }
    this.#put(withChanges(this.doc, changes));
    if (back) this.#redrawn = [...this.#redrawn, changes]; else this.#drawn = [...this.#drawn, changes];
    this.#tidy();
    const on = new Set(changes.flatMap((c) => (c.kind === 'actor' ? [] : [c.at[0]])));
    if (on.size && !on.has(this.map.id)) this.say(`${back ? 'Undone' : 'Done again'} on ${this.doc.maps.find((m) => on.has(m.id))?.name ?? 'a map that is gone'}.`);
  }
  /** Lets go of picked things that are no longer there. */
  #tidy() {
    if (this.selected.length) { const there = new Set(this.map.items.map((i) => i.id)); if (!this.selected.every((id) => there.has(id))) this.selected = this.selected.filter((id) => there.has(id)); }
    if (this.actorId && this.actorId !== MARKER && !this.doc.actors.some((a) => a.id === this.actorId)) this.actorId = '';
  }
  #step(which: '#undo' | '#redo') {
    const from = which === '#undo' ? this.#undo : this.#redo, step = from[from.length - 1];
    if (!step) return;
    const now = stepOf(this.doc);
    if (which === '#undo') { this.#undo = from.slice(0, -1); this.#redo = [...this.#redo, now]; } else { this.#redo = from.slice(0, -1); this.#undo = [...this.#undo, now]; }
    this.#group = ''; this.#stale();
    const was = this.doc.mapId;
    this.#put({ ...this.doc, ...step });
    if (this.doc.mapId !== was) { this.tool = 'select'; this.peek = false; this.fit(); }
    this.selected = this.selected.filter((id) => this.map.items.some((i) => i.id === id));
  }
  /** Takes a new state of the campaign and keeps it. In a room that means telling the others; `quiet` keeps to yourself which map is open. */
  #put(doc: Campaign, quiet = false): Change[] {
    if (this.room) {
      const before = this.doc, next = ordered(doc), changes = changesIn(before, next);
      this.doc = { ...next, changed: Date.now() };
      // A map of the referee's own is open for them alone. The others are on the players' map of that place.
      const was = before.maps.some((m) => m.id === before.mapId) ? tableOf(before) : '', now = tableOf(next), stay = quiet || was === now || next.maps.find((m) => m.id === now)?.drawn !== undefined;
      this.room.send(changes.flatMap((c) => (c.kind !== 'state' || c.at[0] !== 'open' ? [c] : stay ? [] : [{ ...c, was: { mapId: was }, now: { mapId: now } }])));
      return changes;
    }
    const was = this.doc; this.doc = { ...doc, changed: Date.now() };
    if (!this.open || this.demo || this.#going) return [];
    // Something typed that a sheet cannot hold goes back to what the sheet says.
    if (this.book) { toBook(was, this.doc, this.book); this.#open(); }
    this.#later();
    return [];
  }
  /** New things on the map. Whatever you draw yourself you have seen, so it is never hidden from you. */
  add(...items: Item[]) {
    this.editMap((m) => {
      m.items.push(...items);
      if (!m.fog.on || this.locked) return;
      for (const i of items) {
        const [x0, y0, x1, y1] = itemBox(i);
        if (m.kind === 'hex') { const mid = hexKey(hexAt((x0 + x1) / 2, (y0 + y1) / 2)); m.fog.seen[mid] = 1; }
        else for (let x = Math.floor(x0); x < x1; x++) for (let y = Math.floor(y0); y < y1; y++) if (i.t !== 'shape' || inRing(i.pts, x + 0.5, y + 0.5)) m.fog.seen[`${x},${y}`] = 1;
      }
    });
  }
  markBackedUp() { this.#put({ ...this.doc, backedUp: Date.now() }); }

  /** Whether what is rolled now is kept from the players. */
  get hides() { return !!this.room && this.referee && this.secret; }
  /** Writes in the Journal. In a room it says who, takes the dice along for the others to see, and keeps the referee's secret rolls secret. A fight's order is on everybody's screen, so its rolls are never secret. */
  log(type: Entry['type'], title: string, text = '', dice: Throw[] = []) {
    this.#group = '';
    const secret = this.hides && type !== 'note' && type !== 'fight', more = !this.room ? {} : { by: this.myName || (this.referee ? 'Referee' : 'Somebody'), ...(secret ? { secret } : {}), ...(dice.some((t) => t.parts.length) && !secret ? { dice } : {}) };
    this.#put(produce(this.doc, (d) => { d.log.push({ id: uid(), at: Date.now(), clock: d.clock, type, title, text, ...more }); }));
  }

  unlog(id: string) { this.#put(produce(this.doc, (d) => { d.log = d.log.filter((e) => e.id !== id); })); }

  say(text: string, act?: { label: string; run: () => void }) {
    // What a room does not undo is not offered.
    if (this.room && act?.label === 'Undo' && !this.#drew) act = undefined;
    this.toast = { text, act };
    clearTimeout(this.#toastTimer);
    this.#toastTimer = window.setTimeout(() => { this.toast = null; }, act ? 8000 : 4000);
  }

  // ---- storage ----
  async save() {
    clearTimeout(this.#timer);
    if (this.room) { await this.room.flush(); return; }
    if (!this.open || this.demo || this.#going) return;
    let c = this.doc;
    try {
      // Another tab saved a newer copy since this one was read: keep both rather than write over it.
      const there = await get<Summary>(`meta:${c.id}`, db);
      if (there && this.#base && there.changed > this.#base && this.doc.id === c.id) {
        this.doc = c = { ...this.doc, id: uid(), name: `${this.doc.name} (this tab)` };
        this.say('This campaign also changed in another tab, so this copy is kept beside it.');
      }
    } catch { /* the write below will say what is wrong */ }
    if (c.id === this.doc.id) c = this.doc;
    const meta = summaryOf(c);
    try {
      await setMany([[c.id, c], [`meta:${c.id}`, meta]], db);
      if (this.doc.id === c.id) this.#base = c.changed;
      if (this.doc === c) this.status = 'saved';
      localStorage.setItem('solo-vtt:last', c.id);
      this.#channel?.postMessage(c.id);
    } catch {
      this.status = 'failed'; this.#timer = window.setTimeout(() => this.save(), 15_000);
      this.say('This browser would not save the campaign. Download a backup so you do not lose it.');
    }
  }
  async library(): Promise<Summary[]> {
    try {
      const metas = (await keys<string>(db)).filter((k) => k.startsWith('meta:'));
      return ((await getMany(metas, db)) as Summary[]).filter(Boolean).sort((a, b) => b.changed - a.changed);
    } catch { return []; }
  }
  async start() {
    try {
      // Something broke in the first moments of the last visit: do not walk into the same campaign again unasked.
      const broke = localStorage.getItem('solo-vtt:broke'), last = broke ? null : localStorage.getItem('solo-vtt:last');
      localStorage.removeItem('solo-vtt:broke');
      if (broke) this.say('The last campaign did not open properly, so it was left closed.');
      const note = () => localStorage.setItem('solo-vtt:broke', '1');
      addEventListener('error', note); setTimeout(() => removeEventListener('error', note), 3000);
      const c = last ? await get<Campaign>(last, db) : undefined;
      if (c) this.load(c); else this.dialog = 'start';
    } catch { this.dialog = 'start'; }
    this.ready = true;
  }
  load(c: Campaign) {
    if (this.open && this.status !== 'saved') void this.save();
    this.#going = 0; this.#leave();
    clearTimeout(this.#timer); this.status = 'saved'; this.#base = 0; this.toast = null;
    this.doc = c; this.open = true; this.#undo = []; this.#redo = []; this.#group = '';
    this.selected = []; this.actorId = ''; this.tool = 'select'; this.dialog = ''; this.throws = []; this.land(); this.peek = false;
    this.characters = []; this.#open(); this.fit();
  }
  /** Leaves the tour for good: from here on everything is the reader's own, after a reload too. */
  #own() { if (this.demo) { this.demo = false; history.replaceState(null, '', location.pathname); } }
  /** Opens a campaign that is not in storage yet, and asks the browser to keep it. */
  begin(c: Campaign) {
    this.#own();
    this.load(c);
    if (this.online) { this.online = false; void this.goOnline(false); return; }
    this.status = 'saving'; void this.save();
    void navigator.storage?.persist?.();
  }
  async openSaved(id: string) {
    const c = await get<Campaign>(id, db);
    if (!c) return;
    this.#own(); this.load(c); this.#base = c.changed;
    try { localStorage.setItem('solo-vtt:last', id); } catch { /* storage is off */ }
  }
  async forget(id: string) {
    await del(id, db); await del(`meta:${id}`, db);
    if (id === this.doc.id) { this.open = false; this.doc = newCampaign('Untitled campaign', newMap('square', 'Level 1')); this.dialog = 'start'; }
  }

  // ---- rooms ----
  /** The rooms this browser has been in, the latest first. */
  roomsSeen(): RoomSeen[] { return roomsSeen(); }
  /** The room this person referees that last held a book's maps, unless a campaign on this device has had them in hand since. */
  async roomWith(book: string): Promise<RoomSeen | undefined> {
    const seen = this.roomsSeen().find((r) => r.referee && r.books?.includes(book));
    return seen && !(await this.library()).some((s) => s.books?.includes(book) && s.changed > seen.at) ? seen : undefined;
  }
  #sawRoom() {
    if (!this.room) return;
    sawRoom({ id: this.room.id, name: this.doc.name, referee: this.room.referee, books: [...new Set([...(this.room.info.book ? [this.room.info.book] : []), ...booksOf(this.doc)])] });
  }
  forgetRoom(id: string) { forgetRoom(id); }
  /** What the others call this person. */
  get myName() { return myName(); }
  set myName(name: string) { setMyName(name); }
  /** Where the others join. */
  get roomLink() { return this.room ? `${location.origin}${location.pathname}?room=${this.room.id}` : ''; }

  /** What a room tells this page. Nothing it says counts once the page has moved on to something else. */
  #table(go: number): RoomTable {
    const now = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => { if (this.#goes === go) f(...a); };
    return {
      changed: now((changes: Change[]) => {
        const next = this.#seated(withChanges(this.doc, changes)), map = this.doc.mapId, pictured = !!this.map.image;
        if (next === this.doc) return;
        const known = new Set(this.doc.log.map((e) => e.id)), thrown = next.log === this.doc.log ? [] : next.log.filter((e) => e.dice?.length && !known.has(e.id) && this.reads(e));
        this.#hear(thrown); this.doc = next;
        if (next.mapId !== map) { this.selected = []; this.tool = 'select'; this.fit(); }
        // A picture comes by itself, and may be larger than all that is drawn on it.
        else if (!pictured && this.map.image) this.fit();
        this.#tidy();
      }),
      people: now((all: Person[]) => { this.people = all; }),
      characters: now((all: Seat[]) => { this.characters = all; }),
      closed: now(() => { this.#leave(); this.open = false; this.doc = newCampaign('Untitled campaign', newMap('square', 'Level 1')); this.dialog = 'start'; this.say('The referee has deleted that room.'); }),
      dragged: now((held: Record<string, Pt>) => { this.held = held; }),
      status: now((to: 'saved' | 'saving' | 'failed', why?: string) => { this.status = to; if (why) this.say(why); }),
    };
  }
  /** The map of the referee's own that a player was last sent to. */
  #barred = '';
  /** What came in, open where this person belongs: the referee stays on maps of their own while the players are on theirs, and nobody else is ever on one. */
  #seated(next: Campaign): Campaign {
    const open = next.maps.find((m) => m.id === next.mapId), at = (m?: GameMap) => (m && m.id !== next.mapId ? { ...next, mapId: m.id } : next);
    if (this.referee) return this.map.drawn !== undefined ? at(next.maps.find((m) => m.drawn === next.mapId)) : next;
    if (open?.drawn === undefined) {
      // Word that a map is open to everybody again may come after word to go there.
      const back = next.mapId === this.doc.mapId ? next.maps.find((m) => m.id === this.#barred && m.drawn === undefined) : undefined;
      if (back || next.mapId !== this.doc.mapId) this.#barred = '';
      return at(back);
    }
    this.#barred = open.id;
    // The players' map may still be on its way.
    return at(next.maps.find((m) => m.id === open.drawn) ?? (this.doc.mapId === open.id ? undefined : next.maps.find((m) => m.drawn === undefined)));
  }
  #enter({ room, doc }: { room: Room; doc: Campaign }) {
    this.room = room; this.doc = doc; this.doc = this.#seated(doc); this.open = true; this.#going = 0; this.status = 'saved'; this.dialog = '';
    this.#undo = []; this.#redo = []; this.#drawn = []; this.#redrawn = []; this.#group = ''; this.peek = false; this.#base = 0;
    if (!room.referee && this.tool === 'fog') this.tool = 'select';
    this.#sawRoom(); void this.#shelve();
    history.replaceState(null, '', `${location.pathname}?room=${room.id}`);
  }
  /** Finds the maps of the book, where the referee has set the table up from it. */
  async #shelve() {
    const room = this.room; this.shelf = null;
    if (!room?.referee || !room.info.table) return;
    try {
      const got = await readShelf(room.info.table);
      if (this.room !== room) return;
      this.shelf = got; if (!booksOf(this.doc).length) this.say('Every map of the book is in the Maps menu, at the top.');
    } catch { if (this.room === room) this.say("The book's maps could not be reached. Reload the page to try again."); }
  }
  #leave() {
    this.#goes++; this.shelf = null;
    if (!this.room) return;
    this.room.leave(); this.room = null; this.secret = false; this.people = []; this.characters = []; this.held = {}; this.#drawn = []; this.#redrawn = [];
    history.replaceState(null, '', location.pathname);
  }
  /** Puts the open campaign in a room. `kept` says that this browser has a copy of its own, which stays as it is. */
  async goOnline(kept = true) {
    if (this.room || this.#going || this.demo) return;
    if (kept) await this.save();
    const go = this.#going = ++this.#goes, id = this.doc.id;
    this.dialog = ''; this.status = 'saving';
    try {
      const { Room } = await import('./room'), sent = ordered(await fitForRoom({ ...this.doc, log: this.doc.log.slice(-200) }));
      if (this.#goes !== go) return;
      const start = this.doc, got = await Room.host(sent, this.myName || 'Referee', this.#table(go), this.doc.book?.id || undefined);
      if (this.#goes !== go || this.doc.id !== id) { got.room.leave(); return; }
      // Whatever was done here while the room was being set up goes in after it.
      const late = changesIn(ordered(start), ordered(this.doc));
      this.#enter(got);
      if (late.length) this.#put(withChanges(this.doc, late));
      this.say('The room is open. Send the others its link from the people menu.');
    } catch (e) {
      if (this.#goes !== go) return;
      this.#going = 0; this.status = 'saving'; void this.save();
      this.say(`${e instanceof Error && !('code' in e) ? e.message : 'The room could not be opened. Check the connection and try again.'} The campaign is kept in this browser.`);
    }
  }
  /** Joins a room, and says what is wrong when that fails. */
  async joinRoom(id: string, name: string) {
    if (this.open && this.status !== 'saved') await this.save();
    this.#leave(); const go = this.#going = this.#goes;
    try {
      const { Room } = await import('./room'), got = await Room.join(id, name, this.#table(go), (book) => this.#ownTable(book));
      if (this.#goes !== go) { got.room.leave(); return; }
      this.myName = name;
      this.selected = []; this.actorId = ''; this.tool = 'select'; this.throws = []; this.land(); this.toast = null;
      this.#enter(got); this.fit();
    } catch (e) {
      if (this.#goes !== go) return;
      this.#going = 0;
      throw e instanceof Error && !('code' in e) ? e : new Error('The room could not be reached. Check the connection and try again.');
    }
  }
  /** The campaign on this device that is one with a book, for a room its referee has just made there. */
  async #ownTable(book: string): Promise<Campaign | undefined> {
    const at = (await this.library()).find((s) => s.book === book), c = at && (await get<Campaign>(at.id, db));
    return c && ordered(await fitForRoom({ ...c, log: c.log.slice(-200) }));
  }
  /** Puts the room's campaign in this browser as well. Doing it again brings that copy up to date. */
  async keepCopy() {
    if (!this.room) return;
    const { id, info } = this.room, c: Campaign = { ...this.doc, id, changed: Date.now(), ...(info.book ? { book: { id: info.book, brought: this.characters.map((x) => x.id) } } : {}) };
    try { await setMany([[id, c], [`meta:${id}`, summaryOf(c)]], db); this.say('A copy is in this browser, as the room is now.'); } catch { this.say('This browser would not save a copy. Download a backup instead.'); }
  }
  /** Rooms do not undo play. Instead the referee can clear the table: no fight, nobody's initiative, and the party back at the way in. */
  resetPlay() {
    if (!this.referee) return;
    this.edit((d) => { delete d.fight; for (const a of d.actors) { delete a.init; delete a.rolls; } });
    if (this.doc.actors.some((a) => a.side === 'party')) this.bring();
    this.log('fight', 'The table was reset', 'No fight, and the party is back at the way in.');
  }

  // ---- looking round ----
  fit: () => void = () => {};
  lookAt: (x: number, y: number) => void = () => {};
  pick(tool: ToolId) { this.tool = tool; if (tool !== 'select') { this.selected = []; } if (tool === 'fog' && !this.map.fog.on) this.say('Exploring is off, so the whole map shows.', { label: 'Hide unexplored', run: () => this.editMap((m) => { m.fog.on = true; }) }); }
  show(tab: Tab) { this.tab = tab; this.panel = true; }
  pickSymbol(id: string) { if (id !== this.set.symbol) this.set.symbolAngle = 0; this.set.symbol = id; }
  /** Follows a key to another map. The party comes too if it is here, and arrives at the key that leads back. */
  travel(mapId: string) {
    const from = [this.map.id, this.twin?.id], to = this.doc.maps.find((m) => m.id === mapId), going = this.here.filter((a) => a.side === 'party');
    if (!to || from.includes(mapId)) return;
    if (!going.length) { this.goTo(mapId); return; }
    this.edit((d) => { d.mapId = mapId; }, 'arrive');
    this.#comeIn(going.map((a) => a.id), (m) => { const k = m.items.find((i) => i.t === 'key' && !!i.link && from.includes(i.link)) as { x: number; y: number } | undefined; return k && [k.x, k.y]; }, (m) => (m.kind === 'hex' ? [0, 0] : entranceOf(m)));
    this.selected = []; this.actorId = going[0]!.id; this.tool = 'select'; this.peek = false; this.endGroup(); this.fit();
    this.say(`The party goes to ${to.name}.`, { label: 'Undo', run: () => { this.undo(); this.fit(); } });
  }
  /** Stands people round a place on the table's map, as part of the change before it. */
  arrive(ids: string[], at: Pt) {
    const map = this.table, spots = standing(map, nearestFloor(map, at), ids.length, this.here.filter((a) => !ids.includes(a.id)).map((a) => [a.x, a.y] as Pt));
    ids.forEach((id, i) => this.place(id, spots[i] ?? at, undefined, 'arrive', true));
  }
  /** Brings people into the open place, at the spot `find` knows or else the usual one. Where the players draw, the referee's marker comes in on the
   * referee's map, and the party at the same spot of a map that is still blank. */
  #comeIn(ids: string[], find: (m: GameMap) => Pt | undefined, usual: (m: GameMap) => Pt) {
    const map = this.table, own = this.doc.maps.find((m) => m.drawn === map.id), mark = own && (find(own) ?? usual(own));
    if (own) this.mark(mark!, own.id, 'arrive');
    this.arrive(ids, find(map) ?? (own?.kind === map.kind && !map.items.length && !Object.keys(map.hexes).length ? mark! : usual(map)));
  }
  goTo(mapId: string) {
    if (mapId === this.doc.mapId) return;
    this.#group = ''; this.#barred = '';
    // The referee takes everybody along. A player only looks for themselves.
    this.#put({ ...this.doc, mapId }, !this.referee);
    this.selected = []; this.tool = 'select'; this.peek = false; this.fit();
  }
  /** Stands the whole party at the way into the open map, or one token for them all. */
  bring() {
    this.edit((d) => { if (!d.actors.some((a) => a.side === 'party')) d.actors.push(partyToken(this.doc)); }, 'arrive');
    const ids = this.doc.actors.filter((a) => a.side === 'party').map((a) => a.id);
    this.#comeIn(ids, () => undefined, wayIn); this.endGroup();
    this.actorId = ids[0]!; this.tool = 'select'; this.fit();
  }
  /** Opens a region in this campaign, on its first map or the one asked for, bringing in the maps it does not have yet. A party that stands somewhere stays there until asked. */
  openRegion(r: Region, source = '') {
    let got: ReturnType<typeof joinRegion> = { first: '', added: 0, regridded: [], stale: [] };
    const joined = produce(this.doc, (d) => { const { first, added, regridded, stale } = joinRegion(d as Campaign, r); got = { first: d.maps.find((m) => m.source === source)?.id ?? first, added, regridded: regridded.map((m) => current(m as Draft<GameMap>) as GameMap), stale: stale.map((m) => current(m as Draft<GameMap>) as GameMap) }; });
    if (got.added) this.edit((d) => { d.maps = joined.maps as Draft<GameMap>[]; d.actors = joined.actors as Draft<Actor>[]; d.mapId = got.first; }, 'arrive');
    this.#put({ ...this.doc, maps: joined.maps, actors: joined.actors, creatures: joined.creatures, places: joined.places, scales: joined.scales });
    this.goTo(got.first); this.selected = []; this.tool = 'select'; this.show('keys'); this.fit(); this.#sawRoom();
    const party = this.doc.actors.filter((a) => a.side === 'party'), away = party.some((a) => a.mapId) && !party.some((a) => a.mapId && r.maps.some((m) => m.source === this.doc.maps.find((x) => x.drawn === a.mapId || (x.id === a.mapId && x.source))?.source));
    if (!party.some((a) => a.mapId)) this.bring(); else this.endGroup();
    this.say(`${r.name} ${got.added ? 'is in' : 'was already here, as you left it'}.${this.map.fog.on ? ' Its rooms show as the party explores.' : ''}${got.regridded[0] ? ` Its squares are now ${got.regridded[0].scale.per} ${got.regridded[0].scale.unit}, as in the setting.` : ''}${got.stale[0] ? ` ${got.stale[0].image ? `${got.stale[0].name} is still a picture here, and the setting now has it as a drawing` : `The setting now draws ${got.stale[0].name} at another scale`}: delete it here and open it again to match.` : ''}`, away ? { label: 'Bring the party in', run: () => this.bring() } : undefined);
  }
  /** What a square or hex of the open map measures. A map from a setting goes on squares of that size and keeps every distance;
   * on any other the same squares are called that size, and new maps start from it. */
  setScale(scale: Scale) {
    const map = this.map, f = ratio(map.scale, scale);
    if (map.source) {
      if (map.kind === 'hex' || !this.referee || !(f > 0)) return;
      const most = Math.max(map.image?.w ?? 0, map.image?.h ?? 0, ...map.items.flatMap((i) => itemBox(i).map(Math.abs))) * f;
      if (most > 1000) { this.say('That would make the map more than 1,000 squares across.'); return; }
      this.edit((d) => { regrid(d.maps.find((m) => m.id === d.mapId)! as GameMap, scale, d.actors as Actor[]); }); this.selected = []; this.fit();
    } else this.edit((d) => {
      const m = d.maps.find((x) => x.id === d.mapId)!; m.scale = scale;
      if (m.kind === 'square' && f > 0) m.fog.radius = Math.min(30, Math.max(m.fog.radius ? 1 : 0, Math.round(m.fog.radius * f)));
      if (!m.image) d.scales = { ...d.scales, [m.kind]: scale };
    });
  }
  /** Adds a map and opens it. What a player adds is the players' own. */
  addMap(m: GameMap) {
    this.edit((d) => { d.maps.push((this.referee ? m : { ...m, players: true }) as Draft<GameMap>); d.mapId = m.id; });
    this.selected = []; this.tool = 'select'; this.fit();
  }

  // ---- who draws a map ----
  /** The players draw the open place themselves. A blank map becomes theirs; one with something on it becomes the referee's own, and they get a blank one, on
   * hexes for open country. Whoever they can see goes along, and the referee follows with one marker. */
  playersDraw() {
    const m = this.map;
    if (!this.referee || m.players || (m.drawn !== undefined && this.twin)) return;
    if (m.drawn === undefined && !m.items.length && !Object.keys(m.hexes).length && !m.image && !m.land) { this.editMap((x) => { x.players = true; x.fog.on = false; }); this.say(`The players draw ${m.name}.`); return; }
    const kind = m.kind === 'hex' || (m.land && !m.land.town) ? 'hex' : 'square', on = this.doc.actors.filter((a) => a.mapId === m.id), lead = on.find((a) => a.side === 'party');
    const theirs: GameMap = { ...measured(newMap(kind, m.name), kind === m.kind ? m.scale : this.doc.scales?.[kind]), players: true, ...(m.region ? { region: m.region } : {}) };
    const at: Pt = lead ? [lead.x, lead.y] : (m.party ?? wayIn(m)), going = on.filter((a) => a.side === 'party' || (!a.waiting && isSeen(m, a.x, a.y))).map((a) => a.id);
    this.edit((d) => {
      const i = d.maps.findIndex((x) => x.id === m.id); d.maps.splice(i + 1, 0, theirs as Draft<GameMap>);
      Object.assign(d.maps[i]!, { drawn: theirs.id, party: at, laid: [0, 0] });
      for (const a of d.actors) if (going.includes(a.id)) a.mapId = theirs.id;
    }, 'arrive');
    if (kind !== m.kind) this.arrive(going, [0, 0]);
    this.endGroup(); this.selected = []; this.actorId = ''; this.tool = 'select'; this.fit();
    this.say(`The players draw ${m.name} on a blank map. Only you see this one.`);
  }
  /** The players see the referee's map of the open place again, and everybody on theirs goes to where the marker stands. What they drew stays in the list. */
  refereeDraws() {
    const m = this.map, own = m.drawn !== undefined ? m : this.twin, on = own ? this.doc.actors.filter((a) => a.mapId === own.drawn).map((a) => a.id) : [];
    if (!this.referee) return;
    this.edit((d) => { const x = d.maps.find((y) => y.id === (own ?? m).id)!; if (own) { d.mapId = own.id; delete x.drawn; delete x.party; delete x.laid; } else delete x.players; }, 'arrive');
    if (own && on.length) this.arrive(on, own.party ?? wayIn(own));
    this.endGroup(); this.selected = []; this.actorId = ''; this.tool = 'select'; this.fit();
    this.say(own ? `Everybody sees your map of ${own.name}.` : `You draw ${m.name}.`);
  }
  /** Moves the marker of the party on a map of the referee's own, and explores that map for when the players are shown it. */
  mark(at: Pt, on = this.map.id, group = '') {
    const map = this.doc.maps.find((m) => m.id === on)!;
    this.edit((d) => { const m = d.maps.find((x) => x.id === on)!; explore(m as GameMap, map, at, map.party); m.party = at; }, group);
  }
  /** What of these things the players may have on their map: no keys, and nothing they have yet to find. */
  copied(items: Item[]): Item[] { return this.map.drawn !== undefined && this.twin?.kind === this.map.kind ? items.filter((i) => i.t !== 'key' && !unfound(i)) : []; }
  /** Copies things from the referee's own map to the players', lying from the party there as they lie from the marker here. Tokens stand a square or two
   * off, so when that comes close to where the last copy went, it goes by that and rooms side by side meet. */
  copyAcross(items: Item[]) {
    const own = this.map, to = this.twin, some = this.copied(items);
    if (!to || !some.length) return;
    const f = ratio(own.scale, to.scale) || 1, lead = this.here.find((a) => a.side === 'party'), last = own.laid ?? [0, 0];
    const off = ([0, 1] as const).map((i) => (lead && own.party ? Math.round([lead.x, lead.y][i]! - own.party[i] * f) : last[i])) as Pt, by: Pt = off.every((n, i) => Math.abs(n - last[i]!) <= 2) ? last : off;
    const copies = some.map((i) => { const c = structuredClone(resized(i, f)); c.id = uid(); delete c.o; delete c.of; delete c.over; if (c.t === 'symbol') delete c.to; moveItem(c, by[0], by[1]); return c; });
    this.edit((d) => { d.maps.find((m) => m.id === to.id)!.items.push(...(copies as Draft<Item>[])); d.maps.find((m) => m.id === own.id)!.laid = by; });
    this.say("Copied to the players' map, by where the party stands there.", { label: 'Undo', run: () => this.undo() });
  }

  // ---- play ----
  /** Every die in the app is thrown here. Resolves when the last throw has landed. */
  throwDice(...throws: Throw[]): Promise<void> {
    this.land(); this.others = false;
    if (!throws.some((t) => t.parts.length)) return Promise.resolve();
    this.throws = throws; this.throwAt = Date.now(); this.throwing = true;
    return new Promise((ok) => { this.#landed.push(ok); });
  }
  /** Throws dice and writes down what came of it, which shows both to everybody in the room. `what` holds the Journal's type, title and text. */
  toss([type, title, text = '']: [Entry['type'], string, string?], throws: Throw[]): Promise<void> {
    const landed = this.throwDice(...throws); this.log(type, title, text, throws); return landed;
  }
  /** Shows the dice that others in the room have thrown, once those in the air here have landed. */
  #hear(news: Entry[]) {
    for (const e of news.slice(-3)) this.#heard = this.#heard.then(async () => {
      const room = this.room; await this.dry(); if (!room || this.room !== room) return;
      const landed = this.throwDice(...e.dice!.map((t) => ({ ...t, by: e.by || 'Somebody' }))); this.others = true; this.throwAt = Math.min(this.throwAt, e.at); await landed;
    });
  }
  #heard: Promise<void> = Promise.resolve();
  /** Whether dice thrown here are in the air. */
  get busy() { return this.throwing && !this.others; }
  /** Whether this person may read a line of the Journal. */
  reads(e: Entry) { return this.referee || !e.secret; }
  land() { this.throwing = false; for (const ok of this.#landed.splice(0)) ok(); }
  /** Journal lines written since the dice left the hand wait until they land. */
  hushed(e: Entry) { return this.throwing && e.at >= this.throwAt; }

  /** Whether this campaign is played with Action Dice. */
  get action() { return usesActionDice(this.doc); }
  rollPool(asked: Pool, why = ''): Result {
    // With Action Dice every die is read by itself, so a lone die or dice read one by one show how they came out.
    const pool: Pool = this.action && (asked.dice.length === 1 || asked.mode === 'each') ? { ...asked, mode: 'each', banded: true } : asked, r = roll(pool);
    void this.toss(['roll', `${why || r.text} → ${r.title}`, r.dice.map((d) => `${d.dropped ? '(' : ''}${d.value}${d.dropped ? ')' : ''}`).join(' ')], [{ parts: [why ? { ...r, text: `${why}: ${r.text}` } : r], say: '' }]);
    return r;
  }
  /** Rolls one of somebody's Action Dice. When it comes at a cost or fails, offers to take the die; keeping it is up to you. */
  async rollAction(a: Actor, fieldId: string, edge: Pool['edge'] = '') {
    const f = this.doc.fields.find((x) => x.id === fieldId), d = readDice(a.fields[fieldId]);
    if (!f || !d) { this.say(`“${a.fields[fieldId] ?? ''}” is not Action Dice. Try 2/3d6.`); return; }
    if (!d.ready) { this.say(`${a.name} has no ${f.label} dice ready.`); return; }
    const r = this.rollPool({ dice: [d.sides], bonus: 0, mode: 'each', edge }, `${a.name}, ${f.label}`), id = this.doc.id;
    if (r.bands[0] === 'success') return;
    await this.dry();
    if (this.doc.id === id) this.say(`${a.name} rolled ${r.title}, a ${r.bands[0]!.toUpperCase()}.`, { label: 'Lose the die', run: () => this.edit((c) => { const x = c.actors.find((y) => y.id === a.id); if (x) x.fields[fieldId] = bumped(f, x.fields[fieldId] ?? '', -1); }) });
  }
  /** Every Action Die on somebody's sheet is ready again. */
  readyAll(id: string) {
    this.edit((c) => { const a = c.actors.find((x) => x.id === id); if (!a) return; for (const f of c.fields) { const d = f.type === 'dice' && readDice(a.fields[f.id]); if (d) a.fields[f.id] = diceText({ ...d, ready: d.all }); } });
  }
  /** Resolves when nothing is in the air. */
  dry(): Promise<void> { return this.throwing ? new Promise((ok) => { this.#landed.push(ok); }) : Promise.resolve(); }
  /** Rolls a table and gives its text once any dice have landed. */
  async rollOn(tableId: string, secret = this.secret): Promise<string> {
    const t = this.doc.tables.find((x) => x.id === tableId);
    if (!t) return '';
    const parts: Part[] = [], text = rollTable(t, this.doc.tables, undefined, 0, parts), was = this.secret; this.secret = secret;
    const landed = this.toss(['table', t.name, text], [{ parts, say: text }]); this.secret = was;
    await landed;
    return text;
  }
  /** Time passes: timers run down, and each that ends says so once. Checks with a chance are all rolled together. */
  pass(minutes: number, { change, said: first = '' }: { change?: (d: Draft<Campaign>) => void; said?: string } = {}) {
    const turns = minutes / 10, ended: { name: string; table?: string; chance?: number }[] = [];
    this.edit((d) => {
      d.clock += minutes; change?.(d);
      for (const t of d.timers) {
        if (t.left <= 0) continue;
        t.left -= turns;
        if (t.left <= 0) { ended.push({ name: t.name, table: t.table, chance: t.chance }); t.left = t.every ? t.every - ((-t.left) % t.every) : 0; }
      }
    });
    if (!ended.length) { if (first) this.say(first, this.due && { label: `Roll ${this.due}`, run: () => { if (this.due) void this.rollDue(this.due); } }); return; }
    // A check with a chance is rolled here and now; its table is only offered when something comes of it.
    const said: string[] = first ? [first] : [], lines: [string, string][] = [], parts: Part[] = []; let table: Table | undefined;
    for (const e of ended) {
      const own = this.doc.tables.find((t) => t.id === e.table), r = own && e.chance ? roll(D6) : undefined, hit = !r || r.total <= e.chance!;
      if (r) parts.push({ ...r, who: e.name, tag: ended.length > 1 ? e.name : undefined });
      const text = !r ? 'time is up' : hit ? `${r.total} on a d6, something comes` : `${r.total} on a d6, nothing`;
      lines.push([e.name, `${text[0]!.toUpperCase()}${text.slice(1)}.`]); said.push(`${e.name}: ${text}.`);
      if (hit) table ??= own;
    }
    const landed = this.throwDice({ parts, say: '' }), id = this.doc.id;
    lines.forEach(([name, text], n) => this.log('time', name, text, n || !parts.length ? [] : [{ parts, say: '' }]));
    void landed.then(() => {
      if (this.doc.id !== id) return;
      this.say(said.join(' '), table && { label: `Roll ${table.name}`, run: () => { void this.rollOn(table!.id); this.show('journal'); } });
    });
  }
  clockText(at = this.doc.clock) { return clockText(at, isWide(this.map), this.action ? unitOf(this.doc) : undefined); }

  /** The region the open map lies in, when its die and tables are in play. */
  get spot(): Place | undefined { return placeOf(this.doc); }
  /** Changes how things stand in the open map's region as time passes, and says and writes down what came of it. */
  #tell(minutes: number, change: (t: Passing) => void, quiet = false, dice: Throw[] = []) {
    const t: Passing = structuredClone(passingIn(this.doc, this.spot!)); change(t);
    if (this.hides) t.last = { ...t.last, secret: true };
    const { title, text } = t.last, said = [title, text].filter(Boolean).join('. ');
    this.log('time', title, text, dice);
    this.pass(minutes, { change: (d) => { d.passing = t; }, said: quiet ? '' : said });
  }
  /** One turn, watch or day goes by, whichever the open map is played in. */
  passOne() {
    const p = this.spot;
    if (p) this.pass(stepOn(this.doc.clock, unitOf(this.doc))); else this.pass(isWide(this.map) ? WATCH : TURN);
  }
  /** Throws one die for the region and gives what it shows once it lies still, unless another campaign or map was opened meanwhile. */
  async #forRegion(who: string, sides: number, over: Partial<Pool> = {}): Promise<{ n: number; dice: Throw[] } | null> {
    if (this.busy) return null;
    const id = this.doc.id, map = this.doc.mapId, r = roll({ dice: [sides], bonus: 0, mode: 'each', edge: '', ...over }), dice: Throw[] = [{ parts: [{ ...r, text: `${who}: ${r.text}` }], say: '' }];
    await this.throwDice(...dice);
    return this.doc.id === id && this.doc.mapId === map ? { n: r.total, dice } : null;
  }
  /** The party acts as a group: the region's Difficulty die is rolled and, outside a SAFE region, time passes. */
  async move() {
    const p = this.spot; if (!p) return;
    const got = await this.#forRegion('Difficulty', p.die, { banded: true }); if (!got) return;
    this.#tell(p.rating === 'SAFE' ? 0 : stepOn(this.doc.clock, unitOf(this.doc)), (t) => moved(t, p, got.n), false, got.dice);
  }
  async rollDue(name: Due) {
    const p = this.spot; if (!p) return;
    const got = await this.#forRegion(name, 6, { edge: harder(passingIn(this.doc, p), name) ? 'dis' : '' }); if (!got) return;
    this.#tell(0, (t) => rolled(t, p, name, got.n, this.doc.clock), false, got.dice);
  }
  setDanger(n: number) { const p = this.spot; if (p) this.#tell(0, (t) => { t.danger = n; t.last = { title: `Danger ${n}`, text: p.rows[n] ?? '' }; }, true); }
  get due(): Due | undefined { const p = this.spot; return p && dueIn(this.doc, p); }

  /** Puts an actor somewhere on the table's map, or on another, and explores what it can see. `from` is where the move began. */
  place(id: string, at: Pt, from?: Pt, group = '', quiet = false, on = this.table.id) {
    if (!quiet) this.actorId = id;
    const map = this.doc.maps.find((m) => m.id === on)!;
    this.edit((d) => {
      const a = d.actors.find((x) => x.id === id), m = d.maps.find((x) => x.id === on)!;
      if (!a) return;
      [a.x, a.y] = at; a.mapId = m.id; delete a.waiting;
      if (a.side !== 'party') return;
      m.been = true;
      if (m.region && d.passing?.region !== m.region && d.places?.some((p) => p.id === m.region)) d.passing = entering(m.region, d.passing as Passing);
      explore(m as GameMap, map, at, from);
    }, group);
  }
  /** Whether moving this one moves the whole party. In a fight everybody moves alone. */
  leads(a?: Actor) { return !!a && a.side === 'party' && this.set.together && !this.doc.fight && this.here.filter((x) => x.side === 'party').length > 1; }
  /** Moves somebody on the open map. The party follows its leader: one behind another on a step, gathered round after a longer move. */
  walk(id: string, to: Pt, step = false) {
    if (id === MARKER) { this.mark(to); return; }
    const map = this.map, here = this.doc.actors.filter((x) => x.mapId === map.id), a = here.find((x) => x.id === id);
    if (!a) return;
    const from: Pt = [a.x, a.y], others = this.leads(a) ? here.filter((x) => x.side === 'party' && x.id !== id) : [], group = `walk-${uid()}`;
    this.place(id, to, from, group, false, map.id);
    if (step && map.kind === 'square') for (const [o, p] of march(a, to, others)) { if (o !== id) this.place(o, p, undefined, group, true, map.id); }
    else if (others.length) {
      const ids = map.kind === 'hex' ? [id, ...others.map((o) => o.id)] : others.map((o) => o.id);
      const taken = this.doc.actors.filter((x) => x.mapId === map.id && !ids.includes(x.id)).map((x) => [x.x, x.y] as Pt), spots = standing(this.map, to, ids.length, taken);
      ids.forEach((o, i) => this.place(o, spots[i] ?? to, undefined, group, true, map.id));
    }
    this.endGroup();
  }
  terrainPicked(id: string) {
    this.set.terrain = id;
    if (TERRAIN.has(id) && !this.set.recent.includes(id)) this.set.recent = [id, ...this.set.recent].slice(0, 6);
  }
}
export const app = new App();
