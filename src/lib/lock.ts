// A map from a setting's book stays as the book draws it, for the referee too, and so does any other map while it is locked. A finished map file comes in
// locked, and the referee can unlock it. What people draw or write on a locked map lies on top, marked `over`.
import { same } from './parts';
import type { GameMap, Item } from './model';

export const isLocked = (m: GameMap) => !!m.source || !!m.locked;
/** Whether a thing on a map may be moved, changed or deleted. */
export const isFree = (m: GameMap, i: Item) => !isLocked(m) || !!i.over;
/** What can be laid on top. */
export const NOTES = ['pen', 'text', 'symbol'];

/** What play changes in what was drawn: doors open and shut, and the referee writes at a key, says where it leads, and shows things to the players. */
function played(was: Item, now: Item, referee: boolean): Item {
  const out = structuredClone(was) as Item;
  if (out.t === 'door' && now.t === 'door') { if (now.open === undefined) delete out.open; else out.open = now.open; }
  if (out.t === 'key' && now.t === 'key' && referee) { out.note = now.note; if (now.link) out.link = now.link; else delete out.link; }
  if ((out.t === 'key' || out.t === 'door' || out.t === 'symbol') && out.t === now.t && referee && now.hid !== undefined) out.hid = now.hid;
  return same(was, out) ? was : out;
}
/** A locked map after a change to it: the drawing as it was, with play, exploring and what was laid on top taken from the change. */
export function kept(was: GameMap, now: GameMap, referee: boolean): GameMap {
  const after = new Map(now.items.map((i) => [i.id, i])), book = was.items.filter((i) => !i.over), own = new Set(book.map((i) => i.id));
  const items = [...book.map((i) => { const x = after.get(i.id); return x && x !== i ? played(i, x, referee) : i; }), ...now.items.filter((i) => !own.has(i.id) && NOTES.includes(i.t)).map((i) => (i.over ? i : { ...i, over: true as const }))];
  const still = items.length === was.items.length && items.every((i, n) => i === was.items[n]);
  return still && same(was.fog, now.fog) ? was : { ...was, items: still ? was.items : items, fog: now.fog };
}
