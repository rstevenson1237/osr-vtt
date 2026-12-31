// What the players may know of a map and of the campaign, besides what fog hides.
import type { Campaign, GameMap } from './model';

const seen = new WeakMap<GameMap, GameMap>();
/** A map without the places the referee has yet to show, and without their marks. */
export function forPlayers(m: GameMap): GameMap {
  let got = seen.get(m); if (got) return got;
  const kept = new Set(m.items.flatMap((i) => (i.t === 'key' && i.hid ? [i.n] : [])));
  got = kept.size ? { ...m, items: m.items.filter((i) => !(i.t === 'key' && i.hid) && !(i.of && kept.has(i.of) && (i.t === 'symbol' || i.t === 'text'))) } : m;
  seen.set(m, got); return got;
}
/** Whether the party has been to a map, or the players made it. */
export const visited = (c: Campaign, m: GameMap) => !!m.been || !!m.players || (m.fog.on && Object.keys(m.fog.seen).length > 0) || c.actors.some((a) => a.side === 'party' && a.mapId === m.id);
