// What the names and codes in a location's notes open, as they do in the book: a setting's entries, a row rolled on one of its
// tables, who lives somewhere, and other locations. The book lists them in cites.json, which setting_builder writes in tools/build_site.py; a change to the format is a change to both.

export type Ref = { kind: 'entry' | 'roll' | 'who' | 'place'; table: string; title: string };
interface Card { html: string; page?: string; role?: string }
export interface Cites { entry: Record<string, Record<string, Card>>; roll: Record<string, Record<string, string>>; who: Record<string, Record<string, Card>>; pages: Record<string, string> }

const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, any>;
export const citesFrom = (j: unknown): Cites => { const { entry, roll, who, pages } = obj(j); return { entry: obj(entry), roll: obj(roll), who: obj(who), pages: obj(pages) }; };
const has = (o: object | undefined, k: string) => !!o && Object.hasOwn(o, k);

/** The thing a note names, where the book has it. A table answers to its name or to the name less a final s, as (Quest: The Iron Barge). */
export function entryOf(c: Cites, table: string, title: string): Ref | null {
  const t = Object.keys(c.entry).find((x) => [x, x.replace(/s$/, '')].some((n) => n.toLowerCase() === table.trim().toLowerCase()));
  return t && has(c.entry[t], title.trim()) ? { kind: 'entry', table: t, title: title.trim() } : null;
}
export const rollOf = (c: Cites, table: string, die: string): Ref | null => (has(c.roll, table.trim()) ? { kind: 'roll', table: table.trim(), title: die } : null);
export const whoOf = (c: Cites, at: string, name: string): Ref | null => (has(c.who, at) && has(c.who[at], name) ? { kind: 'who', table: at, title: name } : null);

export const cardOf = (c: Cites, r: Ref): Card | undefined => (r.kind === 'entry' ? c.entry : r.kind === 'who' ? c.who : {})[r.table]?.[r.title];
/** A roll table's row for a number on its die, going round again where the die is the larger. */
export function rowOf(c: Cites, table: string, n: number): string { const rows = c.roll[table] ?? {}, keys = Object.keys(rows); return rows[n] ?? rows[keys[(n - 1) % keys.length]!] ?? ''; }

/** What a link in one of the book's cards opens: a card of its own, a location, or else its page in the book. */
export function linked(href: string, cite: string | undefined, table = '', title = '', die = ''): Ref | null {
  if (cite === 'roll') return { kind: 'roll', table, title: `d${die}` };
  if (cite) return { kind: 'entry', table, title };
  const place = /^region\/([A-Z]+)\/(\d+|index)\.html$/.exec(href); return place ? { kind: 'place', table: '', title: place[2] === 'index' ? place[1]! : `${place[1]}.${place[2]}` } : null;
}

const TAGS = new Set(['H4', 'TABLE', 'TBODY', 'TR', 'TH', 'TD', 'P', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'CODE', 'UL', 'OL', 'LI', 'BR', 'A']);
const KEPT = new Set(['class', 'colspan', 'href', 'data-cite', 'data-table', 'data-title', 'data-die']);
/** A card of the book's as it may be shown here: text, tables and links, and nothing that could run. */
export function safe(html: string): { html: string; text: string } {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  for (const el of [...body.querySelectorAll('*')]) {
    if (!TAGS.has(el.tagName)) { el.remove(); continue; }
    for (const a of [...el.attributes]) if (!KEPT.has(a.name) || (a.name === 'href' && /^\s*[a-z][\w+.-]*:|^\s*\/\//i.test(a.value))) el.removeAttribute(a.name);
  }
  const text = [...body.querySelectorAll('tr')].map((r) => [...r.children].map((x) => x.textContent!.trim()).join(': ')).join('. ');
  return { html: body.innerHTML, text };
}
