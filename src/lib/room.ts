// A room on the network. Nothing but this file talks to Firebase, and it is only fetched once somebody opens a room or joins one.
// The pieces of a campaign (parts.ts) live in Firestore; who is here and tokens in mid-drag go through the Realtime Database.
import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import {
  connectAuthEmulator, getAuth, GoogleAuthProvider, linkWithPopup, signInAnonymously, signInWithCredential, signInWithPopup,
} from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase, onDisconnect, onValue, ref, remove, set } from 'firebase/database';
import {
  collection, connectFirestoreEmulator, deleteField, doc, FieldPath, getDoc, initializeFirestore, limitToLast, onSnapshot, orderBy, query, setDoc, writeBatch,
  type DocumentData, type DocumentReference, type Query,
} from 'firebase/firestore';
import { actor, creatures, entry, item, map as readMap, passing, place, readFields, readFight, readTables, readTimers, scales } from './backup';
import type { Actor, Campaign, GameMap, Item, Place, Pt } from './model';
import { changesIn, emptyCampaign, keyOf, same, STATES, withChanges, type Change, type MapHead, type State, type StateName } from './parts';

/** The shape of what is stored. Rooms of the old OSR VTT have higher numbers and are not opened. */
export const ROOM_VERSION = 1;
/** Firestore holds a mebibyte in one document. */
const MOST = 1_000_000, LOG = 200;
const EMULATED = import.meta.env.VITE_EMULATORS === 'true';

// These name the project and are public by design. What anybody may do is decided by firebase/*.rules.
const app = initializeApp(EMULATED ? { apiKey: 'demo', projectId: 'demo-osr-vtt', databaseURL: 'http://127.0.0.1:9000?ns=demo-osr-vtt' } : {
  apiKey: 'AIzaSyBzjpoSvZOyE6TBWolw1_ALJONywbdFmVk', authDomain: 'osr-vtt.firebaseapp.com', projectId: 'osr-vtt',
  databaseURL: 'https://osr-vtt-default-rtdb.firebaseio.com', appId: '1:35729552253:web:2ecd8751fc8b975d9fd214',
});
if (!EMULATED) initializeAppCheck(app, { provider: new ReCaptchaV3Provider('6LfQW28tAAAAAKr21dnaSEAtYB6NKISuzhepNPJM'), isTokenAutoRefreshEnabled: true });
const auth = getAuth(app), db = initializeFirestore(app, { ignoreUndefinedProperties: true }), live = getDatabase(app);
if (EMULATED) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080); connectDatabaseEmulator(live, '127.0.0.1', 9000);
}

// ---- who you are ----
/** Whether somebody is signed in with Google here. Waits for a sign-in kept from an earlier visit. */
export async function signedIn(): Promise<boolean> { await auth.authStateReady(); return !!auth.currentUser && !auth.currentUser.isAnonymous; }
/** Signs in with Google. Has to be called straight from a click, or the browser blocks the window it opens. */
export async function signIn(): Promise<void> {
  if (EMULATED) { await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'referee', email: 'referee@example.com', email_verified: true }))); return; }
  const google = new GoogleAuthProvider(), guest = auth.currentUser?.isAnonymous ? auth.currentUser : null;
  if (!guest) { await signInWithPopup(auth, google); return; }
  // Somebody who joined a room as a guest stays the same person in it, unless that Google account has been here before.
  try { await linkWithPopup(guest, google); await guest.getIdToken(true); } catch (e) {
    const known = (e as { code?: string }).code === 'auth/credential-already-in-use' ? GoogleAuthProvider.credentialFromError(e as never) : null;
    if (!known) throw e;
    await signInWithCredential(auth, known);
  }
}
/** Joining asks for no account: a guest gets an identity that this browser remembers. */
async function whoever(): Promise<string> { await auth.authStateReady(); return (auth.currentUser ?? (await signInAnonymously(auth)).user).uid; }

