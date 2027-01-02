<script lang="ts">
  // Notes read as set text and turn into a plain box when clicked. What they name opens below it, for the referee.
  import { noteParts } from '../lib/notes';
  import type { Ref } from '../lib/cites';
  import { app } from '../lib/store.svelte';
  import Cite from './Cite.svelte';
  import Icon from './Icon.svelte';
  /** `at` is the code of the location the note is about. */
  let { value, label, placeholder, save, at = '' }: { value: string; label: string; placeholder: string; save: (v: string) => void; at?: string } = $props();
  let editing = $state(false), box = $state<HTMLTextAreaElement>(), shown = $state.raw<{ after: number; what: Ref } | null>(null);
  const parts = $derived(noteParts(value, app.referee ? { cites: app.cites, at, place: (code) => app.placed(code) } : undefined));
  function edit() { shown = null; editing = true; queueMicrotask(() => { box?.focus(); fit(); }); }
  const fit = () => { if (box) { box.style.height = 'auto'; box.style.height = `${box.scrollHeight + 2}px`; } };
  function open(what: Ref, after: number) { if (what.kind === 'place') void app.goPlace(what.title); else shown = { after, what }; }
  function click(e: MouseEvent, after: number) {
    const b = (e.target as Element).closest<HTMLElement>('.link');
    if (!b) { if (!getSelection()?.toString()) edit(); return; }
    e.preventDefault();
    const { kind, table, title } = b.dataset as unknown as Ref, now = shown?.what;
    if (shown?.after === after && now?.kind === kind && now.table === table && now.title === title) shown = null; else open({ kind, table, title }, after);
  }
</script>
{#if editing || !value}
  <textarea bind:this={box} aria-label={label} {placeholder} {value} oninput={(e) => { save(e.currentTarget.value); fit(); }} onfocus={() => (editing = true)} onblur={() => (editing = false)} onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); box?.blur(); } }}></textarea>
{:else}
  <div class="text">
    <button class="icon tight pen" aria-label="{label}. Edit" title="Edit" onclick={edit}><Icon name="pen" size={15} /></button>
    {#each parts as part, i}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <!-- noteParts escapes every character of the note before any mark is turned into a tag. -->
      <div class="part" title="Click to edit" onclick={(e) => click(e, i)}>{@html part}</div>
      {#if shown?.after === i}<Cite what={shown.what} open={(r) => open(r, i)} close={() => (shown = null)} />{/if}
    {/each}
  </div>
{/if}
<style>
  .text { position: relative; border: 1px solid transparent; border-radius: var(--r); padding: 5px 6px; margin: 0 -6px; line-height: 1.5; } .text:hover { border-color: var(--line); } .part { cursor: text; }
  .pen { float: right; margin: -3px -4px 0 4px; color: var(--dim); }
  .text :global(.link) { color: var(--accent); text-decoration: underline dotted; text-underline-offset: 2px; }
  .part + .part { margin-top: .5em; } .part:has(> :global(p)) + .part:has(> :global(ul)) { margin-top: .2em; } .text :global(ul) { padding-left: 1.1em; list-style: disc; } .text :global(h4) { margin: 0; font-size: 1rem; }
  /* As a location's page in the book: tools/site_assets/style.css in setting_builder. */
  .text :global(:is(.tags, .aside)) { color: var(--dim); } .text :global(.kind) { display: inline-block; background: var(--dim); color: var(--panel); border-radius: 999px; padding: 0 8px; font-size: .8rem; font-weight: 600; }
  .text :global(blockquote) { margin: 0; background: var(--panel); border-left: 3px solid var(--accent); border-radius: 4px; padding: 7px 10px; }
  .text :global(.label) { color: var(--accent); }
  .text :global(.exit) { list-style: none; margin: .35em 0 0 -1.1em; padding: 4px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); }
</style>
