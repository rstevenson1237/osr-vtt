<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { LOOKS } from '../lib/content';
  import { newMap, uid, type GameMap } from '../lib/model';
  import { inHexes, rect } from '../lib/geo';
  import { measured } from '../lib/scale';
  import { decode, fitted, packed, readAsUrl, ROOM_PICTURE } from '../lib/pictures';
  import { backup, takeFile } from '../lib/files';
  import { bookTab, goTab } from '../lib/tabs';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  let picker: HTMLInputElement, imagePicker: HTMLInputElement, mapPicker: HTMLInputElement;
  const map = $derived(app.map), unit = $derived(map.kind === 'hex' || inHexes(map) ? 'hex' : 'square');
  const scaled = $derived(`One ${unit} is ${map.scale.per} ${map.scale.unit}.`);
  const others = (kind: string) => app.doc.maps.filter((m) => m.kind === kind).length + 1;
  function addBlank(kind: 'square' | 'hex') { app.addMap(measured(newMap(kind, kind === 'hex' ? `Region ${others('hex')}` : `Level ${others('square')}`), app.doc.scales?.[kind])); }
  const own = $derived(app.maps.filter((m) => !m.source && !m.players)), theirs = $derived(app.maps.filter((m) => !m.source && m.players));
  /** The players always have a map, and the book says where the party is on its own. */
  const needed = $derived((!!map.source && !app.away) || !app.doc.maps.some((m) => m.id !== map.id && m.drawn === undefined));
  function removeMap() {
    const gone = app.removeMap(); if (!gone) return;
    app.say(gone.source ? `${app.titleOf(gone)} starts again the next time you open it.` : `Deleted ${app.titleOf(gone)}.`, { label: 'Undo', run: () => app.undo() });
  }
  /** Without its picture, a map that was walked on still needs a floor. */
  function dropImage() {
    app.editMap((m) => { const i = m.image!; if (i.ground) m.items.unshift({ id: uid(), t: 'shape', form: 'rect', pts: rect([i.x, i.y], [i.x + i.w, i.y + i.h]) }); delete m.image; });
  }
  async function copyLink() { try { await navigator.clipboard.writeText(app.roomLink); app.say('Link copied.'); } catch { app.say('This browser would not copy it. Pick the link and copy it by hand.'); } }
  let traced: 'square' | 'hex' = 'square';
  /** A picture to trace lies on a map of its own, so that it is never on another map's grid. */
  async function image(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0]; (e.currentTarget as HTMLInputElement).value = '';
    if (!f) return;
    try {
      const whole = await packed(await readAsUrl(f)), src = app.room ? await fitted(whole, ROOM_PICTURE) : whole, i = await decode(src);
      const w = 30, h = (30 * i.naturalHeight) / i.naturalWidth;
      app.addMap({ ...measured(newMap(traced, f.name.replace(/\.\w+$/, '').slice(0, 60) || 'Traced map'), app.doc.scales?.[traced]), image: { src, x: 0, y: 0, w, h, opacity: .6, locked: false } });
      app.say('Drag the picture to line it up, then lock it in the map menu.');
    } catch { app.say('That picture could not be read.'); }
  }
</script>

