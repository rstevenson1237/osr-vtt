// Files in and out: campaign backups, maps from other tools, and the journal as text.
import { app } from './store.svelte';
import { readBook, sharedTime } from './book';
import { isRegion } from './region';
import { bookCampaign } from './shelf';
import { readBackup } from './backup';
import { COLOURS, newCampaign, nextLetter, uid, type Actor } from './model';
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
/** Opens the campaign that a book links to with ?book=: the one this browser keeps of it, or a new one with the map its party is on. `maps` is where the book lists its maps. */
export async function openBook(book: string, title: string, maps: string) {
  history.replaceState(null, '', location.pathname);
  if (!/^[\w.-]{1,90}$/.test(book)) return;
  try {
    const kept = (await app.library()).find((s) => s.book === book);
    if (kept) { if (!(app.open && app.doc.id === kept.id)) await app.openSaved(kept.id); app.dialog = ''; app.listedAt(maps); }
    else app.begin(await bookCampaign(maps, title, sharedTime(readBook(book) ?? { day: 1, time: null }, book).passing));
    app.show('party');
  } catch (e) { app.say(e instanceof Error ? e.message : 'The table could not be opened.'); }
}
/** Opens a backup, or a map file from another tool. A map joins the open campaign with `add`, or else starts one. */
export async function takeFile(input: HTMLInputElement, add = false) {
  const f = input.files?.[0]; input.value = '';
  if (!f) return;
  try {
    const text = await f.text();
    let j: unknown; try { j = JSON.parse(text); } catch { throw new Error(add ? 'That file is not a map.' : 'That file is not an OSR VTT backup or a map.'); }
    if (isRegion(j)) throw new Error("That map belongs to a setting's book. Open the table from the book's Campaign Log, and every map of it is in the Maps menu.");
    if (isMapFile(j)) {
      const m = { ...openMap(j), id: uid(), locked: true };
      if (add) app.addMap(m); else app.begin(newCampaign(m.name, m, app.set.rules));
      app.say(`${m.name} is in, and locked.`, { label: 'Hide unexplored', run: () => app.editMap((x) => { x.fog.on = true; }) }); return;
    }
    if (isUvtt(j)) {
      const got = readUvtt(j, f.name.replace(/\.\w+$/, '').replace(/_/g, ' '));
      if (got.map.image) got.map.image.src = await packed(got.map.image.src).catch(() => { throw new Error('The picture inside that map file is damaged.'); });
      if (add && app.room && got.map.image) got.map.image.src = await fitted(got.map.image.src, ROOM_PICTURE);
      if (add) app.addMap(got.map); else app.begin(newCampaign(got.map.name, got.map, app.set.rules));
      arrived(got); return;
    }
    if (isSheetFile(j)) throw new Error("That file is a character. Characters live in the book: add it on its Party page, and it comes to the book's table by itself.");
    if (add) throw new Error('That file is not a map file or a Universal VTT map.');
    const c = readBackup(text);
    // Opening a backup never overwrites the copy already here: it comes in beside it.
    if ((await app.library()).some((s) => s.id === c.id)) { c.id = uid(); c.name = `${c.name} (from backup)`; }
    if (c.book?.id) await app.unbook(c.book.id);
    app.begin(c);
  } catch (e) { app.say(e instanceof Error ? e.message : 'That file could not be read.'); }
}
export function journalText(): string {
  return `# ${app.doc.name}\n\n` + app.doc.log.filter((e) => app.reads(e)).map((e) => `- **${app.clockText(e.clock)}** ${e.by && e.type !== 'time' ? `${e.by}: ` : ''}${app.words(e.title)}${e.text && e.type !== 'roll' ? `: ${app.words(e.text)}` : ''}`).join('\n') + '\n';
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
