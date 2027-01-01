// What the players may know of a map and of the campaign, besides what fog hides.
import type { Campaign, GameMap, Item, Key } from './model';
import { unfound } from '../map/paint';

/** Doors that look plain until the referee shows what is special about them. */
const MARKED = ['locked', 'trapped', 'oneway'];
/** Where a place and its mark show together: a town and open country, and any map that is not a book's. */
const paired = (m: GameMap) => !m.source || !!m.land;
/** The key whose place a mark stands for. */
export const keyFor = (m: GameMap, i: Item): Key | undefined => (i.of && paired(m) && (i.t === 'symbol' || i.t === 'text') ? m.items.find((k): k is Key => k.t === 'key' && k.n === i.of) : undefined);
/** Whether what a thing is, is kept from the players. The name of a room in a book's dungeon is, until it is shown. */
export function isHid(m: GameMap, i: Item): boolean {
  if (i.t === 'key') return i.hid ?? !paired(m);
  if (i.t === 'door' && MARKED.includes(i.kind)) return i.hid ?? true;
  const k = keyFor(m, i);
  return unfound(i) || (!!k && isHid(m, k));
}
/** Whether the referee can show a thing and hide it again. */
export const canHide = (i: Item): boolean => i.t === 'key' || i.t === 'symbol' || (i.t === 'door' && (i.kind === 'secret' || MARKED.includes(i.kind)));

const seen = new WeakMap<GameMap, GameMap>();
/** A map as the players may see it: without what is hidden on it, and with no location numbers where it is a book's. */
export function forPlayers(m: GameMap): GameMap {
  let got = seen.get(m); if (got) return got;
  const items = m.items.flatMap((i): Item[] => {
    if (i.over) return [i];
    if (i.t === 'door') return [MARKED.includes(i.kind) && isHid(m, i) ? { ...i, kind: 'door' } : i];
    if (isHid(m, i)) return [];
    if (i.t !== 'key' || !m.source) return [i];
    return i.name ? [{ ...i, n: '', note: '', who: undefined }] : [];
  });
  got = items.length === m.items.length && items.every((i, n) => i === m.items[n]) ? m : { ...m, items };
  seen.set(m, got); return got;
}
/** Words without the numbers of a book's locations, which tell a player that something is there. */
export function unnumbered(c: Campaign, text: string): string {
  const codes = [...new Set((c.places ?? []).map((p) => p.id.split('/').pop()!))].filter((x) => /^[\w-]+$/.test(x)); if (!codes.length) return text;
  const code = `(?:${codes.sort((a, b) => b.length - a.length).join('|')})\\.\\w+`;
  return text.replace(new RegExp(`\\s*\\(${code}(?:, ${code})*\\)|\\b${code}\\b\\s?`, 'g'), '');
}
/** Whether the party has been to a map, or the players made it. */
export const visited = (c: Campaign, m: GameMap) => !!m.been || !!m.players || (m.fog.on && Object.keys(m.fog.seen).length > 0) || c.actors.some((a) => a.side === 'party' && a.mapId === m.id);
