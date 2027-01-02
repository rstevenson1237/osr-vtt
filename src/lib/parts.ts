// A campaign in pieces. A room keeps every token, map item and hex by itself, so that two people can change different things
// at once. This works out which pieces a change touched, and puts pieces that arrive back into the campaign.
import { newCampaign, newMap, type Actor, type Campaign, type Entry, type GameMap, type Hex, type Item } from './model';

/** What is kept whole: each of these is one piece. */
const STATE = {
  about: ['name', 'rules', 'fields', 'made'],
  open: ['mapId'],
  time: ['clock', 'timers', 'passing'],
  fight: ['fight'],
  tables: ['tables'],
  setting: ['creatures', 'places', 'scales'],
  display: ['gridless', 'plain'],
} as const satisfies Record<string, readonly (keyof Campaign)[]>;
export type StateName = keyof typeof STATE;
export const STATES = Object.keys(STATE) as StateName[];
export type State = Partial<Pick<Campaign, (typeof STATE)[StateName][number]>>;
/** A map without what lies on it. */
export type MapHead = Omit<GameMap, 'items' | 'hexes' | 'fog'> & { fog: Omit<GameMap['fog'], 'seen'> };

type Piece<K extends string, At extends string[], T> = { kind: K; at: At; was?: T; now?: T };
/** One piece before and after. Without `was` it is new, and without `now` it is gone. */
export type Change =
  | Piece<'state', [StateName], State>
  | Piece<'map', [map: string], MapHead>
  | Piece<'item', [map: string, id: string], Item>
  | Piece<'hex', [map: string, cell: string], Hex>
  | Piece<'seen', [map: string, cell: string], 1>
  | Piece<'actor', [id: string], Actor>
  | Piece<'log', [id: string], Entry>;
export const keyOf = (c: Change) => [c.kind, ...c.at].join('/');

/** Whether two pieces say the same. The order of their fields and fields left undefined do not count. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => same(x, (b as unknown[])[i]));
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => same(x[k], y[k]));
}

const stateOf = (c: Campaign, name: StateName) => Object.fromEntries(STATE[name].filter((k) => c[k] !== undefined).map((k) => [k, c[k]])) as State;
function headOf({ items: _items, hexes: _hexes, fog: { seen: _seen, ...fog }, ...head }: GameMap): MapHead { return { ...head, fog }; }

const inPlace = (a: { id: string; o?: number }, b: { id: string; o?: number }) => (a.o ?? 0) - (b.o ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** Gives everything a number that keeps the list in the order it is in. What has a fitting number keeps it. */
function numbered<T extends { id: string; o?: number }>(list: T[]): T[] {
  let before: T | undefined, changed = false;
  const out = list.map((x, i) => {
    if (x.o === undefined || (before && inPlace(before, x) >= 0)) {
      const low = before?.o ?? 0, next = list.slice(i + 1).find((y) => y.o !== undefined && (!before || y.o > low))?.o;
      x = { ...x, o: next === undefined ? Math.floor(low) + 1 : before ? (low + next) / 2 : next - 1 }; changed = true;
    }
    return (before = x);
  });
  return changed ? out : list;
}
/** The campaign with its maps, items and actors numbered, ready to be taken apart. */
export function ordered(c: Campaign): Campaign {
  const maps = numbered(c.maps.map((m) => { const items = numbered(m.items); return items === m.items ? m : { ...m, items }; })), actors = numbered(c.actors);
  return { ...c, maps: maps.some((m, i) => m !== c.maps[i]) ? maps : c.maps, actors };
}

