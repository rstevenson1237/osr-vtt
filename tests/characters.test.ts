import { describe, expect, test } from 'vitest';
import { fromToken, patchOf, shown, withPatch, type Character } from '../src/lib/characters';

const brannoc = (): Character => ({
  id: 'b1', class: 'Fighter', name: 'Brannoc', level: 3, xp: 10, wounds: 1, madness: 0, luck: 0, coins: 40, armor: 'Mail', armorType: { L: false, H: true, S: false },
  dice: { combat: { size: 'd8', pool: 2, ready: 1 }, skill: { size: 'd6', pool: 1, ready: 1 }, magic: { size: 'd4', pool: 1, ready: 1 } },
  weapons: ['Sword'], features: [], conditions: ['Afraid'], carried: [{ qty: '1', item: 'Rope', wt: '1' }],
});

describe('a character shared by a sheet and a token', () => {
  test('the difference between two states makes the one into the other', () => {
    const a = brannoc(), b: Character = { ...brannoc(), wounds: 2, dice: { ...a.dice, combat: { size: 'd8', pool: 2, ready: 0 } }, carried: [], share: 2 }; delete b.xp;
    const patch = patchOf(a, b);
    expect(patch.map((p) => p.path.join('.')).sort()).toEqual(['carried', 'dice.combat.ready', 'share', 'wounds', 'xp']);
    expect(withPatch(a, patch)).toEqual(b); expect(patchOf(a, brannoc())).toEqual([]); expect(a).toEqual(brannoc());
  });
  test('two people who change different things both get their way', () => {
    const was = brannoc(), sheet = patchOf(was, { ...was, coins: 5 }), table = fromToken(was, undefined, { wounds: '3/3', combat: '0/2d8' });
    expect(withPatch(withPatch(was, sheet), table)).toMatchObject({ coins: 5, wounds: 3, dice: { combat: { ready: 0, pool: 2, size: 'd8' } } });
  });
  test('what a token shows goes back into the character unchanged', () => {
    const c = brannoc(), s = shown(c)!;
    expect(s).toMatchObject({ name: 'Brannoc', down: false, fields: { combat: '1/2d8', wounds: '1/3', armor: 'Heavy', conditions: 'Afraid' } });
    expect(fromToken(c, s.name, s.fields)).toEqual([]);
    expect(shown({ ...c, wounds: 4 })!.down).toBe(true);
  });
  test('what a sheet cannot hold changes nothing', () => {
    expect(fromToken(brannoc(), '', { combat: 'lots', wounds: 'some', hp: '4/6' })).toEqual([]);
    expect(fromToken(brannoc(), 'Bran', { armor: 'Light, Shield', level: '12' })).toEqual(expect.arrayContaining([{ path: ['name'], value: 'Bran' }, { path: ['level'], value: 9 }, { path: ['armorType', 'S'], value: true }]));
  });
});
