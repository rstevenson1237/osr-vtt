<script lang="ts">
  // The way into somebody's room: a name, and nothing else.
  import { onDestroy } from 'svelte';
  import { app } from '../lib/store.svelte';
  import Dialog from './Dialog.svelte';
  interface Wait { opened: Promise<void>; stop(): void }
  const id = app.asked;
  let name = $state(app.myName), busy = $state(false), wrong = $state(''), waits = $state.raw<Wait | null>(null);
  async function join(e?: Event) {
    e?.preventDefault(); if (busy || !name.trim()) return;
    waits?.stop(); waits = null; busy = true; wrong = '';
    try { await app.joinRoom(id, name.trim().slice(0, 60)); if (app.homing) { app.homing = false; await app.comeHome(); } } catch (x) {
      wrong = x instanceof Error ? x.message : 'That did not work. Try again.';
      if (x instanceof Error && 'opened' in x) { const w = x as unknown as Wait; waits = w; void w.opened.then(() => { if (waits !== w) return; waits = null; void join(); }); }
    }
    busy = false;
  }
  // Somebody who has been in this room before walks straight back in, after a reload too.
  const before = app.roomsSeen().find((r) => r.id === id);
  if (before) { name ||= before.referee ? 'Referee' : 'Guest'; void join(); }
  onDestroy(() => { waits?.stop(); waits = null; });
  function away() { history.replaceState(null, '', location.pathname); app.dialog = ''; if (!app.open) void app.start(); }
</script>
<Dialog title={busy ? 'Joining the room…' : 'Join a room'} close={away}>
  <form onsubmit={join}>
    <label class="field"><span>What should the others call you?</span><input bind:value={name} maxlength="60" autocomplete="nickname" data-testid="join-name" /></label>
    {#if wrong}<p class="small" role="alert">{wrong}</p>{/if}
    <div class="row"><span class="small dim grow">No account needed.</span><button type="button" class="btn" onclick={away}>Not now</button><button class="btn main" disabled={busy || !!waits || !name.trim()}>{busy ? 'Joining…' : waits ? 'Waiting…' : 'Join'}</button></div>
  </form>
</Dialog>
<style>form { display: grid; gap: 14px; }</style>
