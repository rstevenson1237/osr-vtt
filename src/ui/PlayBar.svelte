<script lang="ts">
  // One control with a side for the dice, one for the time and, for the referee, one for the timers. setting_builder's pill
  // (tools/site_assets/time.js) has the same sides with the same buttons; a change to either is a change to both.
  import { app } from '../lib/store.svelte';
  import { EDGES, edgesOf, emptyPool, fitting, SIDES } from '../lib/dice';
  import { dots, lower, passingIn, unitOf, weatherNow, type Due } from '../lib/passing';
  import { isWide, TURN, uid, WATCH, DAY } from '../lib/model';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import { warmDice } from '../lib/dicebox';
  const pool = $derived(app.pool), wide = $derived(isWide(app.table));
  const spot = $derived(app.spot), unit = $derived(app.action ? unitOf(app.doc) : wide ? 'watch' : 'turn'), pips = $derived(app.action ? dots(app.doc) : null);
  const now = $derived(spot && passingIn(app.doc, spot)), due = $derived(app.due), offered = $derived<Due[]>(spot?.rating === 'SAFE' ? ['Events'] : ['Weather', 'Encounter', 'Distance']), weather = $derived(spot ? weatherNow(app.doc, spot) : '');
  const SHAPE: Record<number, string> = { 4: '12,3 22,20 2,20', 6: '4,4 20,4 20,20 4,20', 8: '12,2 21,12 12,22 3,12', 10: '12,2 21,10 21,14 12,22 3,14 3,10', 12: '12,2 21.500,9 18,20 6,20 2.500,9', 20: '12,2 20.700,7 20.700,17 12,22 3.300,17 3.300,7', 100: '12,2 21,10 21,14 12,22 3,14 3,10' };
  const groups = $derived([...new Set(pool.dice)].sort((a, b) => a - b).map((s) => ({ s, n: pool.dice.filter((d) => d === s).length })));
  const add = (s: number) => { if (app.set.dice3d) warmDice(); if (pool.dice.length < 20) app.pool = fitting({ ...pool, dice: [...pool.dice, s] }); };
  const drop = (s: number) => { const i = pool.dice.lastIndexOf(s); app.pool = fitting({ ...pool, dice: pool.dice.filter((_, n) => n !== i) }); };
  export function rollNow() { if (!pool.dice.length) return; const p = pool; app.pool = emptyPool(); app.rollPool(p); }
  /** The side that shows. Timers are the referee's. */
  const sides = $derived(([['dice', 'Dice', 'dice'], ['time', 'Time', 'glass'], ['timers', 'Timers', 'torch']] as const).filter((s) => s[0] !== 'timers' || app.referee)), side = $derived(sides.find((s) => s[0] === app.set.side)?.[0] ?? 'dice');
  /** What on the time side waits for the referee. */
  const waiting = $derived(!app.referee ? '' : now?.waits ? 'the Danger die waits for you' : due ? `the ${due} table is due` : '');
  let setting = $state(false);
  const timer = (id: string, f: (t: any) => void) => app.edit((d) => f(d.timers.find((t) => t.id === id)), `timer-${id}`);
</script>

