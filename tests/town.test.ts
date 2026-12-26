import { parse } from '@bgotink/kdl';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { hold } from '../src/map/brief';
import { crowd, Town } from '../src/map/build';
import type { Line } from '../src/map/design';
import { open, text, write } from '../src/map/file';
import { page } from '../src/map/page';
import { readRegion, wayIn } from '../src/lib/region';
import { outlineSegs } from '../src/lib/geo';

const lines = (kdl: string): Line[] => { const one = (n: any): Line => ({ name: n.getName(), args: n.getArguments(), props: Object.fromEntries(n.getProperties()), children: (n.children?.nodes ?? []).map(one) }); return parse(kdl).nodes.map(one); };
const laid = (kdl: string) => { const d = new Town().run(lines(kdl)); return { d, map: d.map, f: write(d.map, d.id, { answers: d.answers }) }; };
const faults = (kdl: string, brief?: string) => { const { d, f } = laid(kdl); return hold(d.map, f, brief ? lines(brief)[0] : undefined, d.answers).faults; };
const says = (kdl: string, code: string) => laid(kdl).f.places.find((p) => p.code === code)!.says.join(' ');

const HAM = `map "T" name="Ham" square="10 feet" land="40x30" town="yes" ground="grassland"
ground water points="0,0 5,0 5,30 0,30" sharp="yes" rough=0
wall "the wall" kind=palisade close="yes" via="9,3 36,3 36,27 9,27"
street "High Street" via="6,15 22,15 38,15" straight="yes" width=2
street "Back Lane" via="16,15 16,8 28,8 28,15" straight="yes" width=1
gate "T.1" "West Gate" wall="the wall" at="9,15" width=2 towers=1.4
gate "" "" wall="the wall" at="36,15" width=2
building "T.2" "Inn" kind=inn on="High Street" at="13,17" size="4x3"
building "T.3" "Hall" kind=hall on="High Street" at="32,12" size="5x3"
open "T.4" "Market" kind=yard at="19,17" size="6x5"
cellar "T.5" "Vault" at="30.6,11.6" size="2x1"
exit "K.1 The Road" at="39,15" turn=90 of="T.1"`;

describe('laying out a town', () => {
  test('a town that is drawn soundly has no faults', () => expect(faults(HAM)).toEqual([]));
  test('a building on a street stands along it, its door to it', () => expect(says(HAM, 'T.2')).toContain('Inn, 40 by 30 feet, its door facing north onto High Street.'));
  test('homes line a street, as many as asked, and touch nothing', () => {
    const { map } = laid(`${HAM}\nhomes on="Back Lane" count=8`), all = map.items.flatMap((i) => (i.t === 'house' && i.kind !== 'cellar' ? [i] : [])), homes = all.filter((h) => h.kind === 'home');
    expect(homes).toHaveLength(8); for (const h of homes) for (const o of all) if (o !== h) expect(crowd(h.pts, o.pts)).toBe(false);
  });
  test('more homes than a street has room for are refused', () => expect(() => laid(`${HAM}\nhomes on="Back Lane" count=90`)).toThrow('find room'));
  test('a place moves whole, its door and its marks with it', () => { const { map } = laid(`${HAM}\nput pool at="20,18" of="T.4"\nmove "T.4" by="2,3"`); expect(map.items.find((i) => i.t === 'symbol' && i.kind === 'pool')).toMatchObject({ x: 22, y: 21 }); });
  test.each([['building "T.9" kind=igloo at="20,20" size="2x2"', 'there is no building "igloo"'], ['building "T.2" kind=inn at="20,20" size="2x2"', 'on the map already'], ['homes on="Low Street" count=2', 'there is no street "Low Street" yet'], ['gate "T.9" wall="the moat" at="1,1"', 'there is no wall "the moat" yet'], ['wall "x" via="1,1"', 'two points']])('%s is refused', (l, why) => expect(() => laid(`${HAM}\n${l}`)).toThrow(why));
});

describe('reading a town', () => {
  test('a gate says its wall, its side and what guards it', () => expect(says(HAM, 'T.1')).toContain('on the west side of the wall, with a tower on each side'));
  test('a room below says what it is under, and is reached from inside', () => { const { f } = laid(HAM); expect(says(HAM, 'T.5')).toContain('Under T.3 Hall'); expect(f.ways).toContainEqual(expect.objectContaining({ a: 'T.3', b: 'T.5', long: 0 })); });
  test('a walk is as long as its streets, and no way is listed that goes round by another door', () => { const { ways } = laid(HAM).f, w = ways.find((x) => x.a === 'T.1' && x.b === 'T.2' || x.a === 'T.2' && x.b === 'T.1')!; expect(w.long).toBeGreaterThan(30); expect(w.long).toBeLessThan(90); expect(ways.some((x) => [x.a, x.b].sort().join() === 'T.1,T.3')).toBe(false); });
  test('a roof hides what is behind it', () => { expect(says(HAM, 'T.4')).toContain('T.2'); expect(says(`${HAM}\nbuilding "" kind=store at="17.6,16.4" size="1x9"`, 'T.4')).not.toMatch(/plain sight of[^.]*T\.2/); });
  test('it reads the same once written and opened again', () => { const { f } = laid(HAM), again = open(JSON.parse(text(f))); expect(write(again, 'T').places).toEqual(f.places); });
});