const byId = <T extends { id: string }>(list: T[] | undefined) => new Map(list?.map((x) => [x.id, x]));
/** Every id or cell that differs between two lists. Untouched things are the same object, so most are passed over at a glance. */
function* differing<T>(was: Map<string, T>, now: Map<string, T>): Generator<[string, T | undefined, T | undefined]> {
  for (const [id, x] of now) if (!same(was.get(id), x)) yield [id, was.get(id), x];
  for (const [id, x] of was) if (!now.has(id)) yield [id, x, undefined];
}
/** Which pieces changed from one state of a campaign to the next. Without `was`, all of them. */
export function changesIn(was: Campaign | undefined, now: Campaign): Change[] {
  const out: Change[] = [];
  for (const name of STATES) {
    if (was && STATE[name].every((k) => was[k] === now[k])) continue;
    const a = was && stateOf(was, name), b = stateOf(now, name);
    if (!same(a, b)) out.push({ kind: 'state', at: [name], was: a, now: b });
  }
  if (was?.maps !== now.maps) {
    const old = byId(was?.maps), maps = byId(now.maps);
    for (const id of new Set([...old.keys(), ...maps.keys()])) {
      const a = old.get(id), b = maps.get(id);
      if (a === b) continue;
      const x = a && headOf(a), y = b && headOf(b);
      if (!same(x, y)) out.push({ kind: 'map', at: [id], was: x, now: y });
      if (a?.items !== b?.items) for (const [i, p, q] of differing(byId(a?.items), byId(b?.items))) out.push({ kind: 'item', at: [id, i], was: p, now: q });
      if (a?.hexes !== b?.hexes) for (const [i, p, q] of differing(new Map(Object.entries(a?.hexes ?? {})), new Map(Object.entries(b?.hexes ?? {})))) out.push({ kind: 'hex', at: [id, i], was: p, now: q });
      if (a?.fog.seen !== b?.fog.seen) for (const [i, p, q] of differing(new Map(Object.entries(a?.fog.seen ?? {})), new Map(Object.entries(b?.fog.seen ?? {})))) out.push({ kind: 'seen', at: [id, i], was: p, now: q });
    }
  }
  if (was?.actors !== now.actors) for (const [id, a, b] of differing(byId(was?.actors), byId(now.actors))) out.push({ kind: 'actor', at: [id], was: a, now: b });
  if (was?.log !== now.log) for (const [id, a, b] of differing(byId(was?.log), byId(now.log))) out.push({ kind: 'log', at: [id], was: a, now: b });
  return out;
}

type News<T> = Map<string, T | undefined>;
/** A list with some of its things replaced, added or gone. The very same list when nothing in it is different. */
function listWith<T extends { id: string }>(list: T[], news: News<T> | undefined, order: (a: T, b: T) => number): T[] {
  if (!news) return list;
  const left = new Map(news); let changed = false;
  const out = list.flatMap((x) => {
    if (!left.has(x.id)) return [x];
    const y = left.get(x.id); left.delete(x.id);
    if (same(x, y)) return [x];
    changed = true; return y ? [y] : [];
  });
  for (const y of left.values()) if (y) { out.push(y); changed = true; }
  return changed ? out.sort(order) : list;
}
function cellsWith<T>(cells: Record<string, T>, news: News<T> | undefined): Record<string, T> {
  if (!news || [...news].every(([k, v]) => same(cells[k], v))) return cells;
  const out = { ...cells };
  for (const [k, v] of news) if (v === undefined) delete out[k]; else out[k] = v;
  return out;
}
const bySaid = (a: Entry, b: Entry) => a.at - b.at || (a.id < b.id ? -1 : 1);

/** The campaign with these pieces put in. The very same object when it says all of it already. */
export function withChanges(c: Campaign, changes: Change[]): Campaign {
  const heads: News<MapHead> = new Map(), actors: News<Actor> = new Map(), log: News<Entry> = new Map(), states = new Map<StateName, State>();
  const items = new Map<string, News<Item>>(), hexes = new Map<string, News<Hex>>(), seen = new Map<string, News<1>>();
  const on = <T>(all: Map<string, News<T>>, map: string) => { let m = all.get(map); if (!m) all.set(map, (m = new Map())); return m; };
  for (const x of changes) switch (x.kind) {
    case 'state': states.set(x.at[0], x.now ?? {}); break;
    case 'map': heads.set(x.at[0], x.now); break;
    case 'item': on(items, x.at[0]).set(x.at[1], x.now); break;
    case 'hex': on(hexes, x.at[0]).set(x.at[1], x.now); break;
    case 'seen': on(seen, x.at[0]).set(x.at[1], x.now); break;
    case 'actor': actors.set(x.at[0], x.now); break;
    case 'log': log.set(x.at[0], x.now); break;
  }
  const next: Campaign = { ...c };
  for (const [name, state] of states) if (!same(stateOf(c, name), state)) { for (const k of STATE[name]) delete (next as Partial<Campaign>)[k]; Object.assign(next, state); }

  const before = byId(c.maps), maps = c.maps.filter((m) => !heads.has(m.id) || heads.get(m.id));
  for (const [id, head] of heads) if (head && !before.has(id)) maps.push({ ...head, items: [], hexes: {}, fog: { ...head.fog, seen: {} } });
  const built = maps.map((m): GameMap => {
    const head = heads.get(m.id), things = listWith(m.items, items.get(m.id), inPlace), land = cellsWith(m.hexes, hexes.get(m.id)), found = cellsWith(m.fog.seen, seen.get(m.id));
    const moved = head && !same(headOf(m), head);
    if (!moved && things === m.items && land === m.hexes && found === m.fog.seen) return m;
    return { ...(head ?? m), items: things, hexes: land, fog: { ...(head ?? m).fog, seen: found } };
  });
  if (built.length !== c.maps.length || built.some((m, i) => m !== c.maps[i])) next.maps = built.sort(inPlace);
  next.actors = listWith(c.actors, actors, inPlace); next.log = listWith(c.log, log, bySaid);
  if (!next.maps.some((m) => m.id === next.mapId) && next.maps.length) next.mapId = next.maps[0]!.id;
  return (Object.keys({ ...c, ...next }) as (keyof Campaign)[]).every((k) => next[k] === c[k]) ? c : next;
}

