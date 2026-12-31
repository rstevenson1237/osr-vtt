import { parse } from '@bgotink/kdl';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { hold } from '../src/map/brief';
import { groundAt, hexesOf } from '../src/map/country';
import type { Line } from '../src/map/design';
import { open, text, write } from '../src/map/file';
import { Country } from '../src/map/lay';
import { readRegion, regionBox, wayIn } from '../src/lib/region';
import { page } from '../src/map/page';
import { heightAt, reliefOf } from '../src/map/relief';
import { inSight } from '../src/map/survey';

const lines = (kdl: string): Line[] => { const one = (n: any): Line => ({ name: n.getName(), args: n.getArguments(), props: Object.fromEntries(n.getProperties()), children: (n.children?.nodes ?? []).map(one) }); return parse(kdl).nodes.map(one); };
const laid = (kdl: string) => { const d = new Country().run(lines(kdl)); return { d, map: d.map, f: write(d.map, d.id, { answers: d.answers }) }; };
const faults = (kdl: string, brief?: string) => { const { d, f } = laid(kdl); return hold(d.map, f, brief ? lines(brief)[0] : undefined, d.answers).faults; };

const VALE = `map "Vale" name="The Vale" square="1 mile" land="20x14" ground="grassland" step=100
ground water "Mere" points="9,5 13,4 15,7 12,9 8,8" sharp="yes" rough=0
ground forest "Wood" points="1,9 6,8 7,12 2,13"
region "A" "West" points="0,0 10,0 10,14 0,14" sharp="yes" rough=0
region "B" "East" points="10,0 20,0 20,14 10,14" sharp="yes" rough=0
rise "Beacon" at="17,3" high=800 wide=2
place "A.1" "Inn" at="3,3" mark=village
place "B.1" "Beacon" at="17,3" mark=tower
place "B.2" "Keep" at="17,11" mark=castle to="K"
road "Way" via="A.1 9,2.4 B.1"
river "Beck" via="3,1 5,4 9.4,6.4"`;
const ISLE = `map "Isle" square="1 mile" land="12x12" ground="deep-water" step=100
ground grassland "isle" points="3,3 9,3 9,9 3,9"
region "A" "Isle" points="1,1 11,1 11,11 1,11" at="6,5"
place "A.1" "Camp" at="6,6" mark=camp`;

describe('laying out country', () => {
  test('the last ground laid is what lies there', () => { const { map } = laid(VALE); expect(groundAt(map, 11, 6)).toBe('water'); expect(groundAt(map, 4, 11)).toBe('forest'); expect(groundAt(map, 5, 6)).toBe('grassland'); });
  test('a hill is as high as was asked, near enough, and level ground stays level', () => { const g = reliefOf(laid(VALE).map); expect(heightAt(g, 17, 3)).toBeGreaterThan(650); expect(heightAt(g, 17, 3)).toBeLessThan(850); expect(heightAt(g, 3, 6)).toBeLessThan(60); });
  test('a hollow in high ground does not sink the country round it', () => { const g = reliefOf(laid(`${VALE}\nsink at="17,3" deep=350 wide=1`).map); expect(heightAt(g, 17, 3)).toBeLessThan(700); expect(heightAt(g, 3, 6)).toBeGreaterThanOrEqual(0); });
  test('heights are the same once written and read again', () => { const { f, map } = laid(VALE), again = open(JSON.parse(text(f))); expect(heightAt(reliefOf(again), 16.4, 3.5)).toBeCloseTo(heightAt(reliefOf(map), 16.4, 3.5), -1); expect(write(again, f.id, f)).toEqual(f); });
  test('trees keep off the sea when a region holds some', () => { const { map } = laid(`${ISLE}\nground forest within="A" patches=6 size=2`); expect(groundAt(map, 1.6, 1.6)).toBe('deep-water'); expect(map.items.filter((i) => i.t === 'ground').length).toBeGreaterThan(3); });
  test('two edges drawn along each other stay together', () => expect(faults(VALE.replaceAll(' rough=0', ''))).toEqual([]));
  test.each([['ground moss points="1,1 2,2 3,1"', '"moss" is no ground'], ['place "Z" at="1,1" mark=ufo', 'there is no mark "ufo"'], ['rise at="3,3"', 'say high='], ['road via="Q.1 2,2"', 'there is no Q.1 yet'], ['dig', 'no such command']])('%s is refused', (l, why) => expect(() => laid(`${VALE}\n${l}`)).toThrow(why));
  test('a town may lie whole inside a wild region, named by its mark and not outlined; two that cross may not', () => {
    const town = (at: string) => `${VALE}\nregion "AA" "Town" points="${at}" sharp="yes" rough=0`, { map, f } = laid(town('2,2 4,2 4,4 2,4'));
    expect(faults(town('2,2 4,2 4,4 2,4'))).toEqual([]); expect(page(map, f.places, { fit: { w: 900, h: 600, unit: 'px' }, regions: true }).unplaced).toEqual([]);
    const dashes = (m: typeof map) => page(m, f.places, { fit: { w: 900, h: 600, unit: 'px' }, regions: true }).svg.split('stroke-dasharray').length; expect(dashes(map)).toBe(dashes(laid(VALE).map));
    expect(faults(town('9,2 11,2 11,4 9,4'))).toContain('A and AA lie over each other');
  });
  test('a change leaves what it does not name', () => { const { map, f } = laid(VALE), after = write(new Country(map, []).run(lines('move "A.1" to="4,4"')).map, 'Vale'); expect(after.places.find((p) => p.code === 'A.1')!.at).toEqual([4, 4]); expect(after.places.find((p) => p.code === 'B.2')).toMatchObject({ at: f.places.find((p) => p.code === 'B.2')!.at }); });
});

