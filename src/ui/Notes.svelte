<script lang="ts">
  // Notes read as set text and turn into a plain box when clicked.
  import { noteHtml } from '../lib/notes';
  let { value, label, placeholder, save }: { value: string; label: string; placeholder: string; save: (v: string) => void } = $props();
  let editing = $state(false), box = $state<HTMLTextAreaElement>();
  const html = $derived(noteHtml(value));
  function edit() { editing = true; queueMicrotask(() => { box?.focus(); fit(); }); }
  const fit = () => { if (box) { box.style.height = 'auto'; box.style.height = `${box.scrollHeight + 2}px`; } };
</script>
{#if editing || !value}
  <textarea bind:this={box} aria-label={label} {placeholder} {value} oninput={(e) => { save(e.currentTarget.value); fit(); }} onfocus={() => (editing = true)} onblur={() => (editing = false)} onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); box?.blur(); } }}></textarea>
{:else}
  <!-- noteHtml escapes every character of the note before any mark is turned into a tag. -->
  <button class="text" aria-label="{label}. Edit" title="Click to edit" onclick={edit}>{@html html}</button>
{/if}
<style>
  .text { display: block; width: 100%; text-align: left; border: 1px solid transparent; border-radius: var(--r); background: none; padding: 5px 6px; margin: 0 -6px; line-height: 1.5; } .text:hover { border-color: var(--line); }
  .text :global(* + :is(p, ul, h4)) { margin-top: .5em; } .text :global(ul) { padding-left: 1.1em; list-style: disc; } .text :global(h4) { margin: 0; font-size: 1rem; }
  /* As a location's page in the book: tools/site_assets/style.css in setting_builder. */
  .text :global(:is(.tags, .aside)) { color: var(--dim); } .text :global(.kind) { display: inline-block; background: var(--dim); color: var(--panel); border-radius: 999px; padding: 0 8px; font-size: .8rem; font-weight: 600; }
  .text :global(blockquote) { margin: 0; background: var(--panel); border-left: 3px solid var(--accent); border-radius: 4px; padding: 7px 10px; }
  .text :global(* + blockquote) { margin-top: .5em; } .text :global(.label) { color: var(--accent); } .text :global(p + ul) { margin-top: .2em; }
  .text :global(.exit) { list-style: none; margin: .35em 0 0 -1.1em; padding: 4px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); }
</style>
