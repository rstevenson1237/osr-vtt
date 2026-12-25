import { describe, expect, test } from 'vitest';
import { readBackup } from '../src/lib/backup';
import { hexAt, hexKey } from '../src/lib/geo';
import { newCampaign, type Key } from '../src/lib/model';
import { isRegion, joinRegion, readRegion, wayIn } from '../src/lib/region';
import { ratio, regrid, sightOf } from '../src/lib/scale';
import { standing, stepTo } from '../src/lib/walk';

const room = (id: string, x: number, over = {}) => ({ id, shape: 'rect', x, y: 2, w: 6, h: 6, number: false, label: id, ...over });
const key = (code: string, x: number, to: string[] = []) => ({ code, name: `Room ${code}`, note: `**${code}**`, x, y: 5, to });
/** Two rooms that share a wall with a door in it. */
const vault = (over = {}) => ({
  format: 'setting-tabletop', version: 1, setting: 'the-isle', title: 'The Isle', region: 'HA', name: 'The Vault', rating: 'DANGEROUS', die: 'd6',
  maps: [{ id: 'HA', name: 'The Vault', cols: 20, rows: 12, scale: { per: 5, unit: 'feet' }, keys: [key('HA.1', 5, ['E.1']), key('HA.2', 11)],
    dungeon: { id: 'HA', version: 2, seed: 1, cols: 20, rows: 12, grid: { show: true }, style: { wall: 1.5 }, scale: { perCell: 5, unit: 'ft' }, rooms: [room('HA-1', 2, { exits: [{ kind: 'stairs-up', side: 'n', text: 'Up' }] }), room('HA-2', 8)], corridors: [],
      connections: [{ a: 'HA-1', b: 'HA-2', at: [8, 5], kind: 'door' }], overlay: { labels: [], symbols: [{ kind: 'chest', x: 12, y: 3 }, { kind: 'nonsense', x: 1, y: 1 }] } } }], ...over,
});
const jungle = () => ({ ...vault(), region: 'E', name: 'The Jungle', rating: 'WILD',
  maps: [{ id: 'E', name: 'The Jungle', cols: 40, rows: 20, scale: { per: .25, unit: 'miles' }, picture: '<svg xmlns="http://www.w3.org/2000/svg"></svg>', keys: [key('E.1', 8, ['HA.1']), key('E.2', 12)] }] });
const keyed = (m: { items: { t: string }[] }) => m.items.filter((i) => i.t === 'key') as Key[];

