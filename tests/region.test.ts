import { describe, expect, test } from 'vitest';
import { readBackup } from '../src/lib/backup';
import { rect } from '../src/lib/geo';
import { newCampaign, newMap, type GameMap, type Item, type Key, type Pt } from '../src/lib/model';
import { write } from '../src/map/file';
import { isRegion, joinRegion, readRegion, wayIn } from '../src/lib/region';
import { ratio, regrid, sightOf } from '../src/lib/scale';
import { standing, stepTo } from '../src/lib/walk';

type Loose = Item extends infer I ? (I extends Item ? Omit<I, 'id'> : never) : never;
const file = (id: string, name: string, items: Loose[], over: Partial<GameMap>) => write({ ...newMap('square', name), ...over, items: items.map((i, n) => ({ ...i, id: `i${n}` }) as Item) }, id);
const key = (code: string, to: string[] = []) => ({ code, name: `Room ${code}`, note: `**${code}**`, to });
const mark = (n: string, x: number, y = 5): Loose => ({ t: 'key', n, name: '', note: '', x, y });
/** Two rooms that share a wall with a door in it, on squares of `per` feet, `aside` squares along. */
const rooms = (per = 5, aside = 0) => { const f = 5 / per, at = (x: number, y: number): Pt => [x * f + aside, y * f], put = (x: number, y: number) => { const [a, b] = at(x, y); return { x: a, y: b }; }; return file('HA', 'The Vault', [
  { t: 'shape', form: 'rect', of: 'HA.1', pts: rect(at(2, 2), at(8, 8)) }, { t: 'shape', form: 'rect', of: 'HA.2', pts: rect(at(8, 2), at(14, 8)) }, { t: 'wall', pts: [at(8, 2), at(8, 8)] }, { t: 'door', kind: 'door', a: 90, w: f, ...put(8, 5) },
  { ...mark('HA.1', 0), ...put(5, 5) }, { ...mark('HA.2', 0), ...put(11, 5) }, { t: 'symbol', kind: 'stairs-up', a: 0, s: f, ...put(5, 3) }, { t: 'symbol', kind: 'chest', a: 0, s: f, ...put(12, 3) }], { scale: { per, unit: 'feet' } }); };
const vault = (over = {}) => ({
  format: 'setting-tabletop', version: 3, setting: 'the-isle', title: 'The Isle', region: 'HA', name: 'The Vault', rating: 'DANGEROUS', die: 'd6',
  maps: [{ id: 'HA', name: 'The Vault', keys: [key('HA.1', ['E.1']), key('HA.2')], map: rooms() }], ...over,
});
const jungle = () => ({ ...vault(), region: 'E', name: 'The Jungle', rating: 'WILD',
  maps: [{ id: 'E', name: 'The Jungle', scale: { per: .25, unit: 'miles' }, keys: [key('E.1', ['HA.1']), key('E.2')], map: file('E', 'The Jungle', [mark('E.1', 8), mark('E.2', 12)], { scale: { per: .25, unit: 'miles' }, land: { base: 'jungle', size: [40, 20] } }) }] });
const keyed = (m: { items: { t: string }[] }) => m.items.filter((i) => i.t === 'key') as Key[];

