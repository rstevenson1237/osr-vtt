<script lang="ts">
  // What a name in a note opens below it, as the book's own page does.
  import { untrack } from 'svelte';
  import { app } from '../lib/store.svelte';
  import { cardOf, linked, rowOf, safe, type Ref } from '../lib/cites';
  import { bookTab, goTab } from '../lib/tabs';
  import Icon from './Icon.svelte';
  let { what, open, close }: { what: Ref; open: (r: Ref) => void; close: () => void } = $props();
  let rolled = $state<{ n: number; row: string } | null>(null), box = $state<HTMLElement>();
  const card = $derived(app.cites && cardOf(app.cites, what)), page = $derived(what.kind === 'roll' ? app.cites?.pages[what.table] : card?.page);
  const head = $derived(what.kind === 'who' ? `${what.title}${card?.role ? `, ${card.role}` : ''}` : what.kind === 'roll' ? `${what.table}${rolled ? `: rolled ${rolled.n} on ${what.title}` : ''}` : what.table);
  const body = $derived(what.kind === 'roll' ? rolled?.row ?? '' : card ? safe(card.html).html : '');
  async function roll() {
    const { table, title } = what, cites = app.cites!; rolled = null;
    const got = await app.rollRow(table, title, (n) => safe(rowOf(cites, table, n)));
    if (what.table === table) rolled = { n: got.n, row: got.html };
  }
  $effect(() => { if (what.kind === 'roll') untrack(() => void roll()); });
  $effect(() => { void what; box?.scrollIntoView({ block: 'nearest' }); });
  function follow(e: MouseEvent) {
    const a = (e.target as Element).closest('a'); if (!a) return;
    e.preventDefault(); const { cite, table, title, die } = a.dataset, href = a.getAttribute('href') ?? '', to = linked(href, cite, table, title, die);
    if (to && (to.kind !== 'place' || app.placed(to.title))) open(to); else show(href);
  }
  function show(href?: string) { const url = href && app.bookPage(href); if (url) goTab(url, bookTab(app.bookId)); }
</script>
<div class="cite" role="group" aria-label={head} bind:this={box}>
  <div class="row"><strong class="grow" aria-live="polite">{head}</strong>
    {#if what.kind === 'roll'}<button class="btn small" disabled={!rolled} onclick={roll}>Roll again</button>{/if}
    {#if page}<button class="btn small" title="Open its page in the book's tab" onclick={() => show(page)}>In the book</button>{/if}
    <button class="icon tight" aria-label="Close {head}" title="Close" onclick={close}><Icon name="x" size={16} /></button></div>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <!-- safe() leaves text, tables and links alone in the book's card. -->
  <div class="body" onclick={follow}>{@html body}</div>
</div>
<style>
  .cite { margin: .5em 0; padding: 6px 10px 8px; border: 1px solid var(--line); border-left: 3px solid var(--accent); border-radius: 6px; background: var(--panel); line-height: 1.4; }
  .row { flex-wrap: wrap; row-gap: 2px; } .row strong { color: var(--accent); min-width: 8em; } .btn.small { min-height: 28px; padding: 0 8px; } @media (pointer: coarse) { .btn.small { min-height: 40px; } }
  .body :global(h4) { margin: 2px 0 4px; font-size: 1rem; } .body :global(:is(.typetag, .ad)) { color: var(--dim); font-weight: 400; font-size: .87rem; }
  .body :global(table) { width: 100%; border-collapse: collapse; } .body :global(:is(th, td)) { text-align: left; vertical-align: top; padding: 3px 0; } .body :global(th) { padding-right: 10px; color: var(--dim); font-size: .87rem; font-weight: 600; } .body :global(ul) { padding-left: 1.1em; list-style: disc; }
  .body :global(.statline td) { background: var(--inset); padding: 4px 8px; } .body :global(.stat b) { color: var(--accent); } .body :global(a) { color: var(--accent); text-underline-offset: 2px; }
</style>
