import { describe, expect, test } from 'vitest';
import { DOORS, LOOKS, OFTEN, SITES, STARTER_TABLES, SYMBOLS, TERRAIN, TOOLS, toolsFor } from '../src/lib/content';
import { floorOf, hexAt, hexesWithin, hexKey, inFloor } from '../src/lib/geo';
import { WET } from '../src/map/catalog';
import { batchNames, clockText, newCampaign, newMap, nextKey } from '../src/lib/model';
import { readBackup } from '../src/lib/backup';
import { sampleCampaign } from '../src/lib/sample';
import { entranceOf } from '../src/lib/walk';

/** How far two colours stand apart, as WCAG 2 counts it. */
const light = (c: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r! + .7152 * g! + .0722 * b!; };
const contrast = (a: string, b: string) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high! + .05) / (low! + .05); };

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
    for (const [a, b] of [['text', 'panel'], ['text', 'inset'], ['dim', 'panel'], ['dim', 'inset'], ['accent-text', 'accent'], ['panel', 'text'], ...['time', 'timers', 'danger'].flatMap((k) => [[k, 'panel'], [k, 'inset'], ['accent-text', k]])] as [string, string][]) expect(contrast(ui[a]!, ui[b]!), `${a} on ${b}`).toBeGreaterThanOrEqual(4.5);
  });
});

describe('the finished one to look round', () => {
  const [vault, vale] = sampleCampaign().maps;
  test('a party starts on its floor', () => expect(inFloor(floorOf(vault!.items), ...entranceOf(vault!))).toBe(true));
  test('its country is whole, of terrain that is known, with sites and rivers on its land', () => {
    const wet = (t?: string) => !t || WET.has(t), hexes = Object.entries(vale!.hexes);
    expect(hexes.map(([k]) => k).sort()).toEqual(hexesWithin([0, 0], 6).map(hexKey).sort());
    for (const [k, h] of hexes) { expect(TERRAIN.has(h.t!), k).toBe(true); if (h.c) { expect(SITES.some((s) => s.id === h.c), h.c).toBe(true); expect(wet(h.t), k).toBe(false); } }
    for (const i of vale!.items) if (i.t === 'river') for (const p of i.pts.slice(0, -1)) expect(wet(vale!.hexes[hexKey(hexAt(...p))]?.t), String(p)).toBe(false);
  });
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
