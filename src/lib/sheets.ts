// Characters as setting_builder's Party page keeps them, for the tokens that show them. Only ever read. Nothing in a sheet is trusted, and nothing is written back.
import type { Actor } from './model';

export interface Sheet { ref: string; name: string; fields: Record<string, string>; note: string }
const str = (v: unknown, most = 200) => (typeof v === 'string' ? v.trim().slice(0, most) : '');
const int = (v: unknown, or: number, lo: number, hi: number) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, n)) : or; };
const list = (v: unknown): any[] => (Array.isArray(v) ? v.slice(0, 200) : []);

/** One character as the Party page keeps it, or null when it is something else. */
export function readSheet(c: any): Sheet | null {
  if (!c || typeof c !== 'object' || !c.dice || typeof c.dice !== 'object') return null;
  const level = int(c.level, 1, 1, 9), armor = c.armorType ?? {};
  const dice = (k: string) => { const d = c.dice[k] ?? {}, all = int(d.pool, 1, 0, 20), size = /^d(4|6|8|10|12)$/.test(d.size) ? d.size : 'd6'; return `${int(d.ready, all, 0, all)}/${all}${size}`; };
  const about = [str(c.title), [str(c.class), `level ${level}`].filter(Boolean).join(', ')].filter(Boolean).join('. ');
  const lines = (label: string, all: string[]) => (all.length ? [`**${label}:** ${all.join(', ')}`] : []);
  return {
    ref: str(c.id, 60), name: str(c.name) || str(c.class) || 'Unnamed',
    fields: {
      combat: dice('combat'), skill: dice('skill'), magic: dice('magic'), level: String(level),
      wounds: `${int(c.wounds, 0, 0, 99)}/${level}`, madness: `${int(c.madness, 0, 0, 99)}/${level}`, luck: `${int(c.luck, 0, 0, 99)}/${level}`,
      armor: [armor.H ? 'Heavy' : armor.L ? 'Light' : '', armor.S ? 'Shield' : ''].filter(Boolean).join(', ') || 'None',
      conditions: list(c.conditions).map((x) => str(x)).filter(Boolean).join('; '),
    },
    note: [about, ...lines('Weapons', list(c.weapons).map((x) => str(x)).filter(Boolean)), ...lines('Features', list(c.features).map((f) => str(f?.name)).filter(Boolean))].join('\n\n'),
  };
}
export const isSheetFile = (j: any): boolean => j?.kind === 'character' && !!j.character;

/** The token a sheet was brought in as before. */
export const tokenOf = (actors: Actor[], s: Pick<Sheet, 'ref'>) => (s.ref ? actors.find((a) => a.sheet === s.ref) : undefined);