/** A campaign with nothing in it, for a room's pieces to be put into. */
export const emptyCampaign = (id: string): Campaign => ({ ...newCampaign('Room', newMap('square', '')), id, maps: [], mapId: '', tables: [], fields: [], log: [] });

// ---- undo in a room ----
/** A door that was only opened or shut. That is play, not drawing. */
const shutAgain = (i: Item | undefined) => (i?.t === 'door' ? { ...i, open: undefined } : i);
/** A map without who draws it, whether the party has been there and where the party's marker stands on it: that is play too. */
const unplayed = (m: MapHead | undefined) => m && { ...m, been: undefined, players: undefined, drawn: undefined, party: undefined, laid: undefined };
const drawn = (c: Change) => (c.kind === 'map' && !same(unplayed(c.was), unplayed(c.now))) || c.kind === 'hex' || (c.kind === 'item' && !same(shutAgain(c.was), shutAgain(c.now)));
/**
 * The part of a change that Undo takes back in a room: drawing, and people removed from the campaign. Never where somebody stands,
 * whose turn it is, a sheet or the time, since others will have acted on those. A map added stays too, because people may be on it.
 * What was explored counts only when it was painted by hand (`revealing`) or came with the drawing.
 */
export function undoable(changes: Change[], revealing: boolean): Change[] {
  const added = new Set(changes.flatMap((c) => (c.kind === 'map' && !c.was ? [c.at[0]] : []))), drew = changes.some(drawn);
  return changes.filter((c) => (c.kind === 'actor' ? !c.now : c.kind === 'seen' ? (drew || revealing) && !added.has(c.at[0]) : drawn(c) && !added.has(c.at[0])));
}
/** Two steps in a row as one. */
export function joined(first: Change[], then: Change[]): Change[] {
  const all = new Map(first.map((c) => [keyOf(c), c]));
  for (const c of then) { const was = all.get(keyOf(c)); all.set(keyOf(c), was ? ({ ...c, was: was.was } as Change) : c); }
  return [...all.values()];
}
/** What takes a step back. Pieces somebody has changed since are left as they are, so nobody's later work is lost. */
export function takenBack(c: Campaign, step: Change[]): Change[] {
  const maps = byId(c.maps), actors = byId(c.actors), items = new Map<string, Map<string, Item>>();
  const onMap = (id: string) => { let m = items.get(id); if (!m) items.set(id, (m = byId(maps.get(id)?.items))); return m; };
  return step.flatMap((x): Change[] => {
    switch (x.kind) {
      case 'map': { const m = maps.get(x.at[0]), now = m && headOf(m); if (!same(unplayed(now), unplayed(x.now))) return []; return [{ ...x, was: now, now: now && x.was ? { ...x.was, been: now.been, players: now.players, drawn: now.drawn, party: now.party, laid: now.laid } : x.was }]; }
      case 'item': {
        const now = onMap(x.at[0]).get(x.at[1]), then = x.was;
        if (!same(shutAgain(now), shutAgain(x.now))) return [];
        // A door goes back to where it was, and stays as open as it is.
        return [{ ...x, was: now, now: then?.t === 'door' && now?.t === 'door' ? { ...then, open: now.open } : then }];
      }
      case 'hex': { const now = maps.get(x.at[0])?.hexes[x.at[1]]; return same(now, x.now) ? [{ ...x, was: now, now: x.was }] : []; }
      case 'seen': { const now = maps.get(x.at[0])?.fog.seen[x.at[1]]; return now === x.now ? [{ ...x, was: now, now: x.was }] : []; }
      case 'actor': { const now = actors.get(x.at[0]); return same(now, x.now) ? [{ ...x, was: now, now: x.was }] : []; }
      default: return [];
    }
  });
}
