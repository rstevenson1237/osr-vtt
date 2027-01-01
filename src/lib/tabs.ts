// Everybody plays with two tabs: the book beside the table. Each tab has a name, so that the button at the top of one goes to the
// other where it is open. setting_builder names its tabs the same way in tools/site_assets/referee.js.
export const bookTab = (book: string) => `book-${book}`;
export const tableTab = (book: string) => (book ? `table-${book}` : 'osr-vtt');
/** Goes to a tab, and opens the page there. With `stay`, a tab that is open already keeps its page. */
export function goTab(url: string, name: string, stay = false) {
  const w = window.open(stay ? '' : url, name); if (!w) return;
  if (stay) { let blank = true; try { blank = !w.location.host; } catch { /* another site's page */ } if (blank) w.location.href = url; }
  w.focus();
}
