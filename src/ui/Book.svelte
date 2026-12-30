<script lang="ts">
  // A campaign that was played beside a setting's book becomes one with it: which of the two is right is asked once.
  import { app } from '../lib/store.svelte';
  import Dialog from './Dialog.svelte';
  const book = app.asked, what = app.differs(book);
  const answer = (by?: 'book' | 'table') => { if (by) app.join(book, by); else app.join(''); app.dialog = ''; };
</script>
<Dialog title="One campaign with the book" close={() => (app.dialog = '')}>
  <p>From now on this table and the book share one clock and one party in this browser. They do not say the same of: <strong>{what.join(', ')}</strong>. Which is right?</p>
  <div class="row wrap"><button class="btn main" onclick={() => answer('book')}>The book</button><button class="btn" onclick={() => answer('table')}>This table</button><button class="btn plain" onclick={() => answer()}>Leave them apart</button></div>
</Dialog>
