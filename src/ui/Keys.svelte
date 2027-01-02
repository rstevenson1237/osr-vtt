<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { isSeen } from '../lib/draw';
  import { isHid } from '../lib/veil';
  import type { Key } from '../lib/model';
  import { creatureCalled, meet } from '../lib/muster';
  import Icon from './Icon.svelte';
  import Notes from './Notes.svelte';
  let query = $state(''), open = $state('');
  const sort = (a: Key, b: Key) => a.n.localeCompare(b.n, undefined, { numeric: true });
  const keys = $derived(app.shown.filter((i): i is Key => i.t === 'key').sort(sort));
  const hidden = (k: Key) => !app.through && !isSeen(app.map, k.x, k.y);
  const shown = $derived(keys.filter((k) => !query || (!hidden(k) && `${k.n} ${k.name} ${app.blind ? '' : k.note}`.toLowerCase().includes(query.toLowerCase()))));
  const unseen = $derived(keys.filter(hidden).length);
  const set = (id: string, f: (k: Key) => void, group = '') => app.editMap((m) => f(m.items.find((i) => i.id === id) as Key), group);
  $effect(() => {
    const id = app.focusKey; if (!id) return;
    open = id; app.focusKey = ''; query = '';
    setTimeout(() => { const el = document.getElementById(`name-${id}`) as HTMLInputElement | null; el?.scrollIntoView({ block: 'nearest' }); el?.focus({ preventScroll: true }); }, 30);
  });
  $effect(() => { const s = app.selected; if (s.length === 1 && keys.some((k) => k.id === s[0])) open = s[0]!; });
  function toggle(k: Key) { open = open === k.id ? '' : k.id; if (open && !hidden(k)) { app.selected = [k.id]; app.tool = 'select'; app.lookAt(k.x, k.y); } }
  function renumber() { app.editMap((m) => { (m.items.filter((i) => i.t === 'key') as Key[]).sort(sort).forEach((k, i) => { k.n = String(i + 1); }); }); app.say('Keys renumbered from 1.', { label: 'Undo', run: () => app.undo() }); }
</script>