describe('reading country', () => {
  test('a road joins the places on it, with its length', () => { const { f } = laid(VALE); expect(f.ways.map((w) => [w.a, w.b])).toEqual([['A.1', 'B.1']]); expect(f.ways[0]!.long).toBeGreaterThanOrEqual(14); expect(f.ways[0]!.long).toBeLessThan(16); });
  test('a place says its region, its height and the way off the map', () => { const { f } = laid(VALE); expect(f.places.find((p) => p.code === 'B.1')!.says.join(' ')).toMatch(/feet above the lowest ground.*In B\./); expect(f.exits).toMatchObject([{ from: 'B.2', to: 'K' }]); });
  test('trees and hills hide, and height sees over', () => { const { map } = laid(VALE); expect(inSight(map, [17, 3], [17, 11])).toBe(true); const hidden = laid(`${VALE}\nground forest points="15,6 19,6 19,8 15,8"`).map; expect(inSight(hidden, [17, 9.5], [17, 4.9])).toBe(false); });
  test.each([['place "A.2" at="15,12"', 'A.2 stands outside A'], ['road "Ford" via="8,2 11,6.5 12,12"', 'Ford runs through water'], ['river "Sike" via="16,12 18,13"', 'Sike ends on dry land']])('%s is a fault', (l, why) => expect(faults(`${VALE}\n${l}`).some((x) => x.startsWith(why))).toBe(true));
});

describe('holding country to its brief', () => {
  const brief = (more: string) => `map "Vale" kind=terrain square="1 mile" land="20x14" {\nregion "A"\nregion "B"\nplace "A.1" in="A"\nplace "B.1"\nplace "B.2"\n${more}\n}`;
  test('a map that gives all it asks has no faults', () => expect(faults(VALE, brief('region "A" { ground "grassland, forest" least=90 }\nplace "B.1" least=600\nway "A" "B" by=road\nway "A" "B" by=open\nway "A.1" "B.1" by=road\nway "B.2" out="K"\nmust seen="B.1,B.2"\nmust walk="A.1,B.1" least=13 most=17\nmust apart="A.1,B.2" least=12'))).toEqual([]));
  test.each([['place "C.1"', 'C.1 is not on the map'], ['region "A" { ground "swamp" least=30 }', 'A should be at least 30% swamp, and is 0%'], ['place "A.1" on="water"', 'A.1 should stand on water, and stands on grassland'], ['place "A.1" least=500', 'A.1 should stand 500 feet up or more, and stands at 0'], ['way "A.1" "B.2" by=road', 'a road should join A.1 and B.2'], ['way "A.1" out="Z"', 'A.1 should lead off the map to Z'], ['must near="A.1,B.2" most=3', 'must keep A.1 and B.2 at most 3 miles apart: they are 16 miles apart'], ['must "be fair"', 'must be fair: no answer says how the map meets this']])('%s', (l, why) => expect(faults(VALE, brief(l))).toContain(why));
  const examples = '.claude/skills/terrain-design/examples/';
  test.each(readdirSync(examples).filter((n) => n.endsWith('.brief.kdl')))('the map of %s still meets its brief', (name) => expect(faults(readFileSync(examples + name.replace('.brief', ''), 'utf8'), readFileSync(examples + name, 'utf8'))).toEqual([]), 60000);
});

