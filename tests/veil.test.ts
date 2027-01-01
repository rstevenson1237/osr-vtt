import { describe, expect, test } from 'vitest';
import { readBackup } from '../src/lib/backup';
import { newCampaign, newMap, type GameMap, type Item } from '../src/lib/model';
import { forPlayers, isHid, unnumbered, visited } from '../src/lib/veil';

const items: Item[] = [
  { id: 'a', t: 'key', n: '1', name: 'Gate', note: '', x: 1, y: 1 }, { id: 'b', t: 'key', n: '2', name: 'Cold Cellar', note: '', x: 5, y: 5, hid: true },
  { id: 'c', t: 'symbol', kind: 'cave', x: 5, y: 5, a: 0, s: 1, of: '2' }, { id: 'd', t: 'symbol', kind: 'gate', x: 1, y: 1, a: 0, s: 1, of: '1' }];
const map: GameMap = { ...newMap('square', 'Town'), items };

describe('what the players may know', () => {
  test('a place that is not shown yet is left out with its mark', () => {
    expect(forPlayers(map).items.map((i) => i.id)).toEqual(['a', 'd']);
    const bare = { ...map, items: [items[0]!] }; expect(forPlayers(bare)).toBe(bare);
  });
  test("a book's dungeon keeps its room names, its secret ways and what is special about a door until each is shown", () => {
    const own = (hid?: boolean): Item[] => [{ id: 'k', t: 'key', n: 'BA.1', name: 'Crypt', note: 'x', x: 1, y: 1, hid }, { id: 's', t: 'symbol', kind: 'stairs-down', x: 2, y: 2, a: 0, s: 1, of: 'BA.1', to: 'BA.2', hid: hid ?? true },
      { id: 'd', t: 'door', kind: 'trapped', x: 0, y: 0, a: 0, w: 1, hid }, { id: 'n', t: 'symbol', kind: 'altar', x: 3, y: 3, a: 0, s: 1, of: 'BA.1' }];
    const book = (items: Item[]): GameMap => ({ ...newMap('square', 'Cellars'), source: 'outland/BA.a', items });
    expect(forPlayers(book(own())).items.map((i) => [i.id, (i as { kind?: string }).kind])).toEqual([['d', 'door'], ['n', 'altar']]);
    expect(forPlayers(book(own(false))).items).toMatchObject([{ id: 'k', n: '', name: 'Crypt', note: '' }, { id: 's' }, { id: 'd', kind: 'trapped' }, { id: 'n' }]);
    expect(own().map((i) => isHid(book(own()), i))).toEqual([true, true, true, false]);
  });
  test("a book's location numbers are taken out of words", () => {
    const c = { ...newCampaign('x', newMap('square', 'Town')), places: [{ id: 'outland/BA' }] } as never;
    expect(unnumbered(c, 'Through BA.3 The Standing Tower (BA.10)')).toBe('Through The Standing Tower');
  });
  test('a map is named once the party has been there', () => {
    const c = newCampaign('x', newMap('square', 'Town')), m = c.maps[0]!; m.fog = { ...m.fog, seen: {} };
    expect(visited(c, m)).toBe(false); expect(visited(c, { ...m, been: true })).toBe(true); expect(visited(c, { ...m, players: true })).toBe(true);
  });
});
test('a journal line keeps who rolled, its dice and its secret, and nothing it should not', () => {
  const c: any = newCampaign('x', newMap('square', 'Town'));
  c.log = [{ id: 'e', at: 1, clock: 0, type: 'roll', title: '2d6', by: 'Ada', secret: true, dice: [{ say: '', parts: [{ pool: {}, dice: [{ sides: 6, value: 4, extra: 1 }], total: 4, title: '4', text: 'd6', bands: [], junk: 1 }] }] }];
  const e = readBackup(JSON.stringify(c)).log[0]!;
  expect(e).toMatchObject({ by: 'Ada', secret: true }); expect(e.dice![0]!.parts[0]!.dice).toEqual([{ sides: 6, value: 4, dropped: false }]); expect(e.dice![0]!.parts[0]).not.toHaveProperty('junk');
});
