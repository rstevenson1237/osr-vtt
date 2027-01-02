// Notes are plain text with a few marks: # heading, **bold**, *italic*, "- " a list, "> " read aloud.
// A location from a setting is written in the same marks (setting_builder's tools/tabletop.py) and set as its page in the book is.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
const LIST = /^[-*] /, ALOUD = /^> ?/, LABEL = /^\*\*[^*]+:\*\*/, EXIT = / -> /;

const label = (s: string) => inline(s).replace(/^<strong>/, '<strong class="label">');

/** One line of a list. Under a label, its own words up to a colon are set apart, and a way out is boxed. */
function entry(s: string, labelled: boolean): string {
  if (labelled && EXIT.test(s)) return `<li class="exit">${inline(s).replace(' -&gt; ', ' → ')}</li>`;
  const head = labelled ? /^[^:*]+:(?= )/.exec(s)?.[0] : undefined;
  return `<li>${head ? `<b>${esc(head)}</b>${inline(s.slice(head.length))}` : inline(s)}</li>`;
}

function paragraph(lines: string[]): string {
  const text = lines.join('\n'), kind = /^\(([^()]+)\) \*([^*]+)\*$/.exec(text);
  if (kind) return `<p class="tags"><span class="kind">${esc(kind[1]!)}</span> <em>${esc(kind[2]!.split(/,\s*/).join(' · '))}</em></p>`;
  if (/^\*[^*]+\*$/.test(text)) return `<p class="aside">${inline(text)}</p>`;
  return `<p>${lines.map((l, i) => (i ? inline(l) : label(l))).join('<br>')}</p>`;
}

/** A note as HTML. Every character of it is escaped before any mark becomes a tag. */
export function noteHtml(note: string): string {
  return note.split(/\n{2,}/).map((block) => {
    const h = /^#{1,3} (.+)$/.exec(block); if (h) return `<h4>${inline(h[1]!)}</h4>`;
    const lines = block.split('\n'), labelled = LABEL.test(block), sort = (l: string) => (LIST.test(l) ? 'list' : ALOUD.test(l) ? 'aloud' : 'text');
    let out = '';
    for (let i = 0; i < lines.length;) {
      const run = sort(lines[i]!), from = i; while (i < lines.length && sort(lines[i]!) === run) i++;
      const own = lines.slice(from, i);
      out += run === 'list' ? `<ul>${own.map((l) => entry(l.slice(2), labelled)).join('')}</ul>` : run === 'aloud' ? `<blockquote>${own.map((l) => inline(l.replace(ALOUD, ''))).join('<br>')}</blockquote>` : paragraph(own);
    }
    return out;
  }).join('');
}

/** A note on one line, without its marks. */
export const plain = (note: string) => note.replace(/^(> ?|[-*] )/gm, '').replace(/[*#]/g, '');

/** A location's note as settings wrote it before they marked what is read aloud and kept each Feature's lines and each exit in a list. */
export const unmarked = (note: string) => note.replace(/^> /gm, '')
  .replace(/^\*\*Exits:\*\*\n- ([^]*)$/m, (_, ways: string) => `**Exits:** ${ways.replace(/\n- /g, ', ')}`)
  .replace(/\n- ([^:\n]+:)/g, '\n\n**$1**');