describe('regions from a setting', () => {
  test('a dungeon comes in hidden, with its rooms keyed, its marks and the wall between its rooms', () => {
    const r = readRegion(vault()), m = r.maps[0]!;
    expect([r.name, m.name, m.source, m.fog.on, m.scale]).toEqual(['HA The Vault', 'HA The Vault', 'the-isle/HA', true, { per: 5, unit: 'feet' }]);
    expect(keyed(m)).toMatchObject([{ n: 'HA.1', name: 'Room HA.1', note: '**HA.1**', x: 5, y: 5 }, { n: 'HA.2' }]);
    expect(m.items.filter((i) => i.t === 'symbol').map((i: any) => i.kind).sort()).toEqual(['chest', 'stairs-up']);
    expect(stepTo(m, [7.5, 2.5], [8.5, 2.5])).toBe('wall'); expect(stepTo(m, [7.5, 4.5], [8.5, 4.5])).toMatchObject({ t: 'door' }); expect(stepTo(m, [4.5, 4.5], [5.5, 4.5])).toBe('free');
  });
  /** The vault as a setting with squares of `per` feet draws it. */
  const ruled = (per: number, over = {}, aside = 0) => { const v = vault(over); return { ...v, maps: [{ ...v.maps[0]!, map: rooms(per, aside) }] }; };
  test('a dungeon comes in on the squares its setting has, and the party sees as far on any', () => {
    const m = readRegion(ruled(10)).maps[0]!, rooms = m.items.filter((i) => i.t === 'shape');
    expect(m.scale).toEqual({ per: 10, unit: 'feet' }); expect(rooms[0]!.pts).toEqual([[1, 1], [4, 1], [4, 4], [1, 4]]); expect(keyed(m)[0]).toMatchObject({ x: 2.5, y: 2.5 });
    expect(stepTo(m, [3.5, 1.5], [4.5, 1.5])).toBe('wall'); expect(stepTo(m, [3.5, 2.5], [4.5, 2.5])).toMatchObject({ t: 'door' });
    expect([5, 10, 20].map((per) => readRegion(ruled(per)).maps[0]!.fog.radius * per)).toEqual([40, 40, 40]);
    expect([sightOf('square', { per: .25, unit: 'miles' }), sightOf('square', { per: 1, unit: 'miles' }), sightOf('hex', { per: 6, unit: 'miles' }), sightOf('square', { per: 2, unit: 'metres' })]).toEqual([4, 1, 1, 4]);
  });
  test('a map already here goes on the squares its setting has now, with everything on it where it was', () => {
    const c = newCampaign('x', readRegion(vault()).maps[0]!); c.maps = []; joinRegion(c, readRegion(vault())); const m = c.maps[0]!; c.mapId = m.id;
    m.items.push({ id: 'mine', t: 'pen', pts: [[2, 2], [4, 6]] }); m.fog.seen = { '2,2': 1, '3,2': 1, '9,5': 1 };
    c.actors = [['a', 4.5, 4.5], ['b', 5.5, 4.5]].map(([id, x, y]) => ({ id, name: id, letter: id, color: '#000000', side: 'party', fields: {}, note: '', mapId: m.id, x, y }) as any);
    const got = joinRegion(c, readRegion(ruled(10, { scales: { square: { per: 10, unit: 'feet' }, hex: { per: 2, unit: 'miles' }, round: 7 } }))), fresh = readRegion(ruled(10)).maps[0]!, now = c.maps[0]!;
    expect([got.added, got.regridded.length, got.stale.length, now.scale, now.fog.radius]).toEqual([0, 1, 0, fresh.scale, fresh.fog.radius]);
    expect(now.items.filter((i) => i.t === 'shape').map((i: any) => i.pts)).toEqual(fresh.items.filter((i) => i.t === 'shape').map((i: any) => i.pts)); expect(keyed(now).map((k) => [k.x, k.y])).toEqual(keyed(fresh).map((k) => [k.x, k.y]));
    expect(now.items.find((i) => i.id === 'mine')).toMatchObject({ pts: [[1, 1], [2, 3]] }); expect(Object.keys(now.fog.seen).sort()).toEqual(['1,1', '4,2']);
    const at = c.actors.map((a) => `${a.x},${a.y}`); expect(new Set(at).size).toBe(2); expect(at[0]).toBe('2.5,2.5');
    expect(c.scales).toEqual({ square: { per: 10, unit: 'feet' }, hex: { per: 2, unit: 'miles' } }); expect(readBackup(JSON.stringify(c)).scales).toEqual(c.scales);
    expect(joinRegion(c, readRegion(ruled(10))).regridded).toEqual([]);
    // Finer squares bring back what was seen, and a sheet its setting has since moved carries the drawing along.
    regrid(now, { per: 5, unit: 'ft' }, c.actors); expect(Object.keys(now.fog.seen).sort()).toEqual(['2,2', '2,3', '3,2', '3,3', '8,4', '8,5', '9,4', '9,5']);
    joinRegion(c, readRegion(ruled(10, {}, .5))); expect(now.items.find((i) => i.id === 'mine')).toMatchObject({ pts: [[1.5, 1], [2.5, 3]] });
    expect(standing(now, [3, 2.5], 1, [])).toHaveLength(1);
  });
  test('open country goes on other squares whole, and hexes from before are left alone', () => {
    const c = newCampaign('x', readRegion(jungle()).maps[0]!); c.maps = []; joinRegion(c, readRegion(jungle()));
    const mile = jungle(); mile.maps[0]!.scale = { per: 1, unit: 'miles' };
    expect(joinRegion(c, readRegion(mile)).regridded).toHaveLength(1); expect(c.maps[0]!.land).toEqual({ base: 'jungle', size: [10, 5] }); expect(keyed(c.maps[0]!)[0]).toMatchObject({ x: 2, y: 1.25 });
    const h = newCampaign('x', newMap('hex', 'Old')); Object.assign(h.maps[0]!, { source: 'the-isle/E', hexes: { '0,0': { t: 'forest' } } }); const was = h.maps[0]!.scale;
    const got = joinRegion(h, readRegion(jungle())); expect([got.added, got.regridded, got.stale.length, h.maps[0]!.kind, h.maps[0]!.scale]).toEqual([0, [], 1, 'hex', was]);
    expect(ratio({ per: 1, unit: 'miles' }, { per: 10, unit: 'feet' })).toBe(528); expect(ratio({ per: 1, unit: 'paces' }, { per: 10, unit: 'feet' })).toBeNaN();
  });
  test('a map that came in as a picture is told apart from the drawing its setting has now', () => {
    const c = newCampaign('x', readRegion(vault()).maps[0]!); c.maps = []; joinRegion(c, readRegion(vault()));
    Object.assign(c.maps[0]!, { image: { src: 'data:image/png;base64,AAAA', x: 0, y: 0, w: 20, h: 10, opacity: 1, locked: true, ground: true } });
    const got = joinRegion(c, readRegion(vault())); expect([got.added, got.stale]).toEqual([0, [c.maps[0]]]);
  });
  test('keys lead to the region next door whichever comes in first, and a region comes in once', () => {
    for (const order of [[vault(), jungle()], [jungle(), vault()]]) {
      const c = newCampaign('x', readRegion(vault()).maps[0]!); c.maps = [];
      for (const j of order) expect(joinRegion(c, readRegion(j)).added).toBe(1);
      const [ha, e] = ['HA', 'E'].map((id) => c.maps.find((m) => m.source === `the-isle/${id}`)!) as [any, any];
      expect(keyed(ha)[0]!.link).toBe(e.id); expect(keyed(e)[0]!.link).toBe(ha.id); expect(keyed(ha)[1]!.link).toBeUndefined(); expect(wayIn(ha)).toEqual([5, 5]);
      expect(joinRegion(c, readRegion(vault()))).toEqual({ first: ha.id, added: 0, regridded: [], stale: [] }); expect(c.maps).toHaveLength(2);
      c.mapId = ha.id; expect(readBackup(JSON.stringify(c)).maps).toEqual(JSON.parse(JSON.stringify(c.maps)));
    }
  });
  test('the setting\'s creatures come in with a region, and are brought up to date by the next', () => {
    const snake = (ad: string) => ({ name: 'Snake Man', ad, ma: 2, special: 'Bites.', numbers: '6', note: '*Humanoid*' }), held = vault({ creatures: [snake('2d6'), snake('9d6'), { ad: '1d6' }, null] });
    (held.maps[0]!.keys[0] as any).creatures = [{ name: 'Snake Man', count: '3-6' }, { name: 'Snake Man', count: '<b>' }];
    const r = readRegion(held), c = newCampaign('x', r.maps[0]!); c.maps = []; joinRegion(c, r);
    expect(c.creatures).toEqual([snake('2d6')]); expect(keyed(c.maps[0]!)[0]!.who).toEqual([{ name: 'Snake Man', count: '3-6' }, { name: 'Snake Man', count: '1' }]); expect(keyed(c.maps[0]!)[1]!.who).toBeUndefined();
    const back = readBackup(JSON.stringify(c)); expect([back.creatures, back.maps]).toEqual([c.creatures, JSON.parse(JSON.stringify(c.maps))]);
    joinRegion(c, readRegion({ ...jungle(), creatures: [snake('3d6')] })); expect(c.creatures).toEqual([snake('3d6')]);
    joinRegion(c, readRegion(vault())); expect(c.creatures).toHaveLength(1);
    // A map that came in before its creatures did learns who is met there, and keeps what was written on it.
    const late = newCampaign('x', r.maps[0]!); late.maps = []; joinRegion(late, readRegion(vault())); keyed(late.maps[0]!)[0]!.note = 'Mine.'; joinRegion(late, readRegion(held));
    expect(keyed(late.maps[0]!)[0]).toMatchObject({ note: 'Mine.', who: [{ count: '3-6' }, { count: '1' }] });
  });
  test('a note nobody changed takes the marks its setting has now, and a changed one stays', () => {
    const noted = (note: string) => readRegion(vault({ maps: [{ ...vault().maps[0]!, keys: ['HA.1', 'HA.2'].map((code) => ({ ...key(code), note })) }] }));
    const c = newCampaign('x', readRegion(vault()).maps[0]!); c.maps = []; joinRegion(c, noted('A lamp.\n\n**Cole:** Loud.\n\n**Sells:** Ale.')); keyed(c.maps[0]!)[1]!.note += ' Mine.';
    const now = '> A lamp.\n\n**Cole:** Loud.\n- Sells: Ale.'; joinRegion(c, noted(now)); expect(keyed(c.maps[0]!).map((k) => k.note)).toEqual([now, 'A lamp.\n\n**Cole:** Loud.\n\n**Sells:** Ale. Mine.']);
  });
  test('damaged and foreign files are refused, and what is sound is kept', () => {
    for (const bad of [null, {}, { format: 'solo-vtt' }]) { expect(isRegion(bad)).toBe(false); expect(() => readRegion(bad)).toThrow(); }
    expect(() => readRegion(vault({ version: 4 }))).toThrow('newer version'); expect(() => readRegion(vault({ version: 2 }))).toThrow('Open the region again'); expect(() => readRegion(vault({ maps: [{ id: 'x', picture: 'https://example.com/a.svg' }] }))).toThrow('no map');
    expect(readRegion(vault({ maps: [null, { id: 'q' }, { id: 'b', map: { rooms: 7 } }, vault().maps[0]] })).maps.map((m) => m.source)).toEqual(['the-isle/HA']);
  });
});
