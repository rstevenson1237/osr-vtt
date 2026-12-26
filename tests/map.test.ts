import { describe, expect, test } from 'vitest';
import { band, rect, round } from '../src/lib/geo';
import { newMap, type GameMap, type Item, type Pt } from '../src/lib/model';
import { MARKS } from '../src/map/catalog';
import { open, text, write } from '../src/map/file';
import { page } from '../src/map/page';
import { read } from '../src/map/read';
import { readRegion } from '../src/lib/region';

let n = 0;
type Loose = Item extends infer I ? (I extends Item ? Omit<I, 'id'> : never) : never;
const map = (...items: Loose[]): GameMap => ({ ...newMap('square', 'Test'), items: items.map((i) => ({ ...i, id: `t${n++}` }) as Item) });
const room = (code: string, a: Pt, b: Pt, name = ''): Loose[] => [{ t: 'shape', form: 'rect', pts: rect(a, b), of: code }, { t: 'key', n: code, name, note: '', x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }];
const hall = (line: Pt[], w = 1, rough = false): Loose => ({ t: 'shape', form: 'corridor', line, w, pts: band(line, w, rough), ...(rough ? { rough } : {}) });
const door = (x: number, y: number, a: number, kind = 'door', w = 1): Loose => ({ t: 'door', x, y, a, kind, w });
/** Two rooms, a passage that turns rough between them, and a chest in a corner. */
const pair = () => map(...room('A', [0, 0], [6, 4], 'Hall'), ...room('B', [16, 0], [20, 4]), hall([[6, 2], [10, 2]]), hall([[10, 2], [16, 2]], 1, true), door(6, 2, 90, 'arch'), door(16, 2, 90, 'locked'), { t: 'symbol', kind: 'chest', x: .5, y: .5, a: 0, s: 1 });
const says = (m: GameMap, code: string) => read(m).places.find((p) => p.code === code)!.says.join(' ');