// ---- pieces to documents and back ----
/** An id that is safe as the name of a document in either database. */
const safe = (id: string) => encodeURIComponent(id).replace(/[.!'()*~_]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
/** Map items share sixteen documents a map, so that opening a room does not cost a read for every wall. */
const shareOf = (id: string) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return String(h % 16); };
/** Hexes and explored cells share one document for every 32 by 32 of them. */
const patchOf = (cell: string) => cell.split(',').map((n) => Math.floor(+n / 32)).join('_');

/** What to change in one document: whole fields, each by its path. A field without a value is taken out. */
interface Write { ref: DocumentReference; gone?: boolean; whole?: DocumentData; fields: Map<string, { path: string[]; value: unknown }> }
function writesFor(room: string, changes: Change[]): Write[] {
  const all = new Map<string, Write>();
  const at = (...path: string[]) => { const r = doc(db, 'rooms', room, ...path); let w = all.get(r.path); if (!w) all.set(r.path, (w = { ref: r, fields: new Map() })); return w; };
  const put = (w: Write, value: unknown, ...path: string[]) => w.fields.set(path.join('\n'), { path, value });
  for (const c of changes) switch (c.kind) {
    case 'state': put(at('state', c.at[0]), JSON.stringify(c.now ?? {}), 'json'); break;
    case 'map': {
      const w = at('maps', safe(c.at[0])), before = c.was?.image?.src, src = c.now?.image?.src;
      if (c.now) put(w, JSON.stringify({ ...c.now, image: c.now.image && { ...c.now.image, src: '' } }), 'json'); else w.gone = true;
      if (src !== before) { const p = at('pictures', safe(c.at[0])); if (src) { put(p, src, 'src'); put(p, c.at[0], 'map'); } else p.gone = true; }
      break;
    }
    case 'item': put(at('maps', safe(c.at[0]), 'items', shareOf(c.at[1])), c.now && JSON.stringify(c.now), 'items', c.at[1]); break;
    case 'hex': put(at('maps', safe(c.at[0]), 'ground', patchOf(c.at[1])), c.now, 'hexes', c.at[1]); break;
    case 'seen': put(at('maps', safe(c.at[0]), 'ground', patchOf(c.at[1])), c.now, 'seen', c.at[1]); break;
    case 'actor': {
      const w = at('actors', safe(c.at[0]));
      if (!c.now) w.gone = true;
      else if (!c.was) w.whole = c.now;
      else {
        // Only what is different, so that moving somebody and wounding them at the same moment both hold.
        const { fields: old, ...a } = c.was, { fields: now, ...b } = c.now;
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof typeof b>) if (!same(a[k], b[k])) put(w, b[k], k);
        for (const k of new Set([...Object.keys(old), ...Object.keys(now)])) if (old[k] !== now[k]) put(w, now[k], 'fields', k);
      }
      break;
    }
    case 'log': { const w = at('log', safe(c.at[0])); if (c.now) w.whole = { at: c.now.at, json: JSON.stringify(c.now) }; else w.gone = true; break; }
  }
  return [...all.values()];
}
const weigh = (w: Write) => (w.gone ? 100 : JSON.stringify(w.whole ?? [...w.fields.values()].map((f) => f.value ?? '')).length);
/** Sends the documents, as few times as the limits on one sending allow. */
async function write(writes: Write[]): Promise<void> {
  let batch = writeBatch(db), count = 0, size = 0; const sent: Promise<void>[] = [];
  for (const w of writes) {
    const weight = weigh(w);
    if (count && (count >= 400 || size + weight > 5_000_000)) { sent.push(batch.commit()); batch = writeBatch(db); count = 0; size = 0; }
    count++; size += weight;
    if (w.gone) { batch.delete(w.ref); continue; }
    if (w.whole) { batch.set(w.ref, w.whole); continue; }
    const data: DocumentData = {};
    for (const { path, value } of w.fields.values()) { let d = data; for (const k of path.slice(0, -1)) d = d[k] ??= {}; d[path[path.length - 1]!] = value === undefined ? deleteField() : value; }
    // Whole fields are named one by one: a plain merge would mix the old value into the new.
    batch.set(w.ref, data, { mergeFields: [...w.fields.values()].map((f) => new FieldPath(...f.path)) });
  }
  if (count) sent.push(batch.commit());
  await Promise.all(sent);
}

