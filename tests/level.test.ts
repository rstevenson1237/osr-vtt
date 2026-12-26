import { expect, test } from 'vitest';
import { passage, readLevel, route, wallItems } from '../src/lib/level';
import { rect } from '../src/lib/geo';
import { newMap, uid, type Item, type Pt } from '../src/lib/model';

const room = (code: string, x: number, y: number, w: number, h: number): Item[] => [
  { id: uid(), t: 'shape', of: code, form: 'rect', pts: rect([x, y], [x + w, y + h]) }, { id: uid(), t: 'key', of: code, n: code, name: '', note: '', x: x + .5, y: y + .5 }];
const way = (of: string, line: Pt[]): Item => ({ id: uid(), t: 'shape', of, form: 'corridor', line, w: 1, pts: passage(line, 1, false) });
const door = (x: number, y: number, a: number, kind = 'door'): Item => ({ id: uid(), t: 'door', x, y, a, kind, w: 1 });
const map = (...items: Item[]) => ({ ...newMap('square', 'x'), items: [...items, ...wallItems(items, uid)] });

test('rooms that touch are joined by their door alone', () => {
  const two = [...room('A', 0, 0, 3, 3), ...room('B', 3, 0, 3, 3)];
  expect(readLevel(map(...two)).ways).toHaveLength(0);
  expect(readLevel(map(...two)).faults).toContain('B is reached by no way');
  const got = readLevel(map(...two, door(3, 1.5, 90, 'secret')));
  expect(got.ways).toMatchObject([{ a: 'A', b: 'B', ends: ['secret', 'secret'], squares: 0, from: 'e', to: 'w' }]);
  expect(got.faults).toEqual([]);
});
test('a passage joins what it reaches, and a room it only runs past keeps its wall', () => {
  const got = readLevel(map(...room('A', 0, 0, 2, 2), ...room('B', 8, 0, 2, 2), ...room('C', 4, 1, 2, 2), way('A>B', [[2, .5], [8, .5]])));
  expect(got.ways.map((w) => w.a + w.b)).toEqual(['AB']);
  expect(got.ways[0]!.squares).toBe(6);
});
test('a slanting passage joins its rooms, and rooms corner to corner stay apart', () => {
  expect(readLevel(map(...room('A', 0, 0, 2, 2), ...room('B', 5, 5, 2, 2), way('A>B', [[2, 2], [5, 5]]))).ways).toHaveLength(1);
  expect(readLevel(map(...room('A', 0, 0, 2, 2), ...room('B', 2, 2, 2, 2))).ways).toHaveLength(0);
});
test('loops are counted once, however many rooms a junction joins', () => {
  const three = [...room('A', 0, 0, 1, 1), ...room('B', 6, 0, 1, 1), ...room('C', 3, 4, 1, 1), way('A>B', [[1, .5], [6, .5]]), way('C>B', [[3.5, 4], [3.5, .5]])];
  expect(readLevel(map(...three))).toMatchObject({ loops: 0 });
  expect(readLevel(map(...three, way('A>C', [[.5, 1], [.5, 4.5], [3, 4.5]]))).loops).toBe(1);
});
test('it says where a level and what was asked of it part', () => {
  const got = readLevel(map(...room('A', 0, 0, 3, 3), ...room('B', 3, 0, 3, 3), door(3, 1.5, 90)), { rooms: [{ code: 'A' }, { code: 'B' }, { code: 'C' }], ways: [{ a: 'B', b: 'A', doors: ['locked', 'door'] }], exits: [{ room: 'A', to: 'Z.1' }] });
  expect(got.faults).toEqual(['C is not drawn yet', 'B to A: B should show locked, and shows door', 'no way out from A to Z.1']);
});
test('a passage finds its way round what stands between, leaving by the wall it is told', () => {
  const items = [...room('A', 0, 0, 2, 3), ...room('B', 10, 0, 2, 3), ...room('X', 5, -2, 2, 7)], line = route(items, 'A', 'B', { from: 's' })!;
  expect(line[1]![1]).toBeGreaterThan(5);
  expect(readLevel(map(...items, way('A>B', line))).ways).toMatchObject([{ a: 'A', b: 'B', from: 's' }]);
});
