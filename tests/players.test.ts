import { expect, test, vi } from 'vitest';
import { app } from '../src/lib/store.svelte';
import { newCampaign, newMap, MARKER, tableOf, type GameMap, type Shape } from '../src/lib/model';
import { changesIn, ordered, takenBack, undoable, withChanges } from '../src/lib/parts';
import { readBackup } from '../src/lib/backup';

vi.stubGlobal('window', globalThis);
const room = (id: string, x: number): Shape => ({ id, t: 'shape', form: 'rect', pts: [[x, 2], [x + 6, 2], [x + 6, 8], [x, 8]] });
const vault = (): GameMap => ({ ...newMap('square', 'The Vault'), id: 'own', source: 'isle/HA', items: [room('a', 2), room('b', 8), { id: 'k', t: 'key', n: '1', name: 'Hall', note: 'Secret.', x: 4.5, y: 4.5 }, { id: 's', t: 'door', kind: 'secret', x: 8, y: 4.5, a: 90, w: 1 }] });
function start(map = vault()) { app.demo = true; app.load(newCampaign('The Isle', map, 'action')); app.bring(); return map; }
const own = () => app.doc.maps.find((m) => m.id === 'own')!, theirs = () => app.doc.maps.find((m) => m.players)!, hero = () => app.doc.actors.find((a) => a.side === 'party')!;

test('the players get a blank map, with the party on it where the marker is on the referee\'s', () => {
  start(); const at = [hero().x, hero().y]; app.playersDraw();
  expect(app.map.id).toBe('own'); expect(app.map.items).toHaveLength(4); expect(theirs().items).toEqual([]);
  expect(tableOf(app.doc)).toBe(theirs().id); expect(hero()).toMatchObject({ mapId: theirs().id, x: at[0], y: at[1] }); expect(own().party).toEqual(at);
  expect(app.tokens.map((a) => a.id)).toEqual([MARKER]); expect(app.here.map((a) => a.id)).toEqual([hero().id]);
  app.walk(MARKER, [10.5, 4.5]); expect(own().party).toEqual([10.5, 4.5]); expect([hero().x, hero().y]).toEqual(at);
});
test('a blank map becomes the players\' own, and open country gives them hexes', () => {
  start({ ...newMap('square', 'Level 1'), id: 'own' }); app.playersDraw(); expect(app.doc.maps).toHaveLength(1); expect(own().players).toBe(true);
  start({ ...vault(), land: { base: 'grass', size: [40, 40] } }); app.playersDraw(); expect(theirs().kind).toBe('hex'); expect([hero().x, hero().y]).toEqual([0, 0]); expect(app.copied(own().items)).toEqual([]);
});
test('a copied room lies from the party as it lies from the marker, and rooms side by side meet', () => {
  start(); app.playersDraw(); app.place(hero().id, [24.5, 4.5]);
  const by = 24.5 - own().party![0]; app.copyAcross(own().items.filter((i) => i.id !== 'b'));
  expect(theirs().items).toHaveLength(1); expect((theirs().items[0] as Shape).pts[0]![0]).toBe(2 + by);
  // The party gathers a square off, and the next room still joins the last.
  app.walk(MARKER, [10.5, 4.5]); app.place(hero().id, [10.5 + by + 1, 5.5]); app.copyAcross(own().items.filter((i) => i.id === 'b'));
  expect((theirs().items[1] as Shape).pts[0]).toEqual([8 + by, 2]);
});
test('the referee takes the map back, and everybody comes to the marker', () => {
  start(); app.playersDraw(); app.walk(MARKER, [10.5, 4.5]); app.refereeDraws();
  expect(own()).not.toHaveProperty('drawn'); expect(own()).not.toHaveProperty('party'); expect(hero()).toMatchObject({ mapId: 'own', x: 10.5, y: 4.5 }); expect(app.map.id).toBe('own'); expect(theirs().players).toBe(true);
});
test('undo in a room leaves alone who draws a map and where the marker stands', () => {
  start(); const c = ordered(app.doc), named = ordered({ ...c, maps: c.maps.map((m) => ({ ...m, name: 'Crypt' })) }), step = undoable(changesIn(c, named), false);
  const played = ordered({ ...named, maps: named.maps.map((m) => ({ ...m, drawn: 'x', party: [1, 1] as [number, number] })) });
  expect(undoable(changesIn(named, played), false)).toEqual([]);
  expect(withChanges(played, takenBack(played, step)).maps[0]).toMatchObject({ name: 'The Vault', drawn: 'x', party: [1, 1] });
});
test('a backup keeps whose map is whose', () => {
  start(); app.playersDraw(); const c = readBackup(JSON.stringify(app.doc));
  expect(c.maps[0]).toMatchObject({ drawn: c.maps[1]!.id, party: own().party, laid: [0, 0] }); expect(c.maps[1]!.players).toBe(true);
});
test('a key on the referee\'s own map takes the marker and the party to the next place', () => {
  start(); const next: GameMap = { ...newMap('square', 'The Crypt'), id: 'next', items: [room('c', 20), { id: 'back', t: 'key', n: '1', name: '', note: '', x: 21.5, y: 3.5, link: 'own' }] };
  app.addMap(next); app.playersDraw(); const across = app.doc.maps.find((m) => m.id === 'next')!.drawn!; app.goTo('own'); app.playersDraw();
  app.travel('next'); expect(app.map.id).toBe('next'); expect(app.map.party).toEqual([21.5, 3.5]); expect(hero()).toMatchObject({ mapId: across, x: 21.5, y: 3.5 });
});
test('how the maps show is the campaign\'s, is no step to undo, and reaches a room and a backup', () => {
  start(); const c = app.doc; app.display('gridless', true); app.display('plain', true);
  const changes = changesIn(c, app.doc); expect(changes).toMatchObject([{ kind: 'state', at: ['display'], now: { gridless: true, plain: true } }]); expect(withChanges(c, changes)).toMatchObject({ gridless: true, plain: true });
  app.undo(); expect(app.doc.plain).toBe(true); expect(readBackup(JSON.stringify(app.doc))).toMatchObject({ gridless: true, plain: true });
  const on = app.doc; app.display('plain', false); expect(withChanges(on, changesIn(on, app.doc))).not.toHaveProperty('plain');
});
