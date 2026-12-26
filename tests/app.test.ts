import { describe, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DOORS, LOOKS, OFTEN, SITES, STARTER_TABLES, SYMBOLS, TERRAIN, TOOLS, toolsFor } from '../src/lib/content';
import { entranceOf, makeDungeon, makeRegion } from '../src/lib/generate';
import { ICONS } from '../src/atlas/terrain/hexes';
import { floorOf, hexAt, hexKey, inFloor, inRing } from '../src/lib/geo';
import { batchNames, clockText, newCampaign, newMap, nextKey } from '../src/lib/model';
import { readBackup } from '../src/lib/backup';
import { sampleCampaign } from '../src/lib/sample';

/** The contrast ratio of two colours by WCAG 2.2, from 1 to 21. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [a, b].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)))
    .map(([r, g, b]) => .2126 * r! + .7152 * g! + .0722 * b!).sort((x, y) => y - x) as [number, number];
  return (hi + .05) / (lo + .05);
}

describe('content', () => {
  test('no two tools share a key on the same map, and none takes a global one', () => {
    for (const kind of ['square', 'hex'] as const) { const k = toolsFor(kind).flat().map((t) => t.key); expect(new Set(k).size).toBe(k.length); for (const x of ['N', 'J', '1', '2', '3', '4']) expect(k).not.toContain(x); }
    expect(TOOLS.every((t) => t.hint)).toBe(true);
  });
  test('every symbol, site and terrain has its drawing', () => {
    for (const s of [...SYMBOLS, ...SITES]) expect(s.svg, s.id).toMatch(/</);
    for (const id of OFTEN) expect(SYMBOLS.some((s) => s.id === id), id).toBe(true);
    expect(TERRAIN.size).toBeGreaterThan(40); expect(DOORS.length).toBeGreaterThan(5); expect(STARTER_TABLES.every((t) => t.rows.length)).toBe(true);
  });
  test.each(LOOKS)('$label is readable', ({ ui }) => {
    for (const [a, b] of [['text', 'panel'], ['text', 'inset'], ['dim', 'panel'], ['dim', 'inset'], ['accent-text', 'accent'], ['panel', 'text']] as const) expect(contrast(ui[a]!, ui[b]!), `${a} on ${b}`).toBeGreaterThanOrEqual(4.5);
  });
});

describe('the map modules', () => {
  test('are as setting_builder has them: a change is made there, then `npm run atlas`', () => {
    const at = (file: string) => new URL(`../src/atlas/${file}`, import.meta.url), copied = JSON.parse(readFileSync(at('copied.json'), 'utf8')).files as Record<string, string>;
    for (const [file, sum] of Object.entries(copied)) expect(createHash('sha256').update(readFileSync(at(file))).digest('hex').slice(0, 16), file).toBe(sum);
  });
});

describe('maps made for you', () => {
  const ask = { seed: 12, rooms: 9, caves: 0.2, loops: 0.3, doors: 0.6 };
  const bare = (m: object) => JSON.stringify(m).replace(/"id":"[^"]*"/g, '');
  test('the same seed gives the same dungeon', () => expect(bare(makeDungeon(ask))).toBe(bare(makeDungeon(ask))));
  test('you start on the floor, whatever the settings', () => {
    for (let seed = 1; seed <= 25; seed++) { const m = makeDungeon({ seed, rooms: 3 + (seed % 20), caves: (seed % 5) / 4, loops: (seed % 3) / 2, doors: (seed % 4) / 3 }); expect(inFloor(floorOf(m.items), ...entranceOf(m)), `seed ${seed}`).toBe(true); }
  });
  test('every room can be reached, whatever the settings', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const m = makeDungeon({ seed, rooms: 3 + (seed % 22), caves: (seed % 5) / 4, loops: 0, doors: 1 }), rings = floorOf(m.items), keys = m.items.filter((i) => i.t === 'key');
      // One floor holds them all: every key stands inside the same outer ring.
      const outer = rings.filter((r) => keys.some((k) => inRing(r, k.x, k.y)));
      expect(keys.length, `seed ${seed}`).toBeGreaterThan(2); expect(outer.some((r) => keys.every((k) => inRing(r, k.x, k.y))), `seed ${seed}`).toBe(true);
    }
  });
  test('the same seed gives the same region', () => expect(bare(makeRegion(7, 6))).toBe(bare(makeRegion(7, 6))));
  test('regions are whole, use known terrain, and keep sites and rivers on their land', () => {
    const seen = new Set<string>();
    for (const [radius, count] of [[3, 37], [6, 127], [7, 169], [12, 469]] as const) for (let seed = 1; seed <= 6; seed++) {
      const m = makeRegion(seed, radius), at = `seed ${seed}, ${radius} hexes`, water = (t?: string) => !t || ['water', 'deep-water', 'reefs'].includes(t);
      expect(Object.keys(m.hexes), at).toHaveLength(count);
      for (const h of Object.values(m.hexes)) { seen.add(h.t!); expect(TERRAIN.has(h.t!), `${h.t}, ${at}`).toBe(true); if (h.c) expect(water(h.t), `${h.c}, ${at}`).toBe(false); }
      for (const i of m.items) if (i.t === 'river') for (const p of i.pts.slice(0, -1)) expect(water(m.hexes[hexKey(hexAt(...p))]?.t), `river, ${at}`).toBe(false);
    }
    for (const t of ['deep-water', 'mountains', 'forest-heavy']) expect(seen).toContain(t);
  });
  test('every terrain a region can choose is one here', () => { for (const id of ICONS.keys()) expect(TERRAIN.has(id), id).toBe(true); });
  test('a backup keeps deep water and beaches', () => {
    const c = newCampaign('x', { ...newMap('hex', 'y'), hexes: { '0,0': { t: 'deep-water' }, '1,0': { t: 'beach' } } });
    expect(readBackup(JSON.stringify(c)).maps[0]!.hexes).toEqual({ '0,0': { t: 'deep-water' }, '1,0': { t: 'beach' } });
  });
});

describe('damaged and hostile backups', () => {
  const good = (): any => JSON.parse(JSON.stringify(sampleCampaign()));
  test.each<[string, (c: any) => void]>([
    ['no actors', (c) => { c.actors = null; }], ['no timers', (c) => { c.timers = null; }], ['no log', (c) => { delete c.log; }], ['a wall without points', (c) => { c.maps[0].items.push({ t: 'wall', id: 'q' }); }],
    ['two things with one id', (c) => { c.maps[0].items.push({ ...c.maps[0].items[0] }); }], ['no fog', (c) => { c.maps[0].fog.seen = null; }], ['numbers that are not', (c) => { c.maps[0].items[0].pts = [[null, 1], ['a', 2], [3, 3]]; c.clock = 'soon'; }], ['nonsense throughout', (c) => { for (const k of Object.keys(c)) if (!['format', 'version', 'maps'].includes(k)) c[k] = 7; }],
  ])('%s', (_, spoil) => {
    const c = good(); spoil(c); const r = readBackup(JSON.stringify(c)), m = r.maps[0]!;
    expect(new Set(m.items.map((i) => i.id)).size).toBe(m.items.length); expect(m.items.length).toBeGreaterThan(20);
    for (const i of m.items) if ('pts' in i) expect(i.pts.flat().every(Number.isFinite)).toBe(true);
    for (const x of [r.actors, r.timers, r.log, r.tables, r.fields]) expect(Array.isArray(x)).toBe(true);
    expect(Number.isFinite(r.clock)).toBe(true); expect(floorOf(m.items).length).toBeGreaterThan(0);
  });
  test('a colour cannot carry a link', () => { const c = good(); c.actors[0].color = 'url(https://example.com/x.png)'; expect(readBackup(JSON.stringify(c)).actors[0]!.color).toMatch(/^#/); });
});

describe('campaigns', () => {
  test('a backup comes back whole', () => { const c = sampleCampaign(); expect(readBackup(JSON.stringify(c))).toEqual(JSON.parse(JSON.stringify(c))); });
  test('token pictures and picture floors come back, but only pictures held in the file', () => {
    const c = sampleCampaign(); c.actors[0]!.pic = 'data:image/png;base64,iVBORw0KGgo='; c.maps[0]!.image = { src: 'data:image/png;base64,iVBORw0KGgo=', x: 0, y: 0, w: 5, h: 5, opacity: 1, locked: true, ground: true, lines: true };
    expect(readBackup(JSON.stringify(c))).toEqual(JSON.parse(JSON.stringify(c)));
    for (const bad of ['https://example.com/a.png', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,AA");background:url(x']) { c.actors[0]!.pic = bad; expect(readBackup(JSON.stringify(c)).actors[0]!.pic).toBeUndefined(); }
  });
  test('a wrong or newer file is refused in plain words', () => {
    for (const s of ['', '{}', 'not json', '{"format":"solo-vtt","maps":[]}']) expect(() => readBackup(s)).toThrow('not an OSR VTT backup');
    expect(() => readBackup(JSON.stringify({ ...newCampaign('x', newMap('square', 'y')), version: 99 }))).toThrow('newer version');
  });
  test('a backup cannot make the browser fetch a picture from elsewhere', () => {
    const c: any = sampleCampaign(); c.maps[0].image = { src: 'https://example.com/a.png', x: 0, y: 0, w: 1, h: 1, opacity: 1 }; c.maps[0].items.push({ t: 'nonsense' });
    const m = readBackup(JSON.stringify(c)).maps[0]!; expect(m.image).toBeUndefined(); expect(m.items.some((i: any) => i.t === 'nonsense')).toBe(false);
  });
  test('names, numbers and clocks', () => {
    expect(batchNames('Goblin', 3, ['Goblin 1'])).toEqual(['Goblin 2', 'Goblin 3', 'Goblin 4']);
    expect(nextKey({ ...newMap('square', 'x'), items: [{ id: 'a', t: 'key', n: '4', name: '', note: '', x: 0, y: 0 }] })).toBe('5');
    expect(clockText(580, false)).toBe('Day 1, 09:40'); expect(clockText(1440 + 480, true)).toContain('Day 2');
  });
});
