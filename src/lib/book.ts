// A setting's book and the table are two views of one campaign. This is what the book (setting_builder's
// tools/site_assets/referee.js) keeps in this browser, under one key for each setting, as the table reads and changes it: the
// clock and the party. cloud.ts hands the clock's two shapes to the book as well, for a campaign kept in a room.
import { dressed, fromSheet, withPatch, type Character } from './characters';
import { DAY, TURN, WATCH, type Campaign, type Passing, type Timer } from './model';
import { same } from './parts';

/** The time as a campaign keeps it, and a room with it. */
export type Time = Pick<Campaign, 'clock' | 'timers' | 'passing'>;
/** The time as the book keeps it: days from 1, watches and turns from 0, and the region by its code alone. */
export interface BookTime { day: number; time: { region: string; watch: number; turn: number; danger: number; weather: { n: number; until: number }; events: number; met: string; last: { title: string; text: string }; timers?: Timer[]; past?: string[] } | null }
interface Records extends BookTime { party: Character[] }

const START: Passing = { region: '', danger: 6, events: 0, met: '', weather: { n: 0, until: 0 }, last: { title: '', text: '' } };
const codeOf = (region: string | undefined, book: string) => (region?.startsWith(`${book}/`) ? region.slice(book.length + 1) : '');
/** The book's time from the campaign's. */
export function bookTime(t: Time, book: string): { day: number; time: NonNullable<BookTime['time']> } {
  const { region, ...how } = t.passing ?? START, m = t.clock % DAY;
  return { day: Math.floor(t.clock / DAY) + 1, time: { ...how, region: codeOf(region, book), watch: Math.floor(m / WATCH), turn: Math.floor((m % WATCH) / TURN), timers: t.timers, past: [] } };
}
/** The campaign's time from the book's. `was` is how the campaign last had it: what the book does not tell apart, the odd minutes and a region of another setting, stays as it was. */
export function sharedTime({ day, time }: BookTime, book: string, was?: Time): Time {
  const clock = (Math.max(1, day) - 1) * DAY + (time?.watch ?? 0) * WATCH + (time?.turn ?? 0) * TURN;
  const out: Time = { clock: was && Math.floor(was.clock / TURN) * TURN === clock ? was.clock : clock, timers: time?.timers ?? was?.timers ?? [] };
  if (time?.region) out.passing = { region: `${book}/${time.region}`, danger: time.danger, events: time.events, met: time.met as Passing['met'], weather: time.weather, last: time.last };
  else if (was?.passing && !codeOf(was.passing.region, book)) out.passing = was.passing;
  return out;
}

const keyOf = (book: string) => `referee:${book}`;
export const isBookKey = (key: string | null, book: string) => key === keyOf(book);
/** What the book keeps here, or undefined where it keeps nothing, or keeps its campaign in the cloud. */
export function readBook(book: string): Records | undefined {
  try {
    if (localStorage.getItem(`${keyOf(book)}:cloud`)) return undefined;
    const j = JSON.parse(localStorage.getItem(keyOf(book)) ?? 'null');
    return j && typeof j === 'object' ? { ...j, day: Number(j.day) >= 1 ? Math.floor(j.day) : 1, time: j.time && typeof j.time === 'object' ? j.time : null, party: (Array.isArray(j.party) ? j.party : []).filter((c: any) => c?.id && c.dice) } : undefined;
  } catch { return undefined; }
}
export const inCloud = (book: string) => { try { return !!localStorage.getItem(`${keyOf(book)}:cloud`); } catch { return false; } };

const timeOf = ({ clock, timers, passing }: Campaign): Time => ({ clock, timers, ...(passing ? { passing } : {}) });
/** The campaign as the book has it. The very same object when it says all of it already. */
export function fromBook(c: Campaign, book: string, kept = readBook(book)): Campaign {
  if (!kept) return c;
  const party = new Map(kept.party.map((x) => [x.id, x])), was = timeOf(c), time = sharedTime(kept, book, was);
  const actors = c.actors.map((a) => { const of = a.sheet ? party.get(a.sheet) : undefined, now = of ? dressed(a, of) : a; return same(a, now) ? a : now; });
  const moved = !same(was, time), changed = actors.some((a, i) => a !== c.actors[i]);
  return moved || changed ? { ...c, ...(moved ? { passing: undefined, ...time } : {}), actors: changed ? actors : c.actors } : c;
}
/** Writes in the book what a change at the table changed of the clock and the party. */
export function toBook(was: Campaign, now: Campaign, book: string, all = false): void {
  if (inCloud(book)) return;
  const kept = readBook(book) ?? { version: 1, day: 1, time: null, party: [] as Character[] }, before = new Map(was.actors.map((a) => [a.id, a]));
  let changed = false;
  for (const a of now.actors) {
    const at = kept.party.findIndex((c) => c.id === a.sheet), old = before.get(a.id); if (at < 0 || (old === a && !all)) continue;
    const patch = fromSheet(kept.party[at]!, all ? undefined : old, a);
    if (patch.length) { kept.party[at] = withPatch(kept.party[at]!, patch); changed = true; }
  }
  if (all || was.clock !== now.clock || was.timers !== now.timers || was.passing !== now.passing) { Object.assign(kept, bookTime(timeOf(now), book)); changed = true; }
  if (changed) try { localStorage.setItem(keyOf(book), JSON.stringify(kept)); } catch { /* the campaign itself still holds it */ }
}
/** What the book and a campaign do not say the same of, before they become one. */
export function differs(c: Campaign, book: string): string[] {
  const kept = readBook(book); if (!kept || (!kept.party.length && kept.day === 1 && !kept.time)) return [];
  const now = fromBook(c, book, kept);
  return [...(now.clock !== c.clock ? ['the clock'] : []), ...c.actors.flatMap((a, i) => (now.actors[i] !== a ? [a.name] : []))];
}
/** Puts what has changed in the book since into a step that undo goes back to, so that undo takes back only what was done here. */
export function carried<S extends Pick<Campaign, 'actors' | 'clock' | 'timers' | 'passing'>>(step: S, was: Campaign, now: Campaign): S {
  const old = new Map(was.actors.map((a) => [a.id, a])), news = new Map(now.actors.flatMap((a) => (old.get(a.id) && old.get(a.id) !== a ? [[a.id, a] as const] : [])));
  const time = was.clock !== now.clock || was.timers !== now.timers || was.passing !== now.passing ? timeOf(now) : undefined;
  if (!news.size && !time) return step;
  return { ...step, ...(time ? { passing: undefined, ...time } : {}), actors: step.actors.map((a) => {
    const to = news.get(a.id), from = old.get(a.id); if (!to || !from) return a;
    const fields = Object.fromEntries(Object.entries(to.fields).filter(([k, v]) => from.fields[k] !== v));
    return { ...a, name: from.name === to.name ? a.name : to.name, fields: { ...a.fields, ...fields }, down: from.down === to.down ? a.down : to.down };
  }) };
}
