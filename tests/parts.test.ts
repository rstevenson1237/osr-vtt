import { describe, expect, test } from 'vitest';
import { produce, type Draft } from 'immer';
import { changesIn, emptyCampaign, joined, ordered, same, takenBack, undoable, withChanges, type Change } from '../src/lib/parts';
import type { Actor, Campaign, Item } from '../src/lib/model';
import { sampleCampaign } from '../src/lib/sample';

const start = (): Campaign => ordered(sampleCampaign());
const change = (c: Campaign, f: (d: Draft<Campaign>) => void) => ordered(produce(c, (d) => { f(d); }));
const plain = (c: Campaign) => { const { changed: _, id: _id, ...rest } = c; return JSON.parse(JSON.stringify(rest)); };
const shuffled = <T>(list: T[]) => [...list].map((x, i) => [(i * 7919) % 101, x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const wall = (id: string): Item => ({ id, t: 'wall', pts: [[0, 0], [1, 0]] });

describe('a campaign in pieces', () => {
  test('taken apart and put together again, in any order, it is the same', () => {
    const c = start(), back = withChanges(emptyCampaign('room'), shuffled(changesIn(undefined, c)));
    expect(plain(back)).toEqual(plain(c));
  });
  test('nothing changed is no pieces, and pieces that say nothing new leave the campaign alone', () => {
    const c = start(); expect(changesIn(c, c)).toEqual([]); expect(withChanges(c, changesIn(undefined, c))).toBe(c);
  });
  test('moving a token is one piece', () => {
    const c = start(), n = change(c, (d) => { d.actors[0]!.x += 1; });
    expect(changesIn(c, n).map((x) => [x.kind, ...x.at])).toEqual([['actor', c.actors[0]!.id]]);
  });
  test('two people change different things at once, and both see the same after', () => {
    const c = start(), a = change(c, (d) => { d.actors[0]!.x += 2; d.maps[0]!.items.push(wall('mine')); }), b = change(c, (d) => { d.maps[0]!.items.push(wall('yours')); d.clock += 10; });
    const one = withChanges(a, changesIn(c, b)), two = withChanges(b, changesIn(c, a));
    expect(plain(one)).toEqual(plain(two)); expect(one.maps[0]!.items.slice(-2).map((i) => i.id).sort()).toEqual(['mine', 'yours']);
  });
  test('something put first stays first', () => {
    const c = start(), n = change(c, (d) => { d.maps[0]!.items.unshift(wall('first')); });
    expect(changesIn(c, n)).toHaveLength(1); expect(withChanges(c, changesIn(c, n)).maps[0]!.items[0]!.id).toBe('first');
  });
  test('a deleted map takes everything on it along, and comes back whole', () => {
    const c = change(start(), (d) => { d.maps.push({ ...JSON.parse(JSON.stringify(d.maps[0])), id: 'other', o: undefined }); }), n = change(c, (d) => { d.maps = d.maps.filter((m) => m.id !== 'other'); });
    const gone = withChanges(c, changesIn(c, n)); expect(gone.maps.map((m) => m.id)).not.toContain('other');
    expect(plain(withChanges(gone, takenBack(gone, undoable(changesIn(c, n), false))))).toEqual(plain(c));
  });
});

describe('undo in a room', () => {
  const kinds = (all: Change[]) => all.map((c) => c.kind);
  test('takes back a drawing, and not the token that moved with it', () => {
    const c = start(), n = change(c, (d) => { d.maps[0]!.items.push(wall('new')); d.actors[0]!.x += 3; }), step = undoable(changesIn(c, n), false);
    expect(kinds(step)).toEqual(['item']);
    const back = withChanges(n, takenBack(n, step)); expect(back.maps[0]!.items.some((i) => i.id === 'new')).toBe(false); expect(back.actors[0]!.x).toBe(c.actors[0]!.x + 3);
  });
  test('walking, turns, sheets, time and opening a door are not steps', () => {
    const c = start(), door = c.maps[0]!.items.find((i) => i.t === 'door')!;
    const n = change(c, (d) => { d.actors[0]!.x += 1; d.actors[1]!.fields.hp = '1'; d.clock += 10; d.maps[0]!.fog.seen['90,90'] = 1; d.fight = { mode: 'side', round: 1, turn: 0 }; const x = d.maps[0]!.items.find((i) => i.id === door.id)!; if (x.t === 'door') x.open = !x.open; });
    expect(changesIn(c, n).length).toBeGreaterThan(4); expect(undoable(changesIn(c, n), false)).toEqual([]);
  });
  test('what was painted as found is a step, and somebody removed too', () => {
    const c = start(), painted = change(c, (d) => { d.maps[0]!.fog.seen['90,90'] = 1; }); expect(kinds(undoable(changesIn(c, painted), true))).toEqual(['seen']);
    const alone = change(c, (d) => { d.actors.shift(); }), back = withChanges(alone, takenBack(alone, undoable(changesIn(c, alone), false)));
    expect(back.actors.map((a: Actor) => a.id)).toEqual(c.actors.map((a) => a.id));
  });
  test('what somebody else has changed since is left alone', () => {
    const c = start(), n = change(c, (d) => { d.maps[0]!.items.push(wall('a'), wall('b')); }), step = undoable(changesIn(c, n), false);
    const later = change(n, (d) => { const i = d.maps[0]!.items.find((x) => x.id === 'a')!; if (i.t === 'wall') i.pts = [[5, 5], [6, 6]]; });
    const back = withChanges(later, takenBack(later, step)); expect(back.maps[0]!.items.filter((i) => ['a', 'b'].includes(i.id)).map((i) => i.id)).toEqual(['a']);
  });
  test('redo is undo of the undo, and steps in a row join', () => {
    const c = start(), one = change(c, (d) => { d.maps[0]!.items.push(wall('a')); }), two = change(one, (d) => { const i = d.maps[0]!.items.find((x) => x.id === 'a')!; if (i.t === 'wall') i.pts = [[2, 2], [3, 3]]; });
    const step = joined(undoable(changesIn(c, one), false), undoable(changesIn(one, two), false)); expect(step).toHaveLength(1);
    const undo = takenBack(two, step), back = withChanges(two, undo); expect(plain(back)).toEqual(plain(c)); expect(plain(withChanges(back, takenBack(back, undo)))).toEqual(plain(two));
  });
  test('sameness overlooks order and what is undefined', () => { expect(same({ a: 1, b: undefined, c: [1, 2] }, { c: [1, 2], a: 1 })).toBe(true); expect(same({ a: 1 }, { a: 1, b: 0 })).toBe(false); expect(same([1], { 0: 1 })).toBe(false); });
});