describe('what is wrong with a town', () => {
  test.each([
    ['street "Mill Lane" via="20,15 20,29"', 'Mill Lane meets the wall at 20.0,27.0, where it has no gate'], ['street "Wet Lane" via="2,2 2,28"', 'Wet Lane runs through water'],
    ['building "" kind=store at="12,15.6" size="3x3"', 'stand on each other'], ['building "" kind=store at="30,14" size="2x2"', 'High Street runs through'], ['building "" kind=home at="2,20" size="2x2"', 'stands in water'], ['building "" kind=home at="8,20" size="2x2"', 'stands across the wall'],
    ['building "T.9" "Hut" kind=hut at="33,22" size="2x2"', "no street comes within 50 feet of T.9's door"],
  ])('%s is a fault', (l, why) => expect(faults(`${HAM}\n${l}`).some((f) => f.includes(why)), faults(`${HAM}\n${l}`).join('; ')).toBe(true));
  test('a cavern is shut in by its rock', () => {
    const cave = `map "C" square="10 feet" land="30x20" town="yes" ground="solid"\nground cavern points="5,5 25,5 25,15 5,15" sharp="yes" rough=0\nstreet "Row" via="7,10 23,10"\nbuilding "C.1" "Den" kind=hall on="Row" at="12,8" size="3x2"`;
    expect(faults(cave)).toEqual([]); expect(faults(`${cave}\nbuilding "" kind=home at="24,12" size="3x2"`).join()).toContain('stands in solid rock'); expect(faults(`${cave}\nbuilding "C.2" "Rooms" kind=cut-rooms at="12,2.9" size="5x2"`).join()).not.toContain('solid rock');
  });
});

describe('holding a town to its brief', () => {
  const brief = (more: string) => `map "T" kind=town square="10 feet" {\nwall "palisade, 10 feet"\nplace "T.1"\nplace "T.2" size="40x30" kind="inn" side=inside\nplace "T.3"\nplace "T.4" size="50x60"\nplace "T.5" side=below\nway "T.3" "T.5" by=down\nway "T.1" out="K.1"\nway "T.2" "T.4" by=street\nmust water="west"\nmust gates=2\nmust seen="T.2,T.4"\n${more}\n}`;
  test('a town that gives all it asks has no faults', () => expect(faults(HAM, brief('must first="T.2" from="T.1"\nmust walk="T.1,T.3" least=100 most=400'))).toEqual([]));
  test.each([['place "T.8"', 'T.8 is not on the map'], ['place "T.2" size="90x30"', 'T.2 should be 90x30, and is 40x30'], ['place "T.2" kind="temple"', 'T.2 should be temple, and is inn'], ['place "T.2" side=outside', 'T.2 should stand outside the walls'], ['way "T.2" "T.4" by=down', 'T.4 should lie under T.2'], ['way "T.2" "T.3" by=street most=50', 'should be at most 50 feet'],
    ['way "T.4" out="Q.1"', 'T.4 should lead off the map to Q.1'], ['wall "stone, 20 feet"', 'it should have a wall: stone, 20 feet'], ['must homes=5', 'must have 5 homes or more: it has 0'], ['must unseen="T.2,T.4"', 'must hide T.4 from T.2'], ['must "the hall stands apart"', 'no answer says']])('%s is asked for in vain', (l, why) => expect(faults(HAM, brief(l)).some((f) => f.includes(why)), faults(HAM, brief(l)).join('; ')).toBe(true));
  const examples = '.claude/skills/town-design/examples/', known = existsSync(examples) ? readdirSync(examples).filter((n) => n.endsWith('.brief.kdl')) : [];
  for (const name of known) test(`the approved map of ${name} still meets its brief`, () => expect(faults(readFileSync(examples + name.replace('.brief', ''), 'utf8'), readFileSync(examples + name, 'utf8'))).toEqual([]), 60000);
});

describe('a town drawn', () => {
  const fit = { w: 700, h: 600, unit: 'px' as const };
  test('every code and street name finds room, and players see neither codes nor what is below', () => {
    const { map, f } = laid(HAM), all = page(map, f.places, { fit }), shown = page(map, f.places, { fit, players: true });
    expect(all.unplaced).toEqual([]); for (const s of ['T.1', 'T.5', 'High Street', 'Back Lane', 'Palisade', 'Cellar']) expect(all.svg).toContain(s); expect(shown.svg).not.toContain('T.5'); expect(shown.svg).not.toContain('Cellar');
  });
  test('on the table it comes in whole, and its roofs and walls stop sight', () => {
    const m = readRegion({ format: 'setting-tabletop', version: 3, setting: 's', title: 'S', region: 'T', name: 'Ham', rating: 'SAFE', die: 'd6', maps: [{ id: 'T.a', name: 'Ham', map: laid(HAM).f, keys: ['T.2', 'T.1'].map((code) => ({ code, name: code, note: '', x: 1, y: 1, creatures: [] })) }] }).maps[0]!;
    expect(m).toMatchObject({ land: { town: true, size: [40, 30] }, scale: { per: 10, unit: 'feet' } }); expect(m.items.filter((i) => i.t === 'house').length).toBeGreaterThan(3); expect(outlineSegs(m).length).toBeGreaterThan(10); expect(wayIn(m)).toEqual([9, 15]);
  });
});