// What comes in is rebuilt piece by piece, just as a backup file is, so nothing in a room can break the page.
const parsed = (s: unknown): any => { try { return typeof s === 'string' ? JSON.parse(s) : undefined; } catch { return undefined; } };
const order = (v: any) => (Number.isFinite(v?.o) ? { o: v.o as number } : {});
function readState(name: StateName, j: any): State {
  const n = (v: unknown, or: number) => (Number.isFinite(v) ? (v as number) : or);
  switch (name) {
    case 'about': return { name: String(j.name ?? 'Room').slice(0, 200), made: n(j.made, 0), fields: readFields(j.fields), ...(typeof j.rules === 'string' ? { rules: j.rules } : {}) };
    case 'open': return { mapId: String(j.mapId ?? '') };
    // A timer's table may not have arrived yet, so it is taken at its word.
    case 'time': return { clock: Math.max(0, n(j.clock, 480)), timers: readTimers(j.timers, (Array.isArray(j.timers) ? j.timers : []).flatMap((t: any) => (typeof t?.table === 'string' ? [{ id: t.table, name: '', rows: [] }] : []))), ...(j.passing && typeof j.passing === 'object' ? { passing: passing(j.passing) } : {}) };
    case 'fight': { const fight = readFight(j.fight); return fight ? { fight } : {}; }
    case 'tables': return { tables: readTables(j.tables) };
    case 'setting': return { ...(j.creatures ? { creatures: creatures(j.creatures) } : {}), ...(Array.isArray(j.places) ? { places: j.places.map(place).filter((p: Place | null): p is Place => !!p) } : {}), ...(j.scales ? { scales: scales(j.scales) } : {}) };
  }
}
function readHead(j: any, src: string | undefined): MapHead | undefined {
  if (!j?.id) return undefined;
  const { items: _i, hexes: _h, fog: { seen: _s, ...fog }, ...head }: GameMap = readMap({ ...j, items: [], hexes: {}, image: j.image && src ? { ...j.image, src } : undefined }, String(j.id));
  return { ...head, fog, ...order(j) };
}
function readItem(json: unknown, id: string): Item | undefined { const j = parsed(json), i = j && item(j, id); return i ? { ...i, ...order(j) } : undefined; }
/** A token somebody removed while another was changing it leaves scraps behind, which are nobody. */
const readActor = (d: DocumentData | undefined): Actor | undefined => (d?.id && d.side && d.name ? { ...actor(d, String(d.id)), ...order(d) } : undefined);

export interface Person { id: string; name: string; referee: boolean }
export interface Table {
  /** Pieces that somebody else changed, or that came back as the room now has them. */
  changed(changes: Change[]): void;
  people(all: Person[]): void;
  /** Tokens other people are dragging, and where they hold them. */
  dragged(held: Record<string, Pt>): void;
  status(now: 'saved' | 'saving' | 'failed', why?: string): void;
}

export class Room {
  readonly referee: boolean;
  #stops: (() => void)[] = [];
  #maps = new Map<string, (() => void)[]>();
  #queue = new Map<string, Change>();
  #timer = 0;
  #since = 0;
  #sending = 0;
  #failed = false;
  #gone = false;
  #heads = new Map<string, any>();
  #pictures = new Map<string, string>();
  /** Pieces that arrived before the campaign was whole. */
  #early: Change[] | null = [];
  /** Maps still arriving, each with what has come of it so far. A map is handed over whole, so that nobody is taken to a part of one. */
  #coming = new Map<string, Change[]>();
  /** Which map is open, when word of it arrives before the map does. */
  #opening: Change | undefined;
  #waiting = 0;
  #whole!: () => void;
  #broke!: (e: Error) => void;

  private constructor(readonly id: string, private uid: string, gm: string, private table: Table) { this.referee = uid === gm; }

  /** Opens a room for a campaign and puts the campaign in it. */
  static async host(c: Campaign, name: string, table: Table): Promise<{ room: Room; doc: Campaign }> {
    if (!(await signedIn())) throw new Error('Sign in with Google to open a room.');
    const id = doc(collection(db, 'rooms')).id, uid = auth.currentUser!.uid;
    const writes = writesFor(id, changesIn(undefined, c));
    const large = writes.find((w) => weigh(w) > MOST); if (large) throw new Error(large.ref.path.includes('/pictures/') ? 'A map picture in this campaign is too large for a room.' : 'This campaign holds something too large for a room.');
    await setDoc(doc(db, 'rooms', id), { schemaVersion: ROOM_VERSION, gmUid: uid, name: c.name, made: Date.now() });
    await setDoc(doc(db, 'rooms', id, 'players', uid), { name, joined: Date.now() });
    // Which map is open goes last: a room without it is not ready to be joined.
    const ready = writes.filter((w) => w.ref.id === 'open'), rest = writes.filter((w) => w.ref.id !== 'open');
    await write(rest); await write(ready);
    return Room.join(id, name, table);
  }

  static async join(id: string, name: string, table: Table): Promise<{ room: Room; doc: Campaign }> {
    const uid = await whoever(), there = /^[\w-]{1,60}$/.test(id) ? (await getDoc(doc(db, 'rooms', id))).data() : undefined;
    if (!there) throw new Error('There is no room at that link.');
    if (there.schemaVersion !== ROOM_VERSION) throw new Error('That room was made by another version of this app and cannot be opened.');
    await setDoc(doc(db, 'rooms', id, 'players', uid), { name, joined: Date.now() });
    const room = new Room(id, uid, there.gmUid, table);
    try {
      const early = await room.#listen();
      const c = withChanges(emptyCampaign(id), early);
      if (!c.maps.length) throw new Error('That room is still being set up. Try again in a moment.');
      room.#early = null; room.#meet(name, there.gmUid);
      return { room, doc: c };
    } catch (e) { room.leave(); throw e; }
  }

