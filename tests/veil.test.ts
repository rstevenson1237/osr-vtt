import { describe, expect, test } from 'vitest';
import { readBackup } from '../src/lib/backup';
import { newCampaign, newMap, type GameMap, type Item } from '../src/lib/model';
import { forPlayers, visited } from '../src/lib/veil';

const items: Item[] = [
  { id: 'a', t: 'key', n: '1', name: 'Gate', note: '', x: 1, y: 1 }, { id: 'b', t: 'key', n: '2', name: 'Cold Cellar', note: '', x: 5, y: 5, hid: true },
  { id: 'c', t: 'symbol', kind: 'cave', x: 5, y: 5, a: 0, s: 1, of: '2' }, { id: 'd', t: 'symbol', kind: 'gate', x: 1, y: 1, a: 0, s: 1, of: '1' }];
const map: GameMap = { ...newMap('square', 'Town'), items };

describe('what the players may know', () => {
  test('a place that is not shown yet is left out with its mark', () => {
    expect(forPlayers(map).items.map((i) => i.id)).toEqual(['a', 'd']);
    const bare = { ...map, items: [items[0]!] }; expect(forPlayers(bare)).toBe(bare);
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