{#if keys.length > 5}<input type="search" aria-label="Search keys" placeholder="Search keys" bind:value={query} />{/if}
<ul>
  {#each shown.filter((k) => !hidden(k)) as k (k.id)}
    <li class:open={open === k.id}>
      {#if open !== k.id}<button class="head" aria-expanded="false" onclick={() => toggle(k)}><span class="n num">{k.n}</span>
        <span class="words"><span class="cut name" class:dim={!k.name}>{k.name || 'Unnamed'}{#if app.referee && !isSeen(app.map, k.x, k.y)}<span class="small dim veil">Not explored</span>{:else if app.room && !app.blind && !app.map.players && !isHid(app.map, k)}<span class="small dim veil">Players see the name</span>{/if}</span>{#if k.note && !app.blind}<span class="cut dim small peek">{k.note.replace(/[*#]/g, '')}</span>{/if}</span></button>
      {:else}<div class="head"><button class="n num" aria-expanded="true" aria-label="Close key {k.n}" title="Close" onclick={() => toggle(k)}>{k.n}</button><input class="name" id="name-{k.id}" aria-label="Name" placeholder="Name this place" readonly={app.locked} value={k.name} oninput={(e) => { const v = e.currentTarget.value; set(k.id, (x) => { x.name = v; }, `name-${k.id}`); }} /></div>{/if}
      {#if open === k.id}
        <div class="in">
            {#if !app.blind}<Notes value={k.note} label="Notes for {k.name || `key ${k.n}`}" placeholder="What is here? **bold**, *italic*, - list" save={(v) => set(k.id, (x) => { x.note = v; }, `note-${k.id}`)} />
            {#if app.referee && app.action && k.who?.some((w) => creatureCalled(w.name))}<div class="row wrap"><span class="small dim">Put on the map</span>{#each k.who.filter((w) => creatureCalled(w.name)) as w}<button class="btn small" title="{w.count} {w.name}, with the dice the Bestiary gives" onclick={() => meet(w.name, w.count, [k.x, k.y])}>{w.count === '1' ? '' : `${w.count} × `}{w.name}</button>{/each}</div>{/if}
            {#if app.doc.tables.length}<select class="stock" aria-label="Roll a table into these notes" value="" onchange={async (e) => { const id = e.currentTarget.value; e.currentTarget.value = ''; const got = await app.rollOn(id, true); if (got && keys.some((x) => x.id === k.id)) set(k.id, (x) => { x.note = x.note.trim() ? `${x.note.trimEnd()}\n\n${got}` : got; }); }}><option value="">Roll something in…</option>{#each app.doc.tables as t}<option value={t.id}>{t.name}</option>{/each}</select>{/if}{/if}
            {#if app.room && app.referee && !app.map.players}<label class="check"><input type="checkbox" checked={!isHid(app.map, k)} onchange={(e) => app.showPlayers(k, e.currentTarget.checked)} />Players see this place by name</label>{/if}
            <div class="row">{#if !app.locked}<label class="row small"><span class="dim">No.</span><input class="num-in" value={k.n} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) set(k.id, (x) => { x.n = v; }); }} /></label>{/if}{#if !app.locked || app.referee}<label class="row small grow"><span class="dim" style="white-space:nowrap">Leads to</span><select value={app.mapFor(k.link)?.id ?? ''} onchange={(e) => { const v = e.currentTarget.value; set(k.id, (x) => { if (v) x.link = v; else delete x.link; }); }}><option value="">nowhere else</option>{#each [app.mapFor(k.link)] as to}{#if to && !app.named(to)}<option value={to.id}>somewhere new</option>{/if}{/each}{#each app.maps.filter((m) => m.id !== app.map.id && m.id !== app.twin?.id) as m}<option value={m.id}>{app.titleOf(m)}</option>{/each}</select></label>{/if}
              {#each [app.mapFor(k.link)] as to}{#if to}<button class="btn" onclick={() => app.travel(to.id)}>{app.leading ? 'Take the party' : 'Go'}</button>{/if}{/each}
              {#if !app.locked}<button class="icon" aria-label="Delete key {k.n}" title="Delete" onclick={() => { app.selected = []; app.editMap((m) => { m.items = m.items.filter((i) => i.id !== k.id); }); app.say(`Deleted key ${k.n}.`, { label: 'Undo', run: () => app.undo() }); }}><Icon name="trash" size={17} /></button>{/if}</div>
        </div>
      {/if}
    </li>
  {:else}<p class="empty">{unseen ? 'Nothing numbered that you have found yet.' : query ? 'No key matches that.' : 'No keys yet. Pick the Key tool and click a room to number it and write what is there.'}</p>{/each}
</ul>
{#if unseen && !query}<p class="small dim">There is more here than you have found. Its keys appear as you explore.</p>{/if}
<div class="row wrap foot">{#if !app.locked}<button class="btn" onclick={() => { app.pick('key'); if (innerWidth < 1000) app.panel = false; }}><Icon name="plus" size={16} />Add a key</button>{#if keys.length > 1 && !app.blind}<button class="btn plain" onclick={renumber}>Renumber</button>{/if}{/if}
  {#if app.peeks}<button class="btn plain" aria-pressed={app.peek} onclick={() => (app.peek = !app.peek)} title="See the whole map and every note, for now"><Icon name="eye" size={16} />Peek</button>{/if}</div>

<style>.veil { margin-left: 8px; font-weight: 400; } 
  ul { list-style: none; display: grid; } li { border-bottom: 1px solid var(--line); } li.open { background: var(--inset); margin: 0 -12px; padding: 0 12px; }
  .head { display: flex; align-items: center; gap: 10px; width: 100%; border: 0; background: none; padding: 7px 0; text-align: left; min-height: 44px; }
  .words { flex: 1; min-width: 0; display: grid; } input.name { background: var(--panel); } .n { border: 0; flex: none; background: var(--text); color: var(--panel); min-width: 27px; padding: 1px 6px; border-radius: 6px; text-align: center; font-weight: 600; } .open .n { background: var(--accent); color: var(--accent-text); }
  .name { font-weight: 600; } .in { display: grid; gap: 8px; padding: 0 0 12px; } .stock { width: auto; justify-self: start; } .num-in { width: 58px; } .foot { margin-top: 2px; } .peek { line-height: 1.3; }
</style>
