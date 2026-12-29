import { parse } from '@bgotink/kdl';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { hold } from '../src/map/brief';
import { Draft, type Line } from '../src/map/design';
import { write } from '../src/map/file';
import { page } from '../src/map/page';

const lines = (kdl: string): Line[] => { const one = (n: any): Line => ({ name: n.getName(), args: n.getArguments(), props: Object.fromEntries(n.getProperties()), children: (n.children?.nodes ?? []).map(one) }); return parse(kdl).nodes.map(one); };
const layouts = Object.fromEntries(lines(readFileSync('content/layouts.kdl', 'utf8')).map((l) => [String(l.args[0]), l.children]));
const drawn = (kdl: string) => { const d = new Draft().run(lines(kdl), layouts); return { d, f: write(d.map, d.id, { answers: d.answers }) }; };
const faults = (kdl: string, brief?: string) => { const { d, f } = drawn(kdl); return hold(d.map, f, brief ? lines(brief)[0] : undefined, d.answers).faults; };

const PAIR = 'map "M" square="10 feet"\nroom "A" "Hall" at="0,0" size="4x4"\nroom "B" "Den" at="8,0" size="3x4"\nway "A" "B" doors="none, locked"';

describe('drawing by command', () => {
  test.each(Object.keys(layouts))('the layout %s draws with nothing wrong', (name) => expect(faults(layouts[name]!.length ? `use "${name}" at="0,0" codes="${layouts[name]!.filter((l) => l.name === 'room').map((_, i) => `R${i}`).join(', ')}"` : '')).toEqual([]));
  test('a passage runs from wall to wall, with its door where it was asked for', () => {
    const [w, ...more] = drawn(PAIR).f.ways; expect(more).toEqual([]); expect(w).toMatchObject({ a: 'A', b: 'B', long: 40, doors: [null, 'locked'] });
  });
  test('rooms that touch share a door, and a wall stands where they have none', () => {
    const { f, d } = drawn('room "A" at="0,0" size="4x4"\nroom "B" at="4,0" size="3x4"\nroom "C" at="0,4" size="4x2"\nway "A" "B" door="secret"');
    expect(f.ways).toHaveLength(1); expect(f.ways[0]!.doors[0]).toBe('secret'); expect(d.map.items.filter((i) => i.t === 'wall').length).toBeGreaterThan(1);
  });
  test('moving a room takes what is in it and drops the ways drawn for where it was', () => {
    const d = drawn(`${PAIR}\nput chest in="B" at="9,1"`).d; d.run(lines('move "B" by="2,1"'));
    expect(d.map.items.find((i) => i.t === 'symbol')).toMatchObject({ x: 11, y: 2 }); expect(write(d.map, 'M').ways).toEqual([]);
  });
  test('a command that cannot be done says which and why', () => {
    expect(() => drawn('room "A" at="0,0" size="4x4"\nput sofa in="A"')).toThrow(/put sofa: there is no "sofa"/); expect(() => drawn('way "A" "B"')).toThrow(/there is no A yet/);
  });
  test('a gap in the floor is read, drawn and kept clear of names', () => {
    const { d, f } = drawn('room "A" "Hall" at="0,0" size="8x4"\narea gap in="A" points="3.8,-1 4.3,-1 4.3,5 3.8,5"'), a = f.places[0]!, { svg, unplaced } = page(d.map, f.places, { fit: { w: 600, h: 400, unit: 'px' } });
    expect(a.says).toContain('A gap in the floor in the middle, 5 feet by 40 feet.'); expect(svg).toContain('Gap in the floor'); expect(unplaced).toEqual([]);
  });
  test('a room can be cleared of water or sky', () => expect(drawn('room "A" at="0,0" size="4x4" sky="yes"\narea none in="A"').d.map.items.filter((i) => i.t === 'area')).toEqual([]));
});

describe('holding a map to its brief', () => {
  const brief = (more: string) => `map "M" square="10 feet" {\nplace "A"\nplace "B"\nway "A" "B" by="locked"\n${more}\n}`;
  test('a map that gives all it asks has no faults', () => expect(faults(PAIR, brief('must unseen="A,B"\nmust apart="A,B" least=50'))).toEqual([]));
  test.each([
    ['place "C"', 'C is not on the map'], ['must loops=1', 'must have 1 loops: it has 0'], ['must seen="A,B"', 'must show A from B: none of its floor shows'], ['must "be grand"', 'must be grand: no answer says how the map meets this'],
    ['way "A" by="down" out="N.1"', 'A should lead off the map to N.1'], ['place "A" size="60x40"', 'A should be 60x40, and is 40 by 40'], ['place "A" { holds chest "a coffer" }', 'A should show a chest, and shows none'], ['must within="50x50"', 'must fit in 50 by 50: it is 110 by 40'],
  ])('%s', (line, fault) => expect(faults(PAIR, brief(line))).toContain(fault));
  test('a way the brief does not give is a fault, unless it gives none', () => {
    const more = `${PAIR}\nroom "C" at="0,6" size="4x2"\nway "A" "C"`; expect(faults(more, brief('place "C"'))).toEqual(['the map joins A and C, which the brief does not']); expect(faults(more, 'map "M" { place "A"; place "B"; place "C"; }')).toEqual([]);
  });
  test('rooms over one another, and symbols in the rock, are faults in any map', () => { const f = faults('room "A" at="0,0" size="4x4"\nroom "B" at="3,0" size="4x4"\nput chest in="B" at="20,20"'); expect(f.some((x) => x.includes('lie over each other'))).toBe(true); expect(f).toContain('the chest at 20.0,20.0 stands in the rock'); });
  const examples = '.claude/skills/dungeon-design/examples/';
  test.each(readdirSync(examples).filter((n) => n.endsWith('.brief.kdl')))('the approved map of %s still meets its brief', (name) => expect(faults(readFileSync(examples + name.replace('.brief', ''), 'utf8'), readFileSync(examples + name, 'utf8'))).toEqual([]));
});