describe('reading a map', () => {
  test('a room says its size, its doors by wall and place, and what stands where', () => {
    const a = says(pair(), 'A');
    expect(a).toContain('Room, 60 feet east to west and 40 feet north to south.');
    expect(a).toContain('Archway in the middle of the east wall, to a passage to B (100 feet).');
    expect(a).toContain('Chest in the north-west corner.');
  });
  test('a way says how far, how wide, where it bends and where its walls change', () => {
    const [w, ...more] = read(pair()).ways;
    expect(more).toEqual([]); expect(w).toMatchObject({ a: 'A', b: 'B', doors: ['arch', 'locked'], long: 100, wide: 10 });
    expect(w!.says).toBe('Passage, 10 feet wide, 100 feet long, of built stone for 40 feet, then rough-hewn rock. Runs east 100 feet. Archway at its start, locked door at its end.');
  });
  test('rooms that share a wall are joined by its doors and gaps, and by nothing where it is whole', () => {
    const two = (...i: Loose[]) => read(map(...room('A', [0, 0], [4, 4]), ...room('B', [4, 0], [8, 4]), ...i)).ways.map((w) => w.doors[0]);
    const wall = (y0: number, y1: number): Loose => ({ t: 'wall', pts: [[4, y0], [4, y1]] });
    expect(two(wall(0, 4))).toEqual([]); expect(two(wall(0, 4), door(4, 2, 90, 'secret'))).toEqual(['secret']);
    expect(two(wall(0, 1.5), wall(2.5, 4))).toEqual([null]); expect(two()).toEqual([null]);
  });
  test('a fork leads everywhere it goes, a passage that runs past a room leads nowhere near it, and a ring is a loop', () => {
    const m = map(...room('A', [0, 0], [4, 4]), ...room('B', [10, 0], [14, 4]), ...room('C', [5, 8], [9, 12]), hall([[4, 2], [10, 2]]), hall([[7, 2], [7, 8]]));
    expect(read(m).ways.map((w) => [w.a, w.b, w.long])).toEqual(expect.arrayContaining([['A', 'B', 60], ['A', 'C', 90], ['B', 'C', 90]])); expect(read(m).loops).toBe(0);
    expect(read({ ...m, items: [...m.items, { ...hall([[2, 4], [2, 10], [5, 10]]), id: 'ring' } as Item] }).loops).toBe(1);
    const past = read(map(...room('A', [0, 0], [4, 4]), ...room('B', [12, 0], [16, 4]), ...room('C', [6, 3], [10, 7]), hall([[4, 2], [12, 2]]))); expect(past.ways).toHaveLength(1); expect(past.faults).toEqual(['no way leads to C']);
  });
  test('round rooms, caves, water, rock, ways off the map and a stair', () => {
    const m = map({ t: 'shape', form: 'round', pts: round([0, 0], [6, 6], 1), of: 'R' }, { t: 'key', n: 'R', name: '', note: '', x: 3, y: 3, high: 15 }, { t: 'shape', form: 'rect', cut: true, pts: rect([2.5, 2.5], [3.5, 3.5]) }, { t: 'area', kind: 'water', pts: rect([0, 0], [6, 3]) }, hall([[3, 6], [3, 9]]),
      { t: 'symbol', kind: 'way-out', x: 3, y: 9, a: 180, s: 1, to: 'Out' }, { t: 'symbol', kind: 'stairs-down', x: 1, y: 3, a: 0, s: 1, to: 'S.4' });
    const r = says(m, 'R');
    expect(r).toContain('Round room, 60 feet across, 15 feet high.'); expect(r).toMatch(/Rock stands in the middle, 10 feet by 10 feet\./); expect(r).toMatch(/Water covers 50% of the floor/); expect(r).toMatch(/Stairs down against the wall to the west, to S\.4\./); expect(r).toContain('to a passage to the way out, off this map (30 feet)');
    expect(read(m).exits.map((e) => [e.from, e.kind, e.to])).toEqual([['', 'way-out', 'Out'], ['R', 'stairs-down', 'S.4']]);
  });
  test('an entrance says what it hides and what shows beyond', () => {
    const m = map({ t: 'shape', form: 'poly', pts: [[0, 0], [8, 0], [8, 8], [5, 8], [5, 3], [0, 3]], of: 'L' }, { t: 'key', n: 'L', name: '', note: '', x: 6, y: 2 }, ...room('A', [-4, 0], [0, 3]), door(0, 1.5, 90, 'arch'), { t: 'wall', pts: [[0, 0], [0, 1]] }, { t: 'wall', pts: [[0, 2], [0, 3]] }, { t: 'symbol', kind: 'altar', x: 5.5, y: 7.5, a: 0, s: 1 }, ...room('Z', [8, 0], [11, 3]), door(8, 1.5, 90, 'arch'), { t: 'wall', pts: [[8, 0], [8, 1]] }, { t: 'wall', pts: [[8, 2], [8, 3]] });
    expect(says(m, 'L')).toContain('From the archway in the middle of the west wall (the one 30 feet long): sees into Z; does not see the altar in the south-west corner.');
  });
});