describe('drawing country', () => {
  const fit = { w: 600, h: 500, unit: 'px' as const };
  test('a whole map shows every code, and its regions alone show none but the ways under them', () => { const { map, f } = laid(VALE), all = page(map, f.places, { fit }), some = page(map, f.places, { fit, regions: true }); expect(all.unplaced).toEqual([]); expect(all.svg).toContain('>A.1<'); expect(some.svg).not.toContain('>A.1<'); expect(some.svg).toContain('B.2 to K'); expect(some.svg).toContain('>West<'); });
  test('places alone are drawn with the country round them', () => { const { map, f } = laid(VALE), { svg } = page(map, f.places, { fit, part: ['A.1', 'B.1'] }), [, w, h] = svg.match(/<svg[^>]* width="([\d.]+)" height="([\d.]+)"/)!; expect(+h! / +w!).toBeGreaterThan(.4); expect(svg).not.toContain('>B.2'); });
  test('a scale bar too short for one square says the part of it that it shows', () => { const { map, f } = laid(VALE), { svg } = page(map, f.places, { fit: { w: 1600, h: 1600, unit: 'px' }, part: ['A.1'] }), [bar] = [...svg.matchAll(/>([\d.]+) miles?</g)].map((m) => +m[1]!); expect(bar).toBeLessThan(1); expect(svg).toContain('1 square is 1 mile'); });
  test('one region is drawn from the same map, its squares as fine as asked', () => { const { map, f } = laid(VALE), one = page(map, f.places, { fit, part: ['A'], square: .5 }); expect(one.svg).toContain('1 square is 0.5 miles'); expect(one.svg).toContain('>A.1<'); expect(one.svg).not.toContain('>B.2'); });
  test('a region drawn alone names the town and the dungeon inside it', () => {
    const { map, f } = laid(`${VALE}\nregion "AA" "Town" points="2,2 4,2 4,4 2,4" sharp="yes" rough=0\nplace "BA" "Vaults" at="14,9" mark=ruin\nplace "B.3" "Stair" at="12,11" to="BA"`), of = (part?: string[]) => page(map, f.places, { fit, ...(part ? { part } : { regions: true }) });
    expect(of(['A']).svg).toContain('>AA Town<'); expect(of(['A']).svg).not.toContain('BA Vaults'); expect(of(['B']).svg).toContain('>BA Vaults<'); expect(of(['B']).svg).not.toContain('AA Town');
    expect(of().svg).toContain('>BA Vaults<'); expect(of().svg).not.toContain('B.3 to BA'); expect(of(['B']).svg).toContain('>B.3 to BA<'); for (const ask of [of(['A']), of(['B']), of()]) expect(ask.unplaced).toEqual([]);
  });
  test('players see no codes', () => { const { map, f } = laid(VALE); expect(page(map, f.places, { fit, players: true }).svg).not.toContain('>A.1<'); });
  test('it can be drawn in hexes, each of the ground at its middle', () => { const { map, f } = laid(`${ISLE}\nlook hexes=#true`); expect(hexesOf(map).filter((h) => h.kind === 'grassland').length).toBeGreaterThan(25); expect(page(map, f.places, { fit }).svg.length).toBeGreaterThan(5000); });
});

describe('open country on the table', () => {
  const file = (scale?: object) => ({ format: 'setting-tabletop', version: 3, setting: 's', title: 'S', region: 'B', name: 'East', rating: 'WILD', die: 'd6', maps: [{ id: 'B', name: 'East', map: laid(VALE).f, scale, keys: [{ code: 'B.2', name: 'Keep', note: 'Dark.', to: ['K'] }, { code: 'B.1', name: 'Beacon', note: 'Lit.', to: [] }] }] });
  test('a region comes in as its sheet, with its own places keyed and every region named', () => {
    const m = readRegion(file()).maps[0]!, keys = m.items.flatMap((i) => (i.t === 'key' ? [i.n] : []));
    expect(m).toMatchObject({ source: 's/B', region: 's/B', land: { size: [20, 14] }, fog: { on: false } }); expect(keys.sort()).toEqual(['A', 'B', 'B.1', 'B.2']); expect(regionBox(m)).toEqual([10, 0, 20, 14]); expect(wayIn(m)).toEqual([17, 3]);
  });
  test('a place the players do not know of starts hidden, and one they do does not', () => {
    const f = file(); Object.assign(f.maps[0]!.keys[0]!, { hidden: true }); const keys = readRegion(f).maps[0]!.items.flatMap((i) => (i.t === 'key' ? [i] : []));
    expect(keys.find((k) => k.n === 'B.2')!.hid).toBe(true); expect(keys.find((k) => k.n === 'B.1')!.hid).toBeUndefined();
  });
  test('it goes on the squares its setting asks for', () => { const m = readRegion(file({ per: 0.5, unit: 'miles' })).maps[0]!; expect(m).toMatchObject({ scale: { per: 0.5 }, land: { size: [40, 28] } }); expect(regionBox(m)).toEqual([20, 0, 40, 28]); });
});