{#snippet where(m: GameMap)}{#if m.drawn !== undefined}<span class="small whose">Players draw it</span>{/if}{#if m.id === app.table.id || m.drawn === app.table.id}<span class="small whose here">Party</span>{/if}{/snippet}
{#snippet one(m: GameMap, close: () => void, go = () => app.goTo(m.id))}<button class="btn plain item" aria-pressed={m.id === map.id} onclick={() => { go(); close(); }}><Icon name={m.kind === 'hex' || inHexes(m) ? 'hexagon' : 'map'} /><span class="cut grow">{app.titleOf(m)}</span>{@render where(m)}</button>{/snippet}
{#snippet from(r: { code: string }, m: { id: string; name: string; map?: GameMap }, close: () => void)}{#if m.map}{@render one(m.map, close, () => void app.openFrom(r.code, m.id))}{:else}<button class="btn plain item" onclick={() => { close(); void app.openFrom(r.code, m.id); }}><Icon name="map" /><span class="cut grow">{m.id} {m.name}</span></button>{/if}{/snippet}
<header>
  <Menu label="Campaign menu" cls="btn plain name">
    {#snippet button()}<Icon name="menu" /><span class="cut camp">{app.doc.name}</span>{/snippet}
    {#snippet children(close)}
      {#if !app.bookId}<label class="field"><span>Campaign name</span><input value={app.doc.name} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) app.edit((d) => { d.name = v; }); }} /></label>{/if}
      <button class="btn plain item" onclick={() => { close(); app.dialog = 'start'; }}><Icon name="file" />{app.bookId ? 'Your campaigns…' : 'New or open…'}</button>
      {#if !app.room && app.open && !app.demo && !app.bookId}<button class="btn plain item" onclick={() => { close(); app.online = true; app.dialog = 'start'; }}><Icon name="party" />Play this with others…</button>{/if}
      {#if app.room?.referee && !app.room.info.book}<button class="btn plain item" onclick={() => { close(); void app.keepCopy(); }}><Icon name="copy" />Keep a copy in this browser</button>{/if}
      {#if app.referee}<button class="btn plain item" onclick={() => { close(); backup(); }}><Icon name="export" />Download a backup</button>{/if}
      {#if !app.bookId}<button class="btn plain item" onclick={() => picker.click()}><Icon name="copy" />Open a backup file…</button>{/if}
      <button class="btn plain item" onclick={() => { close(); app.dialog = 'export'; }}><Icon name="image" />Save or print the map…</button>
      <hr />
      <fieldset><legend class="small dim">Look</legend>
        {#each LOOKS as l (l.id)}<button class="btn plain item" aria-pressed={app.look.id === l.id} onclick={() => { app.demoLook = ''; app.set.look = l.id; }}><span class="swatch" style:background={l.map.paper} style:border-color={l.map.wall}><i style:background={l.map.floor}></i></span>{l.label}</button>{/each}
      </fieldset>
      <label class="check"><input type="checkbox" bind:checked={app.set.dice3d} />Throw 3D dice</label>
      <hr />
      <button class="btn plain item" onclick={() => { close(); app.dialog = 'help'; }}><Icon name="help" />Shortcuts and help</button>
      <a class="btn plain item" href="./tour.html"><Icon name="map" />Design tour</a>
    {/snippet}
  </Menu>
  <span class="sep hide"></span>

  {#if app.referee}<Menu label="Maps" title="Maps and map settings" cls="btn plain name">
    {#snippet button()}<Icon name={map.kind === 'hex' ? 'hexagon' : 'map'} /><strong class="cut mapname">{app.titleOf(map)}</strong><Icon name="down" size={16} />{/snippet}
    {#snippet children(close)}
      {#if app.atlas.length}<h3>From the book</h3><div class="list book" data-testid="book-maps">{#each app.atlas as r (r.code)}
        {#if r.maps.length === 1}{@render from(r, r.maps[0]!, close)}{:else}<details open={r.maps.some((m) => m.map && [map.id, app.table.id].includes(m.map.id))}><summary class="cut">{r.code} {r.name}</summary>{#each r.maps as m (m.id)}{@render from(r, m, close)}{/each}</details>{/if}{/each}</div>{/if}
      {#each [['Added here', own], ["Players' maps", theirs]] as const as [title, some]}{#if some.length}{#if app.atlas.length || theirs.length}<h3>{title}</h3>{/if}<div class="list">{#each some as m (m.id)}{@render one(m, close)}{/each}</div>{/if}{/each}
      <details class="add"><summary><Icon name="plus" size={16} />Add a map…</summary>
        <div class="row wrap">
          <button class="btn" onclick={() => { addBlank('square'); close(); }}>Dungeon</button>
          <button class="btn" onclick={() => { addBlank('hex'); close(); }}>Hex map</button>
          <button class="btn" title="A finished map, or a Universal VTT map from Dungeondraft, Dungeon Alchemist and others: .dd2vtt, .df2vtt or .uvtt" onclick={() => { close(); mapPicker.click(); }}>Map file…</button>
          <button class="btn" title="A new map on squares, with a picture under it to draw over" onclick={() => { traced = 'square'; close(); imagePicker.click(); }}>Picture on squares…</button>
          <button class="btn" title="A new map on hexes, with a picture under it to paint over" onclick={() => { traced = 'hex'; close(); imagePicker.click(); }}>Picture on hexes…</button>
        </div>
      </details>
      <hr />
      <span class="small dim">This map</span>
      {#if app.locked}<p class="small">{app.titleOf(map)}. {scaled}</p>
      {:else}<label class="field"><span>Name</span><input value={map.name} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) app.editMap((m) => { m.name = v; }); }} /></label>
        <div class="row" title="New maps start at this scale too"><label class="field grow"><span>One {unit} is</span><input type="number" min="0" step="any" value={map.scale.per} onchange={(e) => { const v = +e.currentTarget.value; if (v > 0) app.setScale({ ...map.scale, per: v }); e.currentTarget.value = String(app.map.scale.per); }} /></label>
          <label class="field grow"><span>Unit</span><input value={map.scale.unit} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) app.setScale({ ...map.scale, unit: v }); }} /></label></div>{/if}
      <label class="check"><input type="checkbox" checked={!app.doc.gridless} onchange={(e) => app.display('gridless', !e.currentTarget.checked)} />Show the grid</label>
      {#if map.look}<label class="check"><input type="checkbox" checked={!app.doc.plain} onchange={(e) => app.display('plain', !e.currentTarget.checked)} />In its own colours</label>{/if}
      {#if app.room || map.players || map.drawn !== undefined}<div class="field by"><span>Drawn by</span><div class="seg" role="group" aria-label="Drawn by"><button aria-pressed={!map.players && map.drawn === undefined} title="The players see this map, and it opens up as they explore" onclick={() => { if (map.players || map.drawn !== undefined) { app.refereeDraws(); close(); } }}>The referee</button><button aria-pressed={!!map.players || (map.drawn !== undefined && !!app.twin)} title="The players draw what you describe on a map of their own. Yours is kept for you alone" onclick={() => { if (!map.players && !(map.drawn !== undefined && app.twin)) { app.playersDraw(); close(); } }}>The players</button></div></div>{/if}
      {#if !map.players && map.drawn === undefined}<label class="check"><input type="checkbox" checked={map.fog.on} onchange={(e) => { const on = e.currentTarget.checked; app.editMap((m) => { m.fog.on = on; }); }} />Hide what is not explored</label>{/if}
      {#if !map.source && !map.players}<label class="check" title="Nothing drawn on it can be moved, added or deleted until you unlock it"><input type="checkbox" checked={!!map.locked} onchange={(e) => app.setLocked(e.currentTarget.checked)} />Lock this map</label>{/if}
      {#if app.locked}<p class="small dim">{map.source ? "The book's map. It can't be changed here." : 'Nothing drawn on it can be moved, added or deleted.'} Draw or write on top with Symbols, Text and Pen.</p>
      {:else if map.image}
        <label class="field"><span>Picture strength</span><input type="range" min=".1" max="1" step=".05" value={map.image.opacity} oninput={(e) => { const v = +e.currentTarget.value; app.editMap((m) => { m.image!.opacity = v; }, 'opacity'); }} /></label>
        <label class="field"><span>Picture width in {map.kind === 'hex' ? 'hexes' : 'squares'}</span><input type="number" min="1" value={Math.round(map.image.w * 10) / 10} onchange={(e) => { const v = +e.currentTarget.value; if (v > 0) app.editMap((m) => { m.image!.h *= v / m.image!.w; m.image!.w = v; }); }} /></label>
        {#if map.kind === 'square'}<label class="check" title="People can see and walk across the picture. Walls, shut doors and dug rock stop them."><input type="checkbox" checked={!!map.image.ground} onchange={(e) => { const v = e.currentTarget.checked; app.editMap((m) => { if (v) { m.image!.ground = true; m.image!.locked = true; } else delete m.image!.ground; }); }} />The picture is the floor</label>
          {#if map.image.ground}<label class="check"><input type="checkbox" checked={!!map.image.lines} onchange={(e) => { const v = e.currentTarget.checked; app.editMap((m) => { if (v) m.image!.lines = true; else delete m.image!.lines; }); }} />Draw its walls</label>{/if}{/if}
        <div class="row"><label class="check grow"><input type="checkbox" checked={map.image.locked} onchange={(e) => { const v = e.currentTarget.checked; app.editMap((m) => { m.image!.locked = v; }); }} />Lock it</label><button class="btn" onclick={dropImage}>Remove</button></div>
      {/if}
      <button class="btn plain item" disabled={needed} title={map.source ? 'Takes off what was drawn, written and explored on it' : ''} onclick={() => { close(); removeMap(); }}><Icon name={map.source ? 'redo' : 'trash'} />{map.source ? 'Start this map again' : 'Delete this map'}</button>
    {/snippet}
  </Menu>
  {:else}<div class="here-now" data-testid="map-name" title={scaled}><Icon name={unit === 'hex' ? 'hexagon' : 'map'} /><strong class="cut mapname">{app.titleOf(map)}</strong></div>{/if}

  {#if app.bookSide}<a class="btn beside" href={app.bookSide} title={app.guest ? 'Your sheet, in the other tab' : "The setting's book, in the other tab"} data-testid="beside" onclick={(e) => { e.preventDefault(); goTab(app.bookSide, bookTab(app.bookId), true); }}><Icon name="journal" size={17} /><span>{app.guest ? 'Sheet' : 'Book'}</span></a>{/if}
  <span class="grow"></span>
  <span class="small dim hide status" role="status" data-testid="status">{app.demo ? 'A demo: changes are not kept' : !app.open ? '' : app.entering ? 'Opening the room…' : app.status === 'saved' ? (app.room ? 'Saved in the room' : 'Saved in this browser') : app.status === 'saving' ? 'Saving…' : ''}</span>
  {#if app.status === 'failed'}{#if app.referee}<button class="btn" onclick={backup}>Not saved. Download a backup</button>{:else}<strong class="small">Not saved. Reload the page</strong>{/if}{/if}
  {#if app.room}<Menu label="People in this room" cls="btn plain" right>
    {#snippet button()}<Icon name="party" /><span class="num" data-testid="people">{app.people.length}</span>{/snippet}
    {#snippet children()}
      <ul class="people">{#each app.people as p (p.id)}<li class="cut">{p.name}{#if p.referee}<span class="small dim"> Referee</span>{/if}</li>{/each}</ul>
      <label class="field"><span>Anybody with this link can join</span><input readonly value={app.roomLink} data-testid="room-link" onfocus={(e) => e.currentTarget.select()} /></label>
      <button class="btn" onclick={copyLink}><Icon name="link" size={17} />Copy the link</button>
    {/snippet}
  </Menu>{/if}
  <button class="icon" title={app.room ? 'Undo what you drew (Ctrl+Z)' : 'Undo (Ctrl+Z)'} aria-label="Undo" disabled={!app.canUndo} onclick={() => app.undo()}><Icon name="undo" /></button>
  <button class="icon" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!app.canRedo} onclick={() => app.redo()}><Icon name="redo" /></button>
  <button class="icon" title="Find anything (Ctrl+K)" aria-label="Find anything" onclick={() => (app.dialog = 'find')}><Icon name="find" /></button>
  <button class="icon hide" title="Save or print the map" aria-label="Save or print the map" onclick={() => (app.dialog = 'export')}><Icon name="image" /></button>
  <button class="icon" title="Notebook (N)" aria-label="Notebook" aria-pressed={app.panel} onclick={() => (app.panel = !app.panel)}><Icon name="panel" /></button>
  <input class="sr" type="file" tabindex="-1" aria-hidden="true" bind:this={picker} onchange={(e) => takeFile(e.currentTarget)} />
  <input class="sr" type="file" tabindex="-1" aria-hidden="true" data-testid="map-file" bind:this={mapPicker} onchange={(e) => takeFile(e.currentTarget, true)} />
  <input class="sr" type="file" accept="image/*" tabindex="-1" aria-hidden="true" bind:this={imagePicker} onchange={image} />
</header>

<style>
  header { height: 48px; display: flex; align-items: center; gap: 2px; padding: 0 6px; background: var(--panel); border-bottom: 1px solid var(--line); position: relative; z-index: 30; }
  header :global(.name) { min-width: 0; } .camp { max-width: 15rem; } .mapname { max-width: 14rem; font-weight: 600; }
  .item { justify-content: flex-start; width: 100%; text-align: left; font-weight: 400; } .list { display: grid; gap: 2px; } .book { max-height: 40vh; overflow: auto; } h3 { font-size: .85rem; font-weight: 600; margin: 8px 0 2px; } h3:first-child { margin-top: 0; } summary { padding: 6px 8px; cursor: pointer; } details .item { padding-left: 22px; } .add { margin-top: 6px; } .add summary { display: flex; align-items: center; gap: 8px; } .here { color: var(--accent); font-weight: 600; opacity: 1; }
  a.item { color: inherit; text-decoration: none; }
  hr { border: 0; border-top: 1px solid var(--line); margin: 0 -10px; width: calc(100% + 20px); } fieldset { border: 0; margin: 0; padding: 0; display: grid; gap: 2px; }
  .swatch { width: 26px; height: 18px; border: 2px solid; border-radius: 3px; display: grid; place-items: center; } .swatch i { width: 10px; height: 8px; }
  .here-now { display: flex; align-items: center; gap: 7px; padding: 0 10px; min-width: 0; } .beside { margin-left: 6px; color: inherit; text-decoration: none; flex: none; } .status { padding: 0 8px; } .whose { opacity: .75; } .by .seg { justify-self: start; } .people { list-style: none; display: grid; gap: 4px; }
  @media (max-width: 719px) { .hide { display: none; } .camp { display: none; } .mapname { max-width: 36vw; } .beside { margin-left: 2px; padding: 0 9px; } .beside :global(svg) { display: none; } }
</style>