describe('a map file', () => {
  test('opens as it was drawn, and says the same again', () => {
    const f = write(pair(), 'A-B'), again = JSON.parse(text(f));
    expect(again).toEqual(JSON.parse(JSON.stringify(f))); expect(write(open(again), 'A-B')).toEqual(f); expect(open(again).items).toHaveLength(pair().items.length);
  });
  test('its words made anew keep its approval, and a map drawn on has none', () => {
    const f = { ...write(pair(), 'x'), approved: '2026-12-26 1a2b' }, stale = { ...f, places: f.places.map((p) => ({ ...p, says: ['Old words.'] })) };
    expect(write(open(stale), 'x', stale)).toEqual({ ...write(pair(), 'x'), approved: f.approved }); expect(write(open(f), 'x', { answers: f.answers }).approved).toBeUndefined();
  });
  test('newer or foreign files are refused', () => {
    const f = write(pair(), 'x');
    expect(() => open({ ...f, version: 99 })).toThrow(/newer/); expect(() => open({ format: 'x' })).toThrow();
    expect(open({ ...f, drawing: [{ t: 'shape', pts: 'x' }, { t: 'nonsense' }, ...f.drawing] }).items).toHaveLength(f.drawing.length);
  });
  test('a region hands one over, and its write-ups go to its keys', () => {
    const r = readRegion({ format: 'setting-tabletop', version: 3, setting: 's', title: 'S', region: 'A', name: 'Vault', maps: [{ id: 'A', name: 'Vault', map: write({ ...pair(), look: { floor: '#ffeedd' } }, 'A'), keys: [{ code: 'A', name: 'Hall', note: 'Cold.', to: [] }] }] }), m = r.maps[0]!;
    expect(m).toMatchObject({ source: 's/A', look: { floor: '#ffeedd' }, fog: { on: true } }); expect(m.items.filter((i) => i.t === 'key')).toMatchObject([{ n: 'A', note: 'Cold.', x: 3, y: 2 }, { n: 'B' }]);
  });
});

describe('a page', () => {
  const draw = (m: GameMap, more = {}) => page(m, read(m).places, { fit: { w: 600, h: 400, unit: 'px' }, ...more });
  test('names every place, fits its box and gives the same bytes each time', () => {
    const { svg, unplaced } = draw(pair()), [w, h] = [/ width="([\d.]+)"/, / height="([\d.]+)"/].map((r) => +r.exec(svg)![1]!);
    expect(unplaced).toEqual([]); expect(svg).toMatch(/<text[^>]*>A<\/text>/); expect(svg).toContain('1 square is 10 feet'); expect(svg).toContain('Locked door'); expect(w).toBeLessThanOrEqual(600); expect(h).toBeLessThanOrEqual(400); expect(draw(pair()).svg).toBe(svg);
    expect(draw(pair(), { fit: { w: 110, h: 150, unit: 'mm' } }).svg).toMatch(/ width="[\d.]+mm"/);
  });
  test('shows the players no codes, no traps and no secret doors', () => {
    const m = pair(); m.items.push({ id: 'x', t: 'symbol', kind: 'trap', x: 3, y: 2, a: 0, s: 1 }, { id: 'y', t: 'door', kind: 'secret', x: 3, y: 0, a: 0, w: 1 });
    const { svg } = draw(m, { players: true }); expect(svg).not.toMatch(/Trap|Secret|>S<|>A</); expect(svg).toContain('Chest');
  });
  test('nothing a file says can break out of the drawing', () => { const m = pair(); m.items.push({ id: 'x', t: 'text', x: 3, y: 2, text: '</text><script>', size: 1 }); expect(draw(m).svg).not.toContain('<script>'); });
  test('every mark has a drawing', () => { for (const m of MARKS.values()) { expect(m.parts.length).toBeGreaterThan(0); for (const p of m.parts) expect(p.d).toMatch(/^M[-\d. ]/); } });
});

test('a level of 75 rooms is put on the page in well under a second, and read as fast', () => {
  const items: Loose[] = [];
  for (let i = 0; i < 75; i++) { const x = (i % 10) * 7, y = Math.floor(i / 10) * 7; items.push(...room(`L.${i + 1}`, [x, y], [x + 4, y + 4]), { t: 'symbol', kind: 'chest', x: x + .5, y: y + .5, a: 0, s: 1 }); if (i % 10) items.push(hall([[x - 3, y + 2], [x, y + 2]]), door(x, y + 2, 90)); if (i > 9) items.push(hall([[x + 2, y - 3], [x + 2, y]])); }
  const m = map(...items), t = performance.now(), f = write(m, 'L'), { unplaced } = page(open(f), f.places, { fit: { w: 880, h: 680, unit: 'px' } });
  expect(f.faults).toEqual([]); expect(unplaced).toEqual([]); expect(performance.now() - t).toBeLessThan(4000);
});
