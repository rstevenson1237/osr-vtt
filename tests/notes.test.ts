import { expect, test } from 'vitest';
import { citesFrom, entryOf, linked, rowOf } from '../src/lib/cites';
import { noteHtml, plain, unmarked } from '../src/lib/notes';

const INN = `(Inn) *warm, crowded*

> A great **lamp** hangs here.

*50 by 30 feet.*

**Bettany Cole:** Innkeeper. Loud.
- Fights as: Halfling
- Sells: A bed at 5 cn.

**The lamp:** Lit day and night.

**Exits:**
- a low door, wet -> AA.4 The Yard
- a stair -> AA.5 The Loft`;

test('a location is set as its page in the book is', () => {
  expect(noteHtml(INN)).toBe('<p class="tags"><span class="kind">Inn</span> <em>warm · crowded</em></p><blockquote>A great <strong>lamp</strong> hangs here.</blockquote><p class="aside"><em>50 by 30 feet.</em></p>'
    + '<p><strong class="label">Bettany Cole:</strong> Innkeeper. Loud.</p><ul><li><b>Fights as:</b> Halfling</li><li><b>Sells:</b> A bed at 5 cn.</li></ul><p><strong class="label">The lamp:</strong> Lit day and night.</p>'
    + '<p><strong class="label">Exits:</strong></p><ul><li class="exit">a low door, wet → AA.4 The Yard</li><li class="exit">a stair → AA.5 The Loft</li></ul>');
});
test('a note written by hand keeps its own marks, and no HTML of its own', () => {
  expect(noteHtml('# Store\n\nTwo\n**ogres**\n\n- rope: 50 feet\n* <b>oil</b>\n\n> "Halt"')).toBe('<h4>Store</h4><p>Two<br><strong>ogres</strong></p><ul><li>rope: 50 feet</li><li>&lt;b&gt;oil&lt;/b&gt;</li></ul><blockquote>&quot;Halt&quot;</blockquote>');
  expect(noteHtml('**<img>:**\n- <script>: x\n- <i> -> <u>')).not.toMatch(/<(img|script|i|u)>/);
});
test('a note loses its marks for the list, and for a comparison with one from an older book', () => {
  expect(plain('> A **lamp**.\n- oil')).toBe('A lamp.\noil');
  expect(unmarked(INN)).toBe('(Inn) *warm, crowded*\n\nA great **lamp** hangs here.\n\n*50 by 30 feet.*\n\n**Bettany Cole:** Innkeeper. Loud.\n\n**Fights as:** Halfling\n\n**Sells:** A bed at 5 cn.\n\n**The lamp:** Lit day and night.\n\n**Exits:** a low door, wet -> AA.4 The Yard, a stair -> AA.5 The Loft');
});

test('what a note names opens, and only what the book has', () => {
  const card = { html: '' }, cites = citesFrom({ entry: { Quests: { 'The Iron Barge': card }, Bestiary: { Goblin: card } }, roll: { Magic: { 1: 'a', 2: 'b' } }, who: { 'AA.3': { 'Bettany Cole': card } }, pages: 7 });
  const set = (note: string) => noteHtml(note, { cites, at: 'AA.3', place: (c) => /^(A|AA)(\.|$)/.test(c) }).replace(/<a href="#" class="link" data-kind="(\w+)" data-table="([^"]*)" data-title="([^"]*)">([^<]*)<\/a>/g, '[$1 $2 $3|$4]');
  expect(set('**Bettany Cole:** At the ford (A.2), not AA.3 or Z.1. (Quest: The Iron Barge), (Quest: None)\n- Fights as: Goblin\n- Secret: Ten (Neutral, 10, Bestiary: Goblin) from (AA) and (Z).'))
    .toBe('<p><strong class="label">[who AA.3 Bettany Cole|Bettany Cole]:</strong> At the ford ([place  A.2|A.2]), not AA.3 or Z.1. (Quest: [entry Quests The Iron Barge|The Iron Barge]), (Quest: None)</p>'
      + '<ul><li><b>Fights as:</b> [entry Bestiary Goblin|Goblin]</li><li><b>Secret:</b> Ten (Neutral, 10, Bestiary: [entry Bestiary Goblin|Goblin]) from ([place  AA|AA]) and (Z).</li></ul>');
  expect(set('**Exits:**\n- a stair -> A.5 The Loft')).toContain('<li class="exit">a stair → [place  A.5|A.5] The Loft</li>');
  expect(set('> **Ale** (Magic, d12), (see A.2) *soft*')).toBe('<blockquote><strong>Ale</strong> ([roll Magic d12|Magic], d12), (see [place  A.2|A.2]) <em>soft</em></blockquote>');
  expect([rowOf(cites, 'Magic', 2), rowOf(cites, 'Magic', 3), entryOf(cites, 'constructor', 'name')]).toEqual(['b', 'a', null]);
  expect([linked('region/A/2.html', undefined)?.title, linked('region/BA/index.html', undefined)?.title, linked('lore.html#x', undefined)]).toEqual(['A.2', 'BA', null]);
});
