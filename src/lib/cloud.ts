// Firebase, for everybody who uses it: who you are, the rooms there are and the characters in them. room.ts adds the table to a
// room. setting_builder keeps a copy of this file, built by `npm run build:cloud`, for its character sheets, so what is
// exported here is what its tools/site_assets/referee.js calls: a change to either is a change to both.
import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import {
  connectAuthEmulator, getAuth, GoogleAuthProvider, linkWithPopup, signInAnonymously, signInWithCredential, signInWithPopup,
} from 'firebase/auth';
import {
  collection, connectFirestoreEmulator, deleteField, doc, FieldPath, getDoc, getDocs, initializeFirestore, onSnapshot, query, setDoc, updateDoc, where, writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import qrcode from 'qrcode-generator';
import { bookTime, sharedTime, type Time } from './book';
import { fromToken, patchOf, withPatch, type Character, type Patch } from './characters';
import { DAY } from './model';
import { myName, sawRoom, setMyName } from './seen';

/** The shape of what is stored. Rooms of the old OSR VTT have higher numbers and are not opened. */
export const ROOM_VERSION = 1;
export const EMULATED = import.meta.env.VITE_EMULATORS === 'true';

// These name the project and are public by design. What anybody may do is decided by firebase/*.rules.
export const firebase = initializeApp(EMULATED ? { apiKey: 'demo', projectId: 'demo-osr-vtt', databaseURL: 'http://127.0.0.1:9000?ns=demo-osr-vtt' } : {
  apiKey: 'AIzaSyBzjpoSvZOyE6TBWolw1_ALJONywbdFmVk', authDomain: 'osr-vtt.firebaseapp.com', projectId: 'osr-vtt',
  databaseURL: 'https://osr-vtt-default-rtdb.firebaseio.com', appId: '1:35729552253:web:2ecd8751fc8b975d9fd214',
});
if (!EMULATED) initializeAppCheck(firebase, { provider: new ReCaptchaV3Provider('6LfQW28tAAAAAKr21dnaSEAtYB6NKISuzhepNPJM'), isTokenAutoRefreshEnabled: true });
const auth = getAuth(firebase);
export const db = initializeFirestore(firebase, { ignoreUndefinedProperties: true });
if (EMULATED) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8080); }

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
export async function whoever(): Promise<string> { await auth.authStateReady(); return (auth.currentUser ?? (await signInAnonymously(auth)).user).uid; }

// ---- rooms ----
export interface RoomInfo { gm: string; name: string; made: number; book?: string;
  /** The book has set up a table here, and lists its maps at this address on its own site. Without it a room made from a book holds the characters alone. */
  table?: string }