<div class="play float" role="toolbar" aria-label="Dice and time" style:--accent={side === 'dice' ? null : `var(--${side})`}>
  {#if pool.dice.length}
    <div class="pool float pop">
      {#each groups as g}<button class="btn die" title="Take one away" aria-label="{g.n} d{g.s}, take one away" onclick={() => drop(g.s)}>{g.n}d{g.s === 100 ? '%' : g.s}<Icon name="x" size={13} /></button>{/each}
      <div class="seg" role="group" aria-label="Bonus"><button aria-label="Bonus down" onclick={() => (app.pool = { ...pool, bonus: pool.bonus - 1 })}><Icon name="minus" size={15} /></button><button class="num" title="Back to no bonus" aria-label="Bonus {pool.bonus}, reset" onclick={() => (app.pool = { ...pool, bonus: 0 })}>{pool.bonus < 0 ? '−' : '+'}{Math.abs(pool.bonus)}</button><button aria-label="Bonus up" onclick={() => (app.pool = { ...pool, bonus: pool.bonus + 1 })}><Icon name="plus" size={15} /></button></div>
      <div class="seg" role="group" aria-label="Dice that count">{#each edgesOf(pool) as v}<button aria-pressed={pool.edge === v} title={EDGES[v].hint} aria-label={EDGES[v].hint} onclick={() => (app.pool = { ...pool, edge: pool.edge === v ? '' : v })}>{EDGES[v].label}</button>{/each}</div>
      {#if pool.dice.length > 1}<div class="seg" role="group" aria-label="Read the dice">{#each [['sum', 'Sum', 'Add the dice together'], ['each', 'Ind', 'Read the dice one by one']] as [v, l, hint]}<button aria-pressed={pool.mode === v} title={hint} aria-label={hint} onclick={() => (app.pool = fitting({ ...pool, mode: v as any }))}>{l}</button>{/each}</div>{/if}
      <button class="icon" aria-label="Clear the dice" title="Clear" onclick={() => (app.pool = emptyPool())}><Icon name="x" /></button>
    </div>
  {/if}

  <div class="sides" role="group" aria-label="Dice, time and timers">{#each sides as [id, label, icon]}<button class="side" style:--hue="var(--{id})" aria-pressed={side === id} aria-label={label} title={id === 'time' && waiting ? `${label}: ${waiting}` : label} data-testid="side-{id}" onclick={() => (app.set.side = id)}><Icon name={icon} size={19} />{#if id === 'time' && waiting && side !== 'time'}<i class="dot"></i>{/if}</button>{/each}</div>
  {#if side === 'dice'}
    <div class="dice">
      {#each SIDES as s}<button class="d" title="Add a d{s === 100 ? '%' : s}. Double-click to roll it at once." aria-label="Add d{s}" data-testid="d{s}" onclick={() => add(s)} ondblclick={() => { drop(s); rollNow(); }}><svg viewBox="0 0 24 24" width="33" height="33" aria-hidden="true"><polygon points={SHAPE[s]} /><text x="12" y={s === 4 ? 17.500 : 15.500}>{s === 100 ? '%' : s}</text></svg></button>{/each}
      <button class="btn main roll" disabled={!pool.dice.length || app.busy} onclick={rollNow} data-testid="roll">Roll</button>
      {#if app.room && app.referee}<button class="btn plain" aria-pressed={app.secret} title={app.secret ? 'Only you see your rolls. Press to show them to everybody again' : 'Everybody sees your rolls. Press to keep the next ones to yourself. Initiative always shows'} onclick={() => (app.secret = !app.secret)} data-testid="secret">Secret</button>{/if}
    </div>
  {:else if side === 'time'}
    <div class="time">
      {@render clock()}
      {#if spot && now && app.referee}
        <Menu label={spot.rating === 'DANGEROUS' ? `Danger ${now.danger}` : spot.name} title="How things stand in {spot.name}" cls="btn plain{spot.rating === 'DANGEROUS' ? ' danger' : ''}" up right wide>
          {#snippet button()}{#if spot.rating === 'DANGEROUS'}<span class="num">Danger {now.danger}</span>{:else}<span class="cut where">{spot.name}</span>{/if}{/snippet}
          {#snippet children(close)}
            <div><strong>{spot.name}</strong> <span class="small dim">{spot.rating}, d{spot.die}</span></div>
            {#if now.last.title}<p><strong>{now.last.title}.</strong> {now.last.text}</p>{/if}
            {#if weather && !now.last.title.startsWith('Weather')}<p class="small dim">{weather}</p>{/if}
            {#if spot.rating === 'DANGEROUS'}{#if !now.last.text.startsWith(`Danger ${now.danger}`) && !now.last.title.startsWith('Danger')}<p>{spot.rows[now.danger] ?? ''}</p>{/if}
              <div class="row"><span class="small dim">Danger die</span><div class="seg faces" role="group" aria-label="Danger die">{#each [6, 5, 4, 3, 2, 1] as n}<button class="num" aria-pressed={n === now.danger} aria-label="Set Danger to {n}" onclick={() => app.setDanger(n)}>{n}</button>{/each}</div></div>
            {:else}<div class="row wrap">{#each offered as name}<button class="btn" disabled={app.busy} onclick={() => { close(); void app.rollDue(name); }}>Roll {name}</button>{/each}</div>{/if}
          {/snippet}
        </Menu>
        {#if due}<button class="btn due" disabled={app.busy} title="The {due} table is due" onclick={() => app.rollDue(due)}>Roll {due}</button>{/if}
        {#if now.waits}<button class="btn due" title="A player's Move failed: the Danger die goes down" onclick={() => app.setDanger(lower(now.danger))}>{now.danger > 1 ? 'Lower to' : 'Back to'} {lower(now.danger)}</button><button class="btn" title="The Danger die stays at {now.danger}" onclick={() => app.leaveDanger()}>Leave it</button>{/if}
      {/if}
      {#if app.referee && (!spot || spot.rating === 'SAFE')}{@render one()}{/if}
      {#if spot}<button class="btn main" disabled={app.busy} title={spot.rating === 'SAFE' ? 'Roll the Difficulty die; no time passes' : `Roll the Difficulty die, and a ${unit} passes`} onclick={() => app.move()}>Move d{spot.die}</button>{/if}
    </div>
  {:else}
    <div class="time">
      {#each app.doc.timers.slice(0, 3) as t (t.id)}<button class="btn plain timer num" class:low={t.left <= 1} title="{t.name}: {t.left} {t.left === 1 ? 'turn' : 'turns'} left. Press to change it" onclick={() => (setting = true)}><span class="cut">{t.name}</span> <b>{t.left}</b></button>{/each}
      {#if app.doc.timers.length > 3}<button class="btn plain num" aria-label="All timers" onclick={() => (setting = true)}>+{app.doc.timers.length - 3}</button>{/if}
      {#if !app.doc.timers.length}{@render light('Torch', 6)}{@render light('Lantern', 24)}{/if}
      {@render one()}
      <Menu label="Set the time and timers" up right wide bind:open={setting}>
        {#snippet button()}Set the time…{/snippet}
        {#snippet children()}
          <div class="row small">{#each [['Day', Math.floor(app.doc.clock / DAY) + 1, 1, 9999, DAY], ['Watch', Math.floor((app.doc.clock % DAY) / WATCH) + 1, 1, 6, WATCH], ['Turn', Math.floor((app.doc.clock % WATCH) / TURN) + 1, 1, WATCH / TURN, TURN]] as [l, v, least, most, step]}<label class="row">{l} <input class="n" type="number" min={least} max={most} value={v} onchange={(e) => { const n = Math.max(+least!, Math.min(+most!, Math.round(+e.currentTarget.value) || 1)); app.setClock(app.doc.clock + (n - +v!) * +step!); e.currentTarget.value = String(n); }} /></label>{/each}</div>
          <p class="small dim">Setting the time burns no torches. Time that passes does:</p>
          <div class="row wrap">{#each [['Turn', TURN], ['Hour', 60], ['Watch', WATCH], ['Day', DAY]] as [l, m]}<button class="btn" onclick={() => app.pass(m as number)}>+ {l}</button>{/each}</div>
          {#each app.doc.timers as t (t.id)}
            <div class="card">
              <div class="row"><input aria-label="Timer name" value={t.name} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) timer(t.id, (x) => (x.name = v)); }} /><button class="icon" aria-label="Remove {t.name}" title="Remove" onclick={() => app.edit((d) => { d.timers = d.timers.filter((x) => x.id !== t.id); })}><Icon name="trash" size={17} /></button></div>
              <div class="row small"><label class="row">Left <input class="n" type="number" min="0" value={t.left} onchange={(e) => { const v = Math.max(0, +e.currentTarget.value || 0); timer(t.id, (x) => (x.left = v)); }} /></label>
                <label class="row" title="0 means it runs once">Again every <input class="n" type="number" min="0" value={t.every} onchange={(e) => { const v = Math.max(0, +e.currentTarget.value || 0); timer(t.id, (x) => (x.every = v)); }} /></label></div>
              <label class="row small"><span style="white-space:nowrap">Then offer</span><select value={t.table ?? ''} onchange={(e) => { const v = e.currentTarget.value; timer(t.id, (x) => (x.table = v || undefined)); }}><option value="">nothing</option>{#each app.doc.tables as b}<option value={b.id}>{b.name}</option>{/each}</select></label>
              {#if t.table}<label class="row small">if a d6 rolls <input class="n" aria-label="Comes up on this or less on a d6" type="number" min="1" max="6" value={t.chance ?? 6} onchange={(e) => { const v = Math.max(1, Math.min(6, Math.round(+e.currentTarget.value) || 1)); timer(t.id, (x) => (x.chance = v)); }} /> or less</label>{/if}
            </div>
          {:else}<p class="empty">No timers. Add a torch and you will be told when it goes out.</p>{/each}
          <div class="row wrap">{@render light('Torch', 6)}{@render light('Lantern', 24)}
            <button class="btn" onclick={() => app.edit((d) => { d.timers.push({ id: uid(), name: 'Encounter check', left: 2, every: 2, chance: 1, table: d.tables.find((t) => /wander|encounter/i.test(t.name))?.id }); })}><Icon name="plus" size={16} />Repeating check</button></div>
          <p class="small dim">A turn is 10 minutes. Timers count in turns.</p>
        {/snippet}
      </Menu>
    </div>
  {/if}
</div>
{#snippet clock()}<span class="clock" data-testid="clock"><span class="num">{app.clockText()}</span>{#if pips}<span class="pips" role="img" title={pips.label} aria-label={pips.label}>{#each { length: pips.of } as _, i}<i class:on={i <= pips.at}></i>{/each}</span>{/if}</span>{/snippet}
{#snippet one()}<button class="btn" title="Pass one {unit} (.)" disabled={!!spot && app.busy} onclick={() => app.passOne()} data-testid="pass">+1 {unit}</button>{/snippet}
{#snippet light(name: string, left: number)}<button class="btn" title="{name}: {left} turns" onclick={() => app.edit((d) => { d.timers.push({ id: uid(), name, left, every: 0 }); })}><Icon name="plus" size={16} />{name}</button>{/snippet}

<style>
  .play { position: relative; display: flex; align-items: center; gap: 4px; padding: 5px 7px; max-width: 100%; }
  .dice, .time { display: flex; align-items: center; gap: 1px; min-width: 0; } .time { gap: 4px; }
  .d { border: 0; background: none; padding: 2px; border-radius: var(--r); min-height: var(--hit); display: grid; place-items: center; }
  .d:hover { background: var(--inset); } .d polygon { fill: var(--inset); stroke: var(--text); stroke-width: 1.3; stroke-linejoin: round; } .d:hover polygon { fill: var(--panel); stroke: var(--accent); }
  .d text { font: 600 8.500px var(--font); text-anchor: middle; fill: var(--text); }
  .roll { margin-left: 6px; }
  .sides { display: flex; gap: 2px; padding: 2px; border-radius: 22px; background: var(--inset); flex: none; }
  .side { position: relative; width: 40px; height: 34px; border: 0; border-radius: 17px; background: none; color: var(--hue); display: grid; place-items: center; } .side:hover { background: var(--panel); } .side[aria-pressed='true'] { background: var(--hue); color: var(--accent-text); }
  .dot { position: absolute; right: 5px; top: 3px; width: 9px; height: 9px; border-radius: 50%; background: var(--danger); }
  .clock { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; padding: 0 6px; white-space: nowrap; } .play :global(.danger) { background: var(--danger); color: var(--accent-text); }
  .faces button[aria-pressed='true'] { background: var(--danger); }
  .timer { font-weight: 400; padding: 0 7px; max-width: 9.5rem; min-width: 0; } .timer b { font-weight: 700; } .timer.low { color: var(--danger); }
  .pool { position: absolute; left: 50%; bottom: calc(100% + 8px); translate: -50% 0; }
  .pool { display: flex; gap: 6px; padding: 6px; align-items: center; width: max-content; max-width: calc(100vw - 16px); }
  .die { padding: 0 8px; gap: 3px; }
  .card { border: 1px solid var(--line); border-radius: var(--r); padding: 8px; display: grid; gap: 6px; } .n { width: 64px; }
  .where { max-width: 9rem; } .due { border-color: var(--accent); color: var(--accent); }
  .pips { display: inline-flex; gap: 3px; } .pips i { width: 6px; height: 6px; border-radius: 50%; border: 1px solid var(--dim); } .pips i.on { background: var(--text); border-color: var(--text); }
  @container (max-width: 790px) { .pool { flex-wrap: wrap; justify-content: center; max-width: calc(100cqw + 20px); gap: 4px; } .pool .seg button { padding-inline: 6px; } .play, .time { flex-wrap: wrap; justify-content: center; } }
  @media (max-width: 719px) {
    .play { border: 0; box-shadow: none; border-radius: 0; width: 100%; padding: 4px 8px; flex-wrap: wrap; justify-content: center; }
    .dice, .time { width: 100%; justify-content: space-between; } .time { flex-wrap: wrap; justify-content: center; } .d { padding: 0; min-height: 40px; } .d svg { width: 30px; height: 30px; }
    .pool { flex-wrap: wrap; width: calc(100vw - 16px); justify-content: center; }
  }
</style>
