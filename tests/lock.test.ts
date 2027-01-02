import { describe, expect, test } from 'vitest';
import { map as clean } from '../src/lib/backup';
import { countryHex, countryMid, inHexes, rect } from '../src/lib/geo';
import { isFree, kept } from '../src/lib/lock';
import { newMap, type GameMap, type Item } from '../src/lib/model';
import { shelfFrom } from '../src/lib/shelf';
import { nearestFloor, standing } from '../src/lib/walk';
import { page } from '../src/map/page';

const items: Item[] = [
  { id: 'r', t: 'shape', form: 'rect', pts: rect([0, 0], [4, 4]) }, { id: 'd', t: 'door', x: 4, y: 2, a: 90, kind: 'door', w: 1 },
  { id: 'k', t: 'key', n: 'HA.1', name: 'Hall', note: 'Quiet.', x: 2, y: 2 }, { id: 'mine', t: 'pen', pts: [[1, 1], [2, 2]], over: true }];
const book: GameMap = { ...newMap('square', 'HA'), source: 'isle/HA', items };
const change = (f: (m: GameMap) => void, referee = true) => { const m = structuredClone(book); f(m); return kept(book, m, referee); };
const at = (m: GameMap, id: string) => m.items.find((i) => i.id === id) as any;

describe('a map from the book', () => {
  test('its rooms, keys and name stay as the book has them, whoever changes them', () => {
    for (const referee of [true, false]) {
      expect(change((m) => { m.items = m.items.filter((i) => i.over); m.name = 'x'; m.hexes = { '0,0': { t: 'forest' } }; }, referee)).toEqual(book);
      const m = change((x) => { at(x, 'k').n = '1'; at(x, 'k').name = 'x'; at(x, 'r').pts = rect([0, 0], [9, 9]); at(x, 'd').kind = 'secret'; }, referee); expect(m).toEqual(book);
    }
  });
  test('any other map is kept the same way while it is locked, and a backup remembers it', () => {
    const mine: GameMap = { ...book, source: undefined, locked: true }, m = structuredClone(mine); at(m, 'r').pts = rect([0, 0], [9, 9]); m.items.push({ id: 'n', t: 'key', n: '2', name: '', note: '', x: 1, y: 1 });
    expect(kept(mine, m, true)).toEqual(mine); expect(isFree(mine, items[0]!)).toBe(false); expect(isFree({ ...mine, locked: false }, items[0]!)).toBe(true); expect(clean(mine, 'x').locked).toBe(true);
  });
  test('doors open, ground is explored, and the referee alone writes at a key', () => {
    const f = (m: GameMap) => { at(m, 'd').open = true; m.fog.seen['1,1'] = 1; at(m, 'k').note = 'Loud.'; at(m, 'k').link = 'E'; };
    expect(at(change(f), 'd').open).toBe(true); expect(change(f).fog.seen).toEqual({ '1,1': 1 }); expect(at(change(f), 'k')).toMatchObject({ note: 'Loud.', link: 'E' }); expect(at(change(f, false), 'k')).toBe(items[2]);
  });
  test('what is laid on top can be added, changed and taken away, and only drawings, words and marks can be laid', () => {
    const m = change((x) => { at(x, 'mine').pts = [[0, 0], [3, 3]]; x.items.push({ id: 't', t: 'text', x: 1, y: 1, text: 'Camp', size: .6 }, { id: 'w', t: 'wall', pts: [[0, 0], [1, 1]] }); }, false);
    expect(at(m, 'mine').pts[1]).toEqual([3, 3]); expect(at(m, 't').over).toBe(true); expect(at(m, 'w')).toBeUndefined(); expect(m.items.map((i) => isFree(m, i))).toEqual([false, false, false, true, true]);
    expect(change((x) => { x.items = x.items.filter((i) => !i.over); }).items).toHaveLength(3);
  });
});

describe('open country in hexes', () => {
  const land = (hexes: boolean): GameMap => ({ ...newMap('square', 'Vale'), land: { base: 'plains', size: [12, 10] }, scale: { per: 5, unit: 'miles' }, ...(hexes ? { look: { hexes } } : {}) });
  test('has no square grid over it, and is measured in hexes', () => {
    const draw = (hexes: boolean) => page(land(hexes), [], { fit: { w: 880, h: 680, unit: 'px' } } as any).svg, bare = draw(true), ruled = draw(false);
    expect(ruled).toContain('1 square is 5 miles'); expect(bare).toContain('1 hex is 5 miles');
    expect(ruled).toMatch(/opacity="\.16"|opacity="0\.16"/); expect(bare).not.toMatch(/opacity="\.16"|opacity="0\.16"/);
  });
  test('people stand in the middle of its hexes, each in their own', () => {
    const m = land(true), spots = standing(m, nearestFloor(m, [5.2, 4.1]), 5, []); expect(inHexes(m)).toBe(true); expect(new Set(spots.map(String)).size).toBe(5);
    for (const p of spots) { const [x, y] = countryMid(countryHex(p)); expect([x, y][0]).toBeCloseTo(p[0]); expect(y).toBeCloseTo(p[1]); }
    expect(Math.hypot(spots[1]![0] - spots[0]![0], spots[1]![1] - spots[0]![1])).toBeCloseTo(1);
  });
});

test('the book\'s list of maps names each region\'s file beside it', () => {
  const s = shelfFrom({ format: 'setting-tabletop-list', setting: 'the-isle', regions: [{ code: 'HA', name: 'The Vault', maps: [{ id: 'HA', name: 'The Vault' }, { id: 'HB', name: 'The Vale', hexes: true }] }] }, 'https://x.test/book/tabletop/index.json');
  expect(s).toEqual({ book: 'the-isle', regions: [{ code: 'HA', name: 'The Vault', file: 'https://x.test/book/tabletop/HA.json', maps: [{ id: 'HA', name: 'The Vault' }, { id: 'HB', name: 'The Vale', hexes: true }] }] }); expect(() => shelfFrom({}, 'https://x.test/')).toThrow();
});
