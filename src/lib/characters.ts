// A character as setting_builder's sheet keeps it, shared by the book and the table: what differs between two states of one, and
// the few of its numbers that a token shows and changes. The rest of the sheet passes through here unread.
import { readDice } from './rules';
import { readSheet } from './sheets';
import type { Actor } from './model';

export type Character = Record<string, any> & { id: string };
/** Whole values, each by its path in the character. A value left out is taken away. */
export type Patch = { path: string[]; value?: unknown }[];

const POOLS = ['combat', 'skill', 'magic'], COUNTED = ['level', 'wounds', 'madness', 'luck'];
/** What a token shows of its character. Everything else on the token is the token's own. */
export const SHOWN = [...POOLS, ...COUNTED, 'armor', 'conditions'];

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  return isMap(a) && isMap(b) && [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
}

/** What to change in one to make it the other. A list, such as the equipment, is one value. */
export function patchOf(was: Record<string, unknown>, now: Record<string, unknown>, at: string[] = []): Patch {
  return [...new Set([...Object.keys(was), ...Object.keys(now)])].flatMap((k): Patch => {
    const a = was[k], b = now[k], path = [...at, k];
    if (same(a, b)) return [];
    if (isMap(a) && isMap(b)) return patchOf(a, b, path);
    return [b === undefined ? { path } : { path, value: copy(b) }];
  });
}
export function withPatch<T extends Record<string, unknown>>(c: T, patch: Patch): T {
  const out = copy(c);
  for (const { path, value } of patch) {
    let at: Record<string, unknown> = out;
    for (const k of path.slice(0, -1)) at = (isMap(at[k]) ? at[k] : (at[k] = {})) as Record<string, unknown>;
    const last = path[path.length - 1]!;
    if (value === undefined) delete at[last]; else at[last] = copy(value);
  }
  return out;
}

/** What a token shows of a character, in the words of the sheet fields in content/rules.kdl. */
export function shown(c: Character): { name: string; fields: Record<string, string>; down: boolean } | undefined {
  const s = readSheet(c), [wounds, level] = (s?.fields.wounds ?? '').split('/').map(Number);
  return s ? { name: s.name, fields: s.fields, down: wounds! > level! } : undefined;
}
/** What a change on the token changes in the character. What cannot be read changes nothing. */
export function fromToken(c: Character, name: string | undefined, fields: Record<string, string | undefined>): Patch {
  const now = copy(c), number = (v: string) => { const n = parseInt(v, 10); return n >= 0 ? Math.min(99, n) : undefined; };
  if (name) now.name = name;
  for (const [k, text = ''] of Object.entries(fields)) {
    if (POOLS.includes(k)) { const d = readDice(text); if (d && isMap(now.dice)) now.dice[k] = { ...(now.dice as any)[k], size: `d${d.sides}`, pool: d.all, ready: d.ready }; }
    else if (COUNTED.includes(k)) { const n = number(text); if (n !== undefined) now[k] = k === 'level' ? Math.min(9, Math.max(1, n)) : n; }
    else if (k === 'armor') now.armorType = { ...now.armorType, H: /heavy/i.test(text), L: /light/i.test(text), S: /shield/i.test(text) };
    else if (k === 'conditions') now.conditions = text.split(';').map((x) => x.trim()).filter(Boolean);
  }
  return patchOf(c, now);
}
/** What a change to a token changes in the character it shows. Without `was`, all that the token says. */
export function fromSheet(c: Character, was: Actor | undefined, now: Actor): Patch {
  return fromToken(c, was?.name === now.name ? undefined : now.name, Object.fromEntries(SHOWN.filter((k) => now.fields[k] !== undefined && was?.fields[k] !== now.fields[k]).map((k) => [k, now.fields[k]])));
}
/** A token with what it shows of its character. Being down of its wounds follows from them. */
export function dressed(a: Actor, c: Character): Actor {
  const s = shown(c); if (!s) return a;
  const hurt = ['level', 'wounds'].some((k) => a.fields[k] !== s.fields[k]);
  return { ...a, name: s.name, fields: { ...a.fields, ...s.fields }, down: s.down || (!hurt && a.down) || undefined };
}