describe('regions from a setting', () => {
  test('a dungeon comes in hidden, with its rooms keyed, its marks and the wall between its rooms', () => {
    const r = readRegion(vault()), m = r.maps[0]!;
    expect([r.name, m.name, m.source, m.fog.on, m.scale]).toEqual(['HA The Vault', 'HA The Vault', 'the-isle/HA', true, { per: 5, unit: 'feet' }]);
    expect(keyed(m)).toMatchObject([{ n: 'HA.1', name: 'Room HA.1', note: '**HA.1**', x: 5, y: 5 }, { n: 'HA.2' }]);
    expect(m.items.filter((i) => i.t === 'symbol').map((i: any) => i.kind).sort()).toEqual(['chest', 'stairs-up']);
    expect(stepTo(m, [7.5, 2.5], [8.5, 2.5])).toBe('wall'); expect(stepTo(m, [7.5, 4.5], [8.5, 4.5])).toMatchObject({ t: 'door' }); expect(stepTo(m, [4.5, 4.5], [5.5, 4.5])).toBe('free');
  });
  test('a region outdoors is a picture to walk on, lined up with its squares', () => {
    const m = readRegion(jungle()).maps[0]!;
    expect(m.fog.on).toBe(false); expect(m.scale).toEqual({ per: .25, unit: 'miles' });
    expect(m.image).toMatchObject({ x: 0, y: 0, w: 40, h: 20, ground: true, locked: true }); expect(atob(m.image!.src.split(',')[1]!)).toContain('<svg');
  });
  test('a region drawn in hexes is a hex map that can be painted, its places on their hexes', () => {
    const wood = { ...jungle(), maps: [{ id: 'E', name: 'The Jungle', scale: { per: 1, unit: 'miles' }, hexes: { '3,2': 'jungle-heavy', '4,2': 'deep-water', '5,x': 'forest', '5,2': 'nonsense' },
      rivers: [[[4.5, 6], [6, 7]], 'x'], roads: [[[4.5, 6], [5, 5]]], border: [[4, 5], [7, 5], [7, 8], [4, 5]], keys: [{ ...key('E.1', 4.5, ['HA.1']), y: 6.06 }] }] };
    const r = readRegion(wood), m = r.maps[0]!;
    expect([m.kind, m.image, m.fog.on, m.scale, m.source]).toEqual(['hex', undefined, false, { per: 1, unit: 'miles' }, 'the-isle/E']);
    expect(m.hexes).toEqual({ '3,2': { t: 'jungle-heavy' }, '4,2': { t: 'deep-water' } });
    expect(m.items.map((i) => i.t).sort()).toEqual(['key', 'pen', 'river', 'road']); expect(m.hexes[hexKey(hexAt(...wayIn(m)))]).toBeDefined();
    const c = newCampaign('x', m); c.maps = []; joinRegion(c, r); joinRegion(c, readRegion(vault()));
    expect(keyed(c.maps[0]!)[0]!.link).toBe(c.maps[1]!.id); c.mapId = c.maps[0]!.id; expect(readBackup(JSON.stringify(c)).maps).toEqual(JSON.parse(JSON.stringify(c.maps)));
    expect(readRegion({ ...wood, maps: [{ ...wood.maps[0], hexes: {} }, vault().maps[0]] }).maps).toHaveLength(1);
  });
  /** The vault as a setting with squares of `per` feet writes it: artgen's file in its own cells, and the rest in squares. */
  const ruled = (per: number, over = {}) => { const v = vault({ version: 2, ...over }), m = v.maps[0]!, f = 5 / per; return { ...v, maps: [{ ...m, cols: m.cols * f, rows: m.rows * f, scale: { per, unit: 'feet' }, keys: m.keys.map((k) => ({ ...k, x: k.x * f, y: k.y * f })) }] }; };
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
    const aside = ruled(10); aside.maps[0]!.keys.forEach((k) => { k.x += .5; }); joinRegion(c, readRegion(aside)); expect(now.items.find((i) => i.id === 'mine')).toMatchObject({ pts: [[1.5, 1], [2.5, 3]] });
    expect(standing(now, [3, 2.5], 1, [])).toHaveLength(1);
  });
  test('a picture goes on other squares whole, and painted hexes of another size are left alone', () => {
    const c = newCampaign('x', readRegion(jungle()).maps[0]!); c.maps = []; joinRegion(c, readRegion(jungle()));
    const mile = jungle(); Object.assign(mile.maps[0]!, { cols: 10, rows: 5, scale: { per: 1, unit: 'miles' } }); mile.maps[0]!.keys.forEach((k) => { k.x /= 4; k.y /= 4; });
    expect(joinRegion(c, readRegion(mile)).regridded).toHaveLength(1); expect(c.maps[0]!.image).toMatchObject({ x: 0, y: 0, w: 10, h: 5 }); expect(keyed(c.maps[0]!)[0]).toMatchObject({ x: 2, y: 1.25 });
    const hexes = (per: number) => ({ ...jungle(), maps: [{ id: 'E', name: 'The Jungle', scale: { per, unit: 'miles' }, hexes: { '0,0': 'forest' }, keys: [] }] });
    const got = joinRegion(c, readRegion(hexes(1))); expect([got.regridded, got.stale.length, c.maps[0]!.kind]).toEqual([[], 1, 'square']);
    const h = newCampaign('x', readRegion(hexes(1)).maps[0]!); h.maps = []; joinRegion(h, readRegion(hexes(1))); expect(joinRegion(h, readRegion(hexes(2))).stale).toHaveLength(1); expect(h.maps[0]!.scale.per).toBe(1);
    expect(ratio({ per: 1, unit: 'miles' }, { per: 10, unit: 'feet' })).toBe(528); expect(ratio({ per: 1, unit: 'paces' }, { per: 10, unit: 'feet' })).toBeNaN();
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
  test('damaged and foreign files are refused, and what is sound is kept', () => {
    for (const bad of [null, {}, { format: 'solo-vtt' }]) { expect(isRegion(bad)).toBe(false); expect(() => readRegion(bad)).toThrow(); }
    expect(() => readRegion(vault({ version: 3 }))).toThrow('newer version'); expect(() => readRegion(vault({ maps: [{ id: 'x', cols: 5, rows: 5, picture: 'https://example.com/a.svg' }] }))).toThrow('no map');
    expect(readRegion(vault({ maps: [null, { id: 'q', cols: 1e9, rows: 1 }, { id: 'b', cols: 5, rows: 5, dungeon: { rooms: 7 } }, vault().maps[0]] })).maps.map((m) => m.source)).toEqual(['the-isle/HA']);
  });
});