  // ---- what comes in ----
  /** Listens to the whole room. Resolves with everything in it once all of it has arrived. */
  async #listen(): Promise<Change[]> {
    const all = new Promise<void>((ok, no) => { this.#whole = ok; this.#broke = no; });
    const path = (name: string) => collection(db, 'rooms', this.id, name);
    this.#hear(path('state'), (id, d) => { const j = parsed(d?.json); return j && STATES.includes(id as StateName) ? [{ kind: 'state', at: [id as StateName], now: readState(id as StateName, j) }] : []; });
    this.#hear(path('actors'), (id, d) => { const now = readActor(d); return [{ kind: 'actor', at: [now?.id ?? decodeURIComponent(id)], now }]; });
    this.#hear(query(path('log'), orderBy('at'), limitToLast(LOG)), (id, d) => { const at = decodeURIComponent(id), j = parsed(d?.json); return [{ kind: 'log', at: [at], now: j && entry(j, at) }]; });
    this.#hear(path('pictures'), (id, d) => { const map = decodeURIComponent(id); if (typeof d?.src === 'string') this.#pictures.set(map, d.src); else this.#pictures.delete(map); return this.#head(map); });
    this.#hear(path('maps'), (id, d) => {
      const map = decodeURIComponent(id), j = parsed(d?.json);
      if (!j) { this.#heads.delete(map); this.#coming.delete(map); for (const stop of this.#maps.get(map) ?? []) stop(); this.#maps.delete(map); return [{ kind: 'map', at: [map] }]; }
      this.#heads.set(map, j);
      if (!this.#maps.has(map)) { if (!this.#early) this.#coming.set(map, []); this.#lie(map); }
      return this.#head(map);
    });
    await all;
    return this.#early!;
  }
  #head(map: string): Change[] { const now = readHead(this.#heads.get(map), this.#pictures.get(map)); return now ? [{ kind: 'map', at: [map], now }] : []; }
  /** Listens to what lies on one map. */
  #lie(map: string) {
    const stops: (() => void)[] = []; this.#maps.set(map, stops);
    const path = (name: string) => collection(db, 'rooms', this.id, 'maps', safe(map), name);
    let parts = 2; const arrived = () => { if (--parts) return; const whole = this.#coming.get(map); if (whole && this.#coming.delete(map)) this.#tell([...whole, ...(this.#opening ? [this.#opening] : [])]); };
    /** Several things share a document, so what is new in it is found by looking at how it was. */
    const news = (field: string, tell: (id: string, v: unknown) => Change) => {
      const before = new Map<string, Record<string, unknown>>();
      return (id: string, d: DocumentData | undefined): Change[] => {
        const was = before.get(id) ?? {}, now: Record<string, unknown> = d?.[field] ?? {}; before.set(id, now);
        return [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((k) => !same(was[k], now[k])).map((k) => tell(k, now[k]));
      };
    };
    this.#hear(path('items'), news('items', (id, v) => ({ kind: 'item', at: [map, id], now: readItem(v, id) })), stops, arrived);
    const hexes = news('hexes', (cell, v) => ({ kind: 'hex', at: [map, cell], now: v ? readMap({ hexes: { [cell]: v } }, map).hexes[cell] : undefined }));
    const seen = news('seen', (cell, v) => ({ kind: 'seen', at: [map, cell], now: v ? 1 : undefined }));
    this.#hear(path('ground'), (id, d) => [...hexes(id, d), ...seen(id, d)], stops, arrived);
  }
  #hear(what: Query, read: (id: string, d: DocumentData | undefined) => Change[], stops = this.#stops, arrived?: () => void) {
    let first = true; this.#waiting++;
    stops.push(onSnapshot(what, (snap) => {
      const changes = snap.docChanges().flatMap((c) => read(c.doc.id, c.type === 'removed' ? undefined : c.doc.data()));
      if (this.#early) this.#early.push(...changes);
      else this.#tell(changes);
      if (first) { first = false; arrived?.(); if (!--this.#waiting) this.#whole(); }
    }, (e) => { this.#broke(e); if (!this.#early) this.#fail('The connection to the room was lost. Reload the page to join it again.'); }));
  }

  /** Hands over what came in, but for maps still arriving and word that one of those is open. */
  #tell(changes: Change[]) {
    const news = changes.filter((c) => {
      if (c.kind === 'state' && c.at[0] === 'open') { const id = c.now?.mapId ?? '', here = this.#heads.has(id) && !this.#coming.has(id); this.#opening = here ? undefined : c; if (!here) return false; }
      const coming = c.kind === 'map' || c.kind === 'item' || c.kind === 'hex' || c.kind === 'seen' ? this.#coming.get(c.at[0]) : undefined;
      if (coming) { coming.push(c); return false; }
      // What is about to be sent from here is newer than what comes in.
      return !this.#queue.has(keyOf(c));
    });
    if (news.length) this.table.changed(news);
  }

  // ---- what goes out ----
  /** Takes changes made here and sends them a moment later, so that a drag or a typed word is one sending. */
  send(changes: Change[]) {
    if (this.#gone || !changes.length) return;
    for (const c of changes) { const k = keyOf(c), before = this.#queue.get(k); this.#queue.set(k, before ? ({ ...c, was: before.was } as Change) : c); }
    const now = Date.now(); this.#since ||= now;
    clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => void this.flush(), Math.min(200, Math.max(0, this.#since + 1000 - now)));
    if (!this.#failed) this.table.status('saving');
  }
  async flush(): Promise<void> {
    clearTimeout(this.#timer); this.#since = 0;
    if (!this.#queue.size) return;
    const writes = writesFor(this.id, [...this.#queue.values()]); this.#queue.clear();
    const fit = writes.filter((w) => weigh(w) <= MOST);
    if (fit.length < writes.length) this.#fail('That is too large for a room, so the others will not see it. Undo it, or use a smaller one.');
    this.#sending++;
    try { await write(fit); } catch (e) { console.error(e); this.#fail('The room did not take that change. Reload the page to see the room as it is.'); }
    if (!--this.#sending && !this.#queue.size && !this.#failed) this.table.status('saved');
  }
  #fail(why: string) { if (this.#gone) return; this.#failed = true; this.table.status('failed', why); }

  // ---- who is here ----
  #meet(name: string, gm: string) {
    const mine = ref(live, `rooms/${this.id}/presence/${this.uid}`);
    this.#stops.push(
      // After a lost connection the server has struck us off, so we sign in again each time it is back.
      onValue(ref(live, '.info/connected'), (s) => { if (s.val()) void onDisconnect(mine).remove().then(() => { if (!this.#gone) return set(mine, { name }); }); }),
      onValue(ref(live, `rooms/${this.id}/presence`), (s) => this.table.people(Object.entries((s.val() ?? {}) as Record<string, { name?: unknown }>).map(([id, p]) => ({ id, name: String(p?.name ?? 'Somebody').slice(0, 60), referee: id === gm })).sort((a, b) => +b.referee - +a.referee || a.name.localeCompare(b.name)))),
      onValue(ref(live, `rooms/${this.id}/dragging`), (s) => {
        const held: Record<string, Pt> = {};
        for (const [id, d] of Object.entries((s.val() ?? {}) as Record<string, { by?: string; x?: number; y?: number }>)) if (d?.by !== this.uid && Number.isFinite(d?.x) && Number.isFinite(d?.y)) held[decodeURIComponent(id)] = [d.x!, d.y!];
        this.table.dragged(held);
      }),
    );
  }
  #held = ''; #dragAt = 0;
  /** Shows the others where a token is held. It only counts as moved when it is put down. */
  drag(actorId: string, at: Pt) {
    const now = Date.now(); if (this.#held === actorId && now - this.#dragAt < 60) return;
    const r = ref(live, `rooms/${this.id}/dragging/${safe(actorId)}`);
    if (this.#held !== actorId) void onDisconnect(r).remove();
    this.#held = actorId; this.#dragAt = now; void set(r, { by: this.uid, x: at[0], y: at[1] });
  }
  /** Lets go of the held token, once the others have where it landed so that it does not jump back for them. */
  async drop(at?: Pt) {
    const id = this.#held; if (!id) return;
    this.#held = '';
    const r = ref(live, `rooms/${this.id}/dragging/${safe(id)}`);
    if (at) { void set(r, { by: this.uid, x: at[0], y: at[1] }); await this.flush(); }
    if (this.#held !== id) await remove(r);
  }
  /** Sends what is left and stops listening. */
  leave() {
    if (this.#gone) return;
    void this.flush(); void this.drop(); this.#gone = true;
    for (const stop of [...this.#stops, ...[...this.#maps.values()].flat()]) stop();
    void remove(ref(live, `rooms/${this.id}/presence/${this.uid}`)).catch(() => {});
  }
}
