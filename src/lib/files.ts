// Files in and out: campaign backups, maps from other tools, and the journal as text.
import { app, booksOf } from './store.svelte';
import { isRegion, joinRegion, readRegion } from './region';
import { readBackup } from './backup';
import { COLOURS, newCampaign, newMap, nextLetter, uid, type Actor } from './model';
import { fitted, packed, ROOM_PICTURE } from './pictures';
import type { Seat } from './cloud';
import { isSheetFile, readSheet, tokenOf, type Sheet } from './sheets';
import { setRules, startFields } from './rules';
import { entranceOf, nearestFloor, standing } from './walk';
import { isMapFile, open as openMap } from '../map/file';
import { isUvtt, readUvtt, type Imported } from './uvtt';

export function download(name: string, data: Blob | string, type = 'application/json') {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const fileName = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'campaign';
export function backup() {
  // It would hold what the referee keeps from the players.
  if (!app.referee) return;
  app.markBackedUp();
  download(`${fileName(app.doc.name)}.osrvtt.json`, JSON.stringify(app.doc));
  app.say('Backup downloaded. Keep it somewhere safe.');
}
/** What came in, and the one thing to do next. */
function arrived({ map, walls, doors, lights }: Imported) {
  const count = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? '' : 's'}`] : []), got = [...count(walls, 'wall'), ...count(doors, 'door')].join(' and ') || 'no walls';
  app.say(`${map.name} is in, with ${got}.${lights ? ' Its lights are not used.' : ''}`, { label: 'Hide unexplored', run: () => app.editMap((m) => { m.fog.on = true; }) });
}
/** A region joins the open campaign with `add`. Otherwise it goes to the campaign that already holds its setting, or starts one. */
async function takeRegion(j: unknown, add = false) {
  const r = readRegion(j), books = booksOf(app.doc);
  if (add && app.shelf?.book === r.book) throw new Error('This table already has every map of its book. Pick one in the Maps menu.');
  if (!add && !(app.open && (books.includes(r.book) || (app.action && !books.length)))) {
    const kept = (await app.library()).find((s) => s.books?.includes(r.book));
    if (kept) await app.openSaved(kept.id);
    else { const c = newCampaign(r.title, r.maps[0]!, 'action'); c.maps = []; c.clock = 0; c.book = { id: r.book, brought: [] }; joinRegion(c, r); app.begin(c); bringParty(); app.openRegion(r); if (app.characters.length) app.bring(); app.say(`${r.name} is open in a new campaign.${app.map.fog.on ? ' Its rooms show as the party explores.' : ''}`); return; }
  }
  app.dialog = ''; app.openRegion(r);
}
/** Brings a region of the book that this table was set up from, and opens one of its maps. */
export async function takeFromShelf(file: string, map: string) {
  const shelf = app.shelf, got = await fetch(file).catch(() => null);
  try {
    if (!got?.ok) throw new Error('That map could not be fetched. Check the connection and try again.');
    const r = readRegion(await got.json()); if (app.shelf === shelf) app.openRegion(r, `${r.book}/${map}`);
  } catch (e) { app.say(e instanceof Error ? e.message : 'That map could not be opened.'); }
}
/** Goes back into the room that plays this region's setting, if that is where its referee last had it open. */
async function backToRoom(j: unknown) {
  const seen = isRegion(j) ? await app.roomWith(readRegion(j).book) : undefined;
  // Without the sign-in this browser would come in as a guest, so the map opens on this device instead.
  if (seen && (await (await import('./room')).signedIn())) await app.joinRoom(seen.id, app.myName || 'Referee');
}
/** Opens the region a setting's page links to with ?open=. Only a page of this same site is ever fetched. */
export async function openLinked(path: string) {
  history.replaceState(null, '', location.pathname);
  try {
    const url = new URL(path, location.href);
    if (url.origin !== location.origin) throw new Error('That link leads to another site, so it was not opened. Download the map file there and open it here.');
    const got = await fetch(url).catch(() => null);
    if (!got?.ok) throw new Error('The map that link leads to could not be fetched.');
    const j: unknown = await got.json().catch(() => null);
    await backToRoom(j); await takeRegion(j); if (isRegion(j)) meetBook(readRegion(j).book);
  } catch (e) { app.say(e instanceof Error ? e.message : 'That map could not be opened.'); }
}
/** Opens the campaign that a book's Party page links to with ?book=: the one that is one with it, one that has its maps, or a new one. */
export async function openBook(book: string, title: string) {
  history.replaceState(null, '', location.pathname);
  if (!/^[\w.-]{1,90}$/.test(book)) return;
  const all = await app.library(), kept = all.find((s) => s.book === book) ?? all.find((s) => s.books?.includes(book));
  if (kept) { if (!(app.open && app.doc.id === kept.id)) await app.openSaved(kept.id); app.dialog = ''; meetBook(book); } else app.begin({ ...newCampaign(title.slice(0, 200) || 'Untitled campaign', newMap('square', 'Level 1'), 'action'), clock: 0, book: { id: book, brought: [] } });
  if (app.book) app.show('party');
}
/** A campaign from before the two were one: it joins the book it was opened from. Where they say different things, its player is asked which is right. */
function meetBook(book: string) {
  if (app.room || !app.action || app.doc.book) return;
  if (app.differs(book).length) { app.asked = book; app.dialog = 'book'; } else app.join(book);
}
/** Opens a backup, or a map file from another tool. A map joins the open campaign with `add`, or else starts one. */
export async function takeFile(input: HTMLInputElement, add = false) {
  const f = input.files?.[0]; input.value = '';
  if (!f) return;
  try {
    const text = await f.text();
    let j: unknown; try { j = JSON.parse(text); } catch { throw new Error(add ? 'That file is not a map.' : 'That file is not an OSR VTT backup or a map.'); }
    if (isRegion(j)) { await takeRegion(j, add); return; }
    if (isMapFile(j)) {
      const m = { ...openMap(j), id: uid() };
      if (add) app.addMap(m); else app.begin(newCampaign(m.name, m, app.set.rules));
      app.say(`${m.name} is in.`, { label: 'Hide unexplored', run: () => app.editMap((x) => { x.fog.on = true; }) }); return;
    }
    if (isUvtt(j)) {
      const got = readUvtt(j, f.name.replace(/\.\w+$/, '').replace(/_/g, ' '));
      if (got.map.image) got.map.image.src = await packed(got.map.image.src).catch(() => { throw new Error('The picture inside that map file is damaged.'); });
      if (add && app.room && got.map.image) got.map.image.src = await fitted(got.map.image.src, ROOM_PICTURE);
      if (add) app.addMap(got.map); else app.begin(newCampaign(got.map.name, got.map, app.set.rules));
      arrived(got); return;
    }
    if (!add && isSheetFile(j)) {
      const s = readSheet((j as any).character);
      if (!s) throw new Error('That character could not be read.');
      if (!app.open) throw new Error('That file is a character. Start a campaign first, then bring it in from the Party page.');
      app.dialog = ''; takeSheets([s]); return;
    }
    if (add) throw new Error('That file is not a map file, a region from a setting or a Universal VTT map.');
    const c = readBackup(text);
    // Opening a backup never overwrites the copy already here: it comes in beside it.
    if ((await app.library()).some((s) => s.id === c.id)) { c.id = uid(); c.name = `${c.name} (from backup)`; }
    app.begin(c);
  } catch (e) { app.say(e instanceof Error ? e.message : 'That file could not be read.'); }
}
export function journalText(): string {
  return `# ${app.doc.name}\n\n` + app.doc.log.filter((e) => app.reads(e)).map((e) => `- **${app.clockText(e.clock)}** ${e.by && e.type !== 'time' ? `${e.by}: ` : ''}${e.title}${e.text && e.type !== 'roll' ? `: ${e.text}` : ''}`).join('\n') + '\n';
}