/** An id that is safe as the name of a document in either database. */
export const safe = (id: string) => encodeURIComponent(id).replace(/[.!'()*~_]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
/** Makes a room with nobody in it but its referee, and answers its id. */
export async function makeRoom(name: string, as: string, book?: string): Promise<string> {
  if (!(await signedIn())) throw new Error('Sign in with Google to open a room.');
  const id = doc(collection(db, 'rooms')).id, uid = auth.currentUser!.uid;
  await setDoc(doc(db, 'rooms', id), { schemaVersion: ROOM_VERSION, gmUid: uid, name, made: Date.now(), book });
  await setDoc(doc(db, 'rooms', id, 'players', uid), { name: as, joined: Date.now() });
  return id;
}
/** Comes into a room, as somebody with a name. Its referee is known there already, and with `known` is not written down again. */
export async function enterRoom(id: string, as: string, known = false): Promise<{ uid: string; info: RoomInfo }> {
  const uid = await whoever(), there = /^[\w-]{1,60}$/.test(id) ? (await getDoc(doc(db, 'rooms', id))).data() : undefined;
  if (!there) throw new Error('There is no room at that link.');
  if (there.schemaVersion !== ROOM_VERSION) throw new Error('That room was made by another version of this app and cannot be opened.');
  if (!known || there.gmUid !== uid) await setDoc(doc(db, 'rooms', id, 'players', uid), { name: as, joined: Date.now() });
  return { uid, info: { gm: String(there.gmUid), name: String(there.name ?? 'Room'), made: Number(there.made) || 0, ...(typeof there.book === 'string' ? { book: there.book } : {}), ...(typeof there.table === 'string' ? { table: there.table } : {}) } };
}
/** Sets up the table of a room made from a book, with the address of the book's list of maps, or without one takes it away. What is on it stays. */
export async function setTable(id: string, maps = ''): Promise<void> { await updateDoc(doc(db, 'rooms', id), { table: maps || deleteField() }); }
/** The rooms the signed-in referee has made, the latest first. */
export async function myRooms(): Promise<{ id: string; name: string; made: number; book?: string }[]> {
  if (!(await signedIn())) return [];
  const all = await getDocs(query(collection(db, 'rooms'), where('gmUid', '==', auth.currentUser!.uid)));
  return all.docs.filter((d) => d.data().schemaVersion === ROOM_VERSION).map((d) => ({ id: d.id, name: String(d.data().name ?? 'Room'), made: Number(d.data().made) || 0, book: d.data().book as string | undefined })).sort((a, b) => b.made - a.made);
}
/** Deletes a room of one's own, with its maps, its characters and all else in it. */
export async function deleteRoom(id: string): Promise<void> {
  const uid = await whoever(), at = (...path: string[]) => collection(db, 'rooms', id, ...path), refs = async (...path: string[]) => (await getDocs(at(...path))).docs.map((d) => d.ref);
  const wipe = async (all: DocumentReference[]) => { for (let i = 0; i < all.length; i += 400) { const b = writeBatch(db); for (const r of all.slice(i, i + 400)) b.delete(r); await b.commit(); } };
  const maps = await refs('maps'), lying = (await Promise.all(maps.flatMap((m) => [refs('maps', m.id, 'items'), refs('maps', m.id, 'ground')]))).flat();
  const rest = (await Promise.all(['state', 'actors', 'log', 'pictures'].map((n) => refs(n)))).flat(), people = await refs('players');
  // Only a room's referee may delete these, and it takes the room to say who that is.
  await wipe([...(await refs('characters')), ...(await refs('records')), ...people.filter((p) => p.id !== uid)]);
  await wipe([doc(db, 'rooms', id)]);
  await wipe([...lying, ...maps, ...rest]); await wipe(people.filter((p) => p.id === uid));
}

// ---- characters ----
/** A character in a room, and who plays it. `brought` says that the table has had a token of it. */
export interface Seat { id: string; owner: string; player: string; brought: boolean; character: Character }
export const charactersOf = (room: string) => collection(db, 'rooms', room, 'characters');
export function readSeat(id: string, d: Record<string, any>): Seat | undefined {
  const c = d.c; if (!c || typeof c !== 'object' || !c.dice) return undefined;
  return { id: decodeURIComponent(id), owner: String(d.owner ?? ''), player: String(d.player ?? '').slice(0, 60), brought: d.brought === true, character: { ...c, id: decodeURIComponent(id) } };
}
/** Changes some of a character, so that two people can change different things in it at once. */
export async function patchCharacter(room: string, id: string, patch: Patch): Promise<void> {
  if (!patch.length) return;
  const [first, ...rest] = patch.map(({ path, value }) => [new FieldPath('c', ...path), value === undefined ? deleteField() : value] as const);
  await updateDoc(doc(charactersOf(room), safe(id)), first![0], first![1], ...rest.flat());
}
export async function markBrought(room: string, ids: string[]): Promise<void> { await Promise.all(ids.map((id) => updateDoc(doc(charactersOf(room), safe(id)), { brought: true }))); }

// ---- the referee's records ----
/** What the book keeps for its referee: notes, treasure and the like, each kind a document and everything in it by its id. */
export type Records = Record<string, Record<string, unknown>>;
const recordsIn = (room: string) => collection(db, 'rooms', room, 'records'), timeIn = (room: string) => doc(db, 'rooms', room, 'state', 'time');
function readTime(d: Record<string, any> | undefined): Time | undefined {
  try { const j = JSON.parse(d?.json); return Number.isFinite(j?.clock) ? { clock: Math.max(0, j.clock), timers: Array.isArray(j.timers) ? j.timers : [], ...(j.passing ? { passing: j.passing } : {}) } : undefined; } catch { return undefined; }
}
const readRecords = (docs: { id: string; data(): Record<string, any> }[]): Records => Object.fromEntries(docs.map((d) => [d.id, d.data().v ?? {}]));

/** All that the book has in a room. The records are the referee's, and so is the clock: a player hears what day it is. */
export interface Kept { seats: Seat[]; time?: Time; day?: number; records?: Records;
  /** Whether a table is set up here. */
  table?: boolean }
export interface Sends { characters?: { was?: Character; now?: Character }[]; time?: Time; records?: Patch }
export interface Hears {
  /** Everything there is, once it has all arrived and again when some of it changes. `settled` says that none of it is still on its way out from here. */
  changed(all: Kept, settled: boolean): void;
  status(now: 'saved' | 'saving' | 'failed', why?: string): void;
  closed(): void;
}
/** A room as the book needs it: the characters, and for the referee the clock and the records. The room without its table. */
export class Party {
  readonly referee: boolean;
  #stops: (() => void)[] = [];
  #sending = 0;
  #failed = false;
  #kept: Kept = { seats: [] };
  private constructor(readonly id: string, readonly uid: string, readonly info: RoomInfo, private as: string, private hears: Hears) { this.referee = uid === info.gm; }

  static async open(id: string, as: string, hears: Hears): Promise<Party> {
    const { uid, info } = await enterRoom(id, as, true), p = new Party(id, uid, info, as, hears); p.#kept.table = !!info.table;
    setMyName(as); sawRoom({ id, name: info.name, referee: p.referee });
    const lost = () => p.#fail('The connection to the cloud was lost. Reload the page.');
    const waiting = new Set(p.referee ? ['seats', 'time', 'records'] : ['seats']), out = new Set<string>();
    const heard = <K extends keyof Kept>(part: K, now: Kept[K], { hasPendingWrites, fromCache }: { hasPendingWrites: boolean; fromCache: boolean }) => {
      p.#kept = { ...p.#kept, [part]: now }; waiting.delete(part);
      if (hasPendingWrites || fromCache) out.add(part); else out.delete(part);
      if (!waiting.size) hears.changed(p.#kept, !out.size);
    };
    p.#stops.push(
      onSnapshot(charactersOf(id), { includeMetadataChanges: true }, (s) => heard('seats', s.docs.flatMap((d) => readSeat(d.id, d.data()) ?? []), s.metadata), lost),
      ...(p.referee ? [
        onSnapshot(timeIn(id), { includeMetadataChanges: true }, (s) => heard('time', readTime(s.data()), s.metadata), lost),
        onSnapshot(recordsIn(id), { includeMetadataChanges: true }, (s) => heard('records', readRecords(s.docs), s.metadata), lost),
      ] : [onSnapshot(timeIn(id), (s) => { const t = readTime(s.data()); if (t) heard('day', Math.floor(t.clock / DAY) + 1, s.metadata); }, lost)]),
      onSnapshot(doc(db, 'rooms', id), (s) => { if (!s.exists()) { if (!s.metadata.fromCache) { p.leave(); hears.closed(); } return; } const table = typeof s.data().table === 'string'; if (table !== p.#kept.table) { p.#kept = { ...p.#kept, table }; if (!waiting.size) hears.changed(p.#kept, !out.size); } }, lost),
    );
    return p;
  }
  #fail(why: string) { if (!this.#failed && this.#stops.length) { this.#failed = true; this.hears.status('failed', why); } }
  async #send(what: Promise<unknown>[]) {
    this.#sending++; if (!this.#failed) this.hears.status('saving');
    try { await Promise.all(what); } catch (e) { console.error(e); this.#fail('The cloud did not take that change. Reload the page to see the campaign as it is.'); }
    if (!--this.#sending && !this.#failed) this.hears.status('saved');
  }
  /** Sends what has changed: characters as they were and as they are, the time, and what is different in the records. A new character belongs to the player who made it. */
  send({ characters = [], time, records = [] }: Sends): Promise<void> {
    const kinds = new Map<string, Patch>(); for (const p of records) kinds.set(p.path[0]!, [...(kinds.get(p.path[0]!) ?? []), { ...p, path: ['v', ...p.path.slice(1)] }]);
    return this.#send([...(time ? [setDoc(timeIn(this.id), { json: JSON.stringify(time) })] : []), ...[...kinds].map(([kind, patch]) => {
      const data: Record<string, any> = {};
      for (const { path, value } of patch) { let at = data; for (const k of path.slice(0, -1)) at = at[k] ??= {}; at[path[path.length - 1]!] = value === undefined ? deleteField() : value; }
      // Whole fields are named one by one, so that two devices can change different things in it at once.
      return setDoc(doc(recordsIn(this.id), kind), data, { mergeFields: patch.map((p) => new FieldPath(...p.path)) });
    }), ...characters.map(({ was, now }) => {
      const id = (now ?? was)!.id, at = doc(charactersOf(this.id), safe(id));
      if (!now) return deleteDocument(at);
      if (was) return patchCharacter(this.id, id, patchOf(was, now));
      return setDoc(at, { owner: this.referee ? '' : this.uid, player: this.referee ? '' : this.as, brought: false, c: now });
    })]);
  }
  /** Takes a character nobody plays. */
  claim(id: string): Promise<void> { return this.#send([updateDoc(doc(charactersOf(this.id), safe(id)), { owner: this.uid, player: this.as })]); }
  /** Frees a character, for its player or another to pick again. */
  release(id: string): Promise<void> { return this.#send([updateDoc(doc(charactersOf(this.id), safe(id)), { owner: '', player: '' })]); }
  /** Sets up the table here, or takes it away: see setTable. */
  setTable(maps: string): Promise<void> { return this.#send([setTable(this.id, maps)]); }
  leave() { for (const stop of this.#stops) stop(); this.#stops = []; }
}
const deleteDocument = async (at: DocumentReference) => { const b = writeBatch(db); b.delete(at); await b.commit(); };

/** The characters a room has, and those of this party that it says otherwise of, on a sheet or on a token copied from one: each as the room has it. With them come its clock and records. */
export async function differing(room: string, party: Character[]): Promise<{ inRoom: Character[]; differ: Character[]; time?: Time; records: Records }> {
  const seats = new Map((await getDocs(charactersOf(room))).docs.flatMap((d) => { const s = readSeat(d.id, d.data()); return s ? [[s.id, s.character] as const] : []; }));
  const tokens = new Map((await getDocs(collection(db, 'rooms', room, 'actors'))).docs.flatMap((d) => { const a = d.data(); return typeof a.sheet === 'string' ? [[a.sheet, a] as const] : []; }));
  const differ = party.flatMap((c) => {
    const there = seats.get(c.id), token = tokens.get(c.id);
    const theirs = there ?? (token ? withPatch(c, fromToken(c, String(token.name ?? ''), token.fields ?? {})) : undefined);
    return theirs && patchOf(c, theirs).length ? [theirs] : [];
  });
  return { inRoom: [...seats.values()], differ, time: readTime((await getDoc(timeIn(room))).data()), records: readRecords((await getDocs(recordsIn(room))).docs) };
}

/** A picture of a link for a phone's camera to read. */
export function qr(text: string): string { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ scalable: true, margin: 4 }); }
export { bookTime, myName, patchOf, sharedTime, withPatch };
