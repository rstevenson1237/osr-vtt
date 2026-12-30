import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bookTime, carried, differs, fromBook, readBook, sharedTime, toBook } from '../src/lib/book';
import { newCampaign, newMap, type Actor, type Campaign } from '../src/lib/model';

const shelf = new Map<string, string>();
beforeEach(() => { shelf.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => shelf.set(k, v) }); });
const hero = (over = {}) => ({ id: 'one', class: 'Fighter', name: 'Brannoc', level: 2, wounds: 0, madness: 0, luck: 0, coins: 40, armorType: {}, conditions: [], weapons: [], features: [], dice: Object.fromEntries(['combat', 'skill', 'magic'].map((k) => [k, { size: 'd6', pool: 2, ready: 2 }])), ...over });
const token = (over = {}): Actor => ({ id: 't', name: 'Brannoc', letter: 'B', color: '#000000', side: 'party', fields: { combat: '2/2d6', skill: '2/2d6', magic: '2/2d6', level: '2', wounds: '0/2', madness: '0/2', luck: '0/2', armor: 'None', conditions: '' }, note: '', x: 1, y: 1, sheet: 'one', ...over });
const table = (over: Partial<Campaign> = {}): Campaign => ({ ...newCampaign('The Isle', newMap('square', 'x'), 'action'), clock: 0, actors: [token()], ...over });
const keep = (j: object) => shelf.set('referee:isle', JSON.stringify({ version: 1, day: 1, time: null, notes: { 'A.1': [1] }, party: [hero()], ...j }));
const time = { region: 'HA', watch: 2, turn: 3, danger: 4, weather: { n: 2, until: 5 }, events: 1, met: '', last: { title: 'x', text: 'y' }, past: ['z'] };

describe('one clock', () => {
  it('says the same in both shapes', () => {
    const t = sharedTime({ day: 3, time }, 'isle'); expect(t.clock).toBe(2 * 1440 + 2 * 240 + 30); expect(t.passing).toMatchObject({ region: 'isle/HA', danger: 4 });
    expect(bookTime(t, 'isle')).toEqual({ day: 3, time: { ...time, timers: [], past: [] } });
  });
  it('leaves alone what the book does not tell apart', () => {
    const was = { clock: 485, timers: [], passing: { ...sharedTime({ day: 1, time }, 'other').passing! } }, kept = bookTime(was, 'isle');
    expect(kept.time.region).toBe(''); expect(sharedTime(kept, 'isle', was)).toEqual(was);
  });
});
describe('one campaign with the book in this browser', () => {
  it('takes the clock and the party from the book, and is the same object when they agree', () => {
    keep({ day: 2, party: [hero({ wounds: 3, name: 'Bran' })] });
    const c = fromBook(table(), 'isle'); expect(c.clock).toBe(1440); expect(c.actors[0]).toMatchObject({ name: 'Bran', down: true, x: 1 }); expect(c.actors[0]!.fields.wounds).toBe('3/2');
    expect(fromBook(c, 'isle')).toBe(c);
    keep({ day: 2, party: [hero({ wounds: 1 })] }); expect(fromBook(c, 'isle').actors[0]!.down).toBeUndefined();
  });
  it('writes only what changed at the table, and keeps the rest of the book', () => {
    keep({}); const was = table(), now = { ...was, clock: 240, actors: [token({ fields: { ...token().fields, wounds: '1/2' } })] }; toBook(was, now, 'isle');
    const j = JSON.parse(shelf.get('referee:isle')!); expect(j.party[0]).toEqual(hero({ wounds: 1 })); expect(j.notes).toEqual({ 'A.1': [1] }); expect(j.time.watch).toBe(1);
  });
  it('leaves a book that is in the cloud alone', () => {
    keep({ day: 9 }); shelf.set('referee:isle:cloud', '{}'); const c = table(); expect(readBook('isle')).toBeUndefined(); expect(fromBook(c, 'isle')).toBe(c);
    toBook(c, { ...c, clock: 10 }, 'isle'); expect(JSON.parse(shelf.get('referee:isle')!).day).toBe(9);
  });
  it('names what the two do not agree on', () => {
    expect(differs(table(), 'isle')).toEqual([]); keep({}); expect(differs(table(), 'isle')).toEqual([]);
    keep({ day: 2, party: [hero({ wounds: 1 })] }); expect(differs(table(), 'isle')).toEqual(['the clock', 'Brannoc']);
  });
  it('undo does not take back what the book changed', () => {
    const before = table(), was = { ...before, actors: [token({ x: 5 })] }; keep({ day: 2, party: [hero({ wounds: 1 })] }); const now = fromBook(was, 'isle'), step = carried(before, was, now);
    expect(step.clock).toBe(1440); expect(step.actors[0]).toMatchObject({ x: 1 }); expect(step.actors[0]!.fields.wounds).toBe('1/2');
  });
});