/** Characters from the Party page come in as tokens, or bring the tokens they already have up to date. */
export function takeSheets(sheets: Sheet[]) {
  if (!sheets.length) return;
  if (!app.action) {
    app.say('These sheets use Action Dice, and this campaign does not.', { label: 'Change the rules and bring them in', run: () => { app.edit((d) => setRules(d, 'action'), 'sheets'); takeSheets(sheets); } });
    return;
  }
  const letters = app.doc.actors.map((a) => a.letter), made: Actor[] = [], again: string[] = [], shared = new Set(app.characters.map((c) => c.id));
  app.edit((d) => {
    for (const s of sheets) {
      const old = tokenOf(d.actors, s);
      if (old) { old.name = s.name; Object.assign(old.fields, s.fields); again.push(s.name); continue; }
      const first = s.name[0]!.toUpperCase(), letter = letters.includes(first) ? nextLetter(letters) : first; letters.push(letter);
      const color = COLOURS.slice(1).find((c) => ![...d.actors, ...made].some((a) => a.color === c)) ?? COLOURS[1]!;
      made.push({ id: shared.has(s.ref) ? `c-${s.ref}` : uid(), name: s.name, letter, color, side: 'party', fields: { ...startFields(d.fields, 'party'), ...s.fields }, note: s.note, x: 0, y: 0, ...(s.ref ? { sheet: s.ref } : {}) });
    }
    d.actors.push(...made);
  }, 'sheets');
  if (made.length) {
    const lead = app.here.find((a) => a.side === 'party'), v = app.view, map = app.table, from = nearestFloor(map, lead ? [lead.x, lead.y] : map === app.map ? [(app.size.w / 2 - v.x) / v.k, (app.size.h / 2 - v.y) / v.k] : entranceOf(map));
    const spots = standing(map, from, made.length, app.here.map((a) => [a.x, a.y] as [number, number]));
    made.forEach((a, i) => app.place(a.id, spots[i] ?? from, undefined, 'sheets', true));
  }
  app.endGroup();
  app.say([made.length ? `${made.map((a) => a.name).join(', ')} came in.` : '', again.length ? `${again.join(', ')} brought up to date with the sheet.` : ''].filter(Boolean).join(' '), { label: 'Undo', run: () => app.undo() });
}
/** A character of the room as a sheet to bring in. Its gear and features stay on the sheet, which its player has open. */
export const sheetOf = (c: Seat): Sheet | null => { const s = readSheet(c.character); return s && { ...s, note: '' }; };
/** The party of a room made from a book is at the table from the start. A token taken off it later stays off. */
export function bringParty() {
  const fresh = app.characters.filter((c) => !c.brought), ids = fresh.map((c) => c.id).filter((id) => !bringing.has(id));
  if (!ids.length || !(app.room ? app.room.referee : app.book) || !app.action) return;
  for (const id of ids) bringing.add(id);
  takeSheets(fresh.filter((c) => ids.includes(c.id) && !app.doc.actors.some((a) => a.sheet === c.id)).flatMap((c) => sheetOf(c) ?? []));
  app.brought(ids); if (!app.room) bringing.clear();
}
const bringing = new Set<string>();
export async function takeSheetFiles(input: HTMLInputElement) {
  const files = [...(input.files ?? [])], got: Sheet[] = []; input.value = '';
  for (const f of files) {
    let s: Sheet | null = null;
    try { const j = JSON.parse(await f.text()); s = isSheetFile(j) ? readSheet(j.character) : null; } catch { /* said below */ }
    if (!s) { app.say(`${f.name} is not a character from the Party page.`); return; }
    got.push(s);
  }
  takeSheets(got);
}
