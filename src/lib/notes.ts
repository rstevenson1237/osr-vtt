// Notes are plain text with a few marks: # heading, **bold**, *italic*, "- " a list, "> " read aloud.
// A location from a setting is written in the same marks (setting_builder's tools/tabletop.py) and set as its page in the book is.
import { entryOf, rollOf, whoOf, type Cites, type Ref } from './cites';

/** What a note can open: the book's entries, whose inhabitants it may name, and the locations there are. */
export interface Links { cites: Cites | null; at: string; place: (code: string) => boolean }
const NONE: Links = { cites: null, at: '', place: () => false };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const marks = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
const LIST = /^[-*] /, ALOUD = /^> ?/, LABEL = /^\*\*[^*]+:\*\*/, EXIT = / -> /;
// (Quest: Title) or (Neutral, 10, Bestiary: Title), (Table, d20), A.2, and a region's code alone in brackets.
const NAMED = /\(((?:[^():]*, *)?)([A-Z][A-Za-z ]*?)( *: *)([^()]+)\)|\(([^(),]+)(, *)(d\d+)\)|\b[A-Z]{1,2}\.\d+\b|(?<![\w)])\([A-Z]{1,2}\)(?![\w(])/g;

const link = (r: Ref, text: string) => `<a href="#" class="link" data-kind="${r.kind}" data-table="${esc(r.table)}" data-title="${esc(r.title)}">${esc(text)}</a>`;
const placeIn = (s: string, l: Links) => s.replace(/\b[A-Z]{1,2}\.\d+\b/g, (code) => (code !== l.at && l.place(code) ? `\u0001${code}\u0002` : code));

/** A line of text with its marks set, and what it names made to open. */
function inline(s: string, l: Links): string {
  const held: string[] = [], keep = (html: string) => `\u0000${held.push(html) - 1}\u0000`;
  const named = s.replace(/[\u0000-\u0002]/g, '').replace(NAMED, (all: string, before: string | undefined, table: string, colon: string, title: string, rolled: string | undefined, comma: string, die: string) => {
    const r = !l.cites ? null : table ? entryOf(l.cites, table, title) : rolled ? rollOf(l.cites, rolled, die) : null;
    if (r) return keep(table ? `(${esc(before ?? '')}${esc(table + colon)}${link(r, title)})` : `(${link(r, rolled!)}${esc(comma + die)})`);
    const region = /^\(([A-Z]{1,2})\)$/.exec(all)?.[1];
    return region && l.place(region) ? `(\u0001${region}\u0002)` : placeIn(all, l);
  }).replace(/\u0001([^\u0002]*)\u0002/g, (_, code: string) => keep(link({ kind: 'place', table: '', title: code }, code)));
  return marks(named).replace(/\u0000(\d+)\u0000/g, (_, n: string) => held[+n]!);
}

/** The first line under a label, whose name opens whoever lives there. */
function label(s: string, l: Links): string {
  const head = /^\*\*([^*]+):\*\*/.exec(s); if (!head) return inline(s, l);
  const who = l.cites && whoOf(l.cites, l.at, head[1]!);
  return `<strong class="label">${who ? link(who, head[1]!) : esc(head[1]!)}:</strong>${inline(s.slice(head[0].length), l)}`;
}

/** One line of a list. Under a label, its own words up to a colon are set apart, and a way out is boxed. */
function entry(s: string, labelled: boolean, l: Links): string {
  if (labelled && EXIT.test(s)) return `<li class="exit">${inline(s, l).replace(' -&gt; ', ' → ')}</li>`;
  const head = labelled ? /^[^:*]+:(?= )/.exec(s)?.[0] : undefined, rest = s.slice(head?.length ?? 0);
  const kind = head === 'Fights as:' && l.cites ? entryOf(l.cites, 'Bestiary', rest) : null;
  return `<li>${head ? `<b>${esc(head)}</b>` : ''}${kind ? ` ${link(kind, kind.title)}` : inline(rest, l)}</li>`;
}

function paragraph(lines: string[], l: Links): string {
  const text = lines.join('\n'), kind = /^\(([^()]+)\) \*([^*]+)\*$/.exec(text);
  if (kind) return `<p class="tags"><span class="kind">${esc(kind[1]!)}</span> <em>${esc(kind[2]!.split(/,\s*/).join(' · '))}</em></p>`;
  if (/^\*[^*]+\*$/.test(text)) return `<p class="aside">${inline(text, l)}</p>`;
  return `<p>${lines.map((x, i) => (i ? inline(x, l) : label(x, l))).join('<br>')}</p>`;
}

/** A note as HTML, in the pieces that a card can open between. Every character of it is escaped before any mark becomes a tag. */
export function noteParts(note: string, l: Links = NONE): string[] {
  return note.split(/\n{2,}/).flatMap((block) => {
    const h = /^#{1,3} (.+)$/.exec(block); if (h) return [`<h4>${inline(h[1]!, l)}</h4>`];
    const lines = block.split('\n'), labelled = LABEL.test(block), sort = (x: string) => (LIST.test(x) ? 'list' : ALOUD.test(x) ? 'aloud' : 'text'), out: string[] = [];
    for (let i = 0; i < lines.length;) {
      const run = sort(lines[i]!), from = i; while (i < lines.length && sort(lines[i]!) === run) i++;
      const own = lines.slice(from, i);
      out.push(run === 'list' ? `<ul>${own.map((x) => entry(x.slice(2), labelled, l)).join('')}</ul>` : run === 'aloud' ? `<blockquote>${own.map((x) => inline(x.replace(ALOUD, ''), l)).join('<br>')}</blockquote>` : paragraph(own, l));
    }
    return out;
  });
}
export const noteHtml = (note: string, l?: Links) => noteParts(note, l).join('');

/** A note on one line, without its marks. */
export const plain = (note: string) => note.replace(/^(> ?|[-*] )/gm, '').replace(/[*#]/g, '');

/** A location's note as settings wrote it before they marked what is read aloud and kept each Feature's lines and each exit in a list. */
export const unmarked = (note: string) => note.replace(/^> /gm, '')
  .replace(/^\*\*Exits:\*\*\n- ([^]*)$/m, (_, ways: string) => `**Exits:** ${ways.replace(/\n- /g, ', ')}`)
  .replace(/\n- ([^:\n]+:)/g, '\n\n**$1**');
