import { expect, test, type Browser, type Page } from '@playwright/test';

const drag = async (page: Page, x: number, y: number, X: number, Y: number) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move((x + X) / 2, (y + Y) / 2, { steps: 4 }); await page.mouse.move(X, Y, { steps: 4 }); await page.mouse.up(); };
/** The colour of one spot on the map. Both windows are the same size and show the same, so a spot is the same place in each. */
const colour = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, r = c.getBoundingClientRect(), k = c.width / r.width; return [...c.getContext('2d')!.getImageData((x! - r.left) * k, (y! - r.top) * k, 1, 1).data].slice(0, 3).join(); }, [x, y]);
const FLOOR = '255,255,255';
const saved = (page: Page) => expect(page.getByTestId('status')).toHaveText('Saved in the room');
const person = async (browser: Browser) => { const page = await (await browser.newContext()).newPage(); page.on('pageerror', (e) => { throw e; }); return page; };

/** The referee signs in and opens a room; a guest joins by its link, with a name and nothing else. */
async function table(browser: Browser, start: 'start-dungeon' | 'start-sample') {
  const referee = await person(browser), guest = await person(browser);
  await referee.goto('/'); await referee.getByTestId('online').click();
  await expect(referee.getByTestId(start)).toBeDisabled();
  await referee.getByTestId('google').click(); await referee.getByTestId(start).click(); await saved(referee);
  await referee.getByRole('button', { name: 'People in this room' }).click();
  const link = await referee.getByTestId('room-link').inputValue(); await referee.keyboard.press('Escape');
  await guest.goto(link); await guest.getByTestId('join-name').fill('Ada'); await guest.keyboard.press('Enter'); await saved(guest);
  await expect(referee.getByTestId('people')).toHaveText('2'); await expect(guest.getByTestId('people')).toHaveText('2');
  return { referee, guest, link };
}

test('what one draws the other sees, and each undoes only their own', async ({ browser }) => {
  const { referee, guest } = await table(browser, 'start-dungeon');
  await drag(referee, 260, 200, 440, 380);
  await expect.poll(() => colour(guest, 349, 308)).toBe(FLOOR);
  await guest.keyboard.press('r'); await drag(guest, 620, 200, 800, 380);
  await expect.poll(() => colour(referee, 709, 308)).toBe(FLOOR);
  // The guest drew last, but the referee's undo is for the referee's room.
  await referee.keyboard.press('Control+z');
  await expect.poll(() => colour(guest, 349, 308)).not.toBe(FLOOR); expect(await colour(guest, 709, 308)).toBe(FLOOR); expect(await colour(referee, 709, 308)).toBe(FLOOR);
  await referee.keyboard.press('Control+Shift+z'); await expect.poll(() => colour(guest, 349, 308)).toBe(FLOOR);
  await saved(referee); await referee.reload(); await saved(referee); await referee.getByRole('button', { name: 'Show the whole map' }).click();
  await expect(referee.getByTestId('people')).toHaveText('2');
});

test('tokens move for everybody, are seen in mid-drag, and are never undone', async ({ browser }) => {
  const { referee, guest } = await table(browser, 'start-dungeon');
  await drag(referee, 260, 200, 800, 560);
  for (const page of [referee, guest]) await page.getByRole('tab', { name: 'Party' }).click();
  await referee.getByRole('button', { name: 'Character', exact: true }).click(); const name = referee.getByLabel('Name', { exact: true }); await expect(name).toBeFocused(); await name.fill('Brannoc'); await referee.keyboard.press('Tab');
  await expect(guest.getByText('Brannoc')).toBeVisible();
  await referee.keyboard.press('Escape'); await referee.keyboard.press('v');
  // Finds the token by its colour, which nothing else on the map has.
  const at = (page: Page) => page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, r = c.getBoundingClientRect(), k = c.width / r.width, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let x = 0, y = 0, n = 0;
    const want = getComputedStyle(document.querySelector('.disc')!).backgroundColor.match(/\d+/g)!.map(Number);
    for (let i = 0; i < d.length; i += 4) if (d[i] === want[0] && d[i + 1] === want[1] && d[i + 2] === want[2]) { x += (i / 4) % c.width; y += Math.floor(i / 4 / c.width); n++; }
    return n > 50 ? { x: Math.round(x / n / k + r.left), y: Math.round(y / n / k + r.top) } : null;
  });
  await expect.poll(() => at(guest)).not.toBeNull();
  const from = (await at(guest))!, X = from.x + (from.x > 530 ? -144 : 144);
  await guest.mouse.move(from.x, from.y); await guest.mouse.down(); await guest.mouse.move(X, from.y, { steps: 8 }); await guest.waitForTimeout(100); await guest.mouse.move(X + 1, from.y);
  await expect.poll(async () => Math.abs(((await at(referee))?.x ?? 0) - X), { message: 'held, not yet put down' }).toBeLessThan(40);
  await guest.mouse.up(); await saved(guest);
  await expect.poll(async () => Math.abs(((await at(referee))?.x ?? 0) - X)).toBeLessThan(40);
  // The guest drew nothing, so there is nothing to undo. The referee undoes the room, and the token stays where the guest put it.
  await expect(guest.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await referee.keyboard.press('Control+z'); await expect.poll(() => colour(guest, 277, 523)).not.toBe(FLOOR);
  expect(Math.abs((await at(referee))!.x - X)).toBeLessThan(40);
});

test('two changes to one character at the same moment both hold', async ({ browser }) => {
  const { referee, guest } = await table(browser, 'start-sample');
  for (const page of [referee, guest]) { await page.getByRole('tab', { name: 'Party' }).click(); await page.locator('aside .who').first().click(); }
  const hits = (page: Page) => page.locator('aside .hp b').first(), before = parseInt((await hits(guest).textContent())!, 10);
  await Promise.all([referee.getByLabel('Name', { exact: true }).fill('Renamed').then(() => referee.keyboard.press('Enter')), guest.locator('aside .hp button').first().click()]);
  for (const page of [referee, guest]) { await expect(page.locator('aside .who').first()).toContainText('Renamed'); await expect(hits(page)).toContainText(`${before - 1}/`); }
});

test('the referee starts and resets a fight, and only the referee sees what is hidden', async ({ browser }) => {
  const { referee, guest } = await table(browser, 'start-sample');
  await expect(referee.getByTestId('tool-fog')).toBeVisible(); await expect(guest.getByTestId('tool-fog')).toHaveCount(0);
  for (const page of [referee, guest]) await page.getByRole('tab', { name: 'Party' }).click();
  await expect(guest.getByRole('button', { name: 'Reset the table…' })).toHaveCount(0);
  await referee.getByRole('button', { name: 'Start a fight' }).click(); await referee.getByRole('button', { name: 'One by one' }).click();
  await expect(guest.getByText(/^Round 1/)).toBeVisible();
  await referee.getByRole('button', { name: 'Reset the table…' }).click(); await referee.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(guest.getByText(/^Round 1/)).toHaveCount(0);
  await guest.getByRole('tab', { name: 'Journal' }).click(); await expect(guest.getByRole('log')).toContainText('The table was reset');
});

test('a campaign from this device goes into a room, and the copy here stays', async ({ browser }) => {
  const page = await person(browser);
  await page.goto('/'); await page.getByTestId('start-sample').click(); await expect(page.getByTestId('status')).toHaveText('Saved in this browser');
  await page.getByRole('button', { name: 'Campaign menu' }).click(); await page.getByRole('button', { name: 'Play this with others…' }).click();
  await page.getByTestId('google').click(); await page.getByTestId('share-open').click(); await saved(page);
  await page.goto('/'); await expect(page.getByTestId('status')).toHaveText('Saved in this browser');
  await page.getByRole('button', { name: 'Campaign menu' }).click(); await page.getByRole('button', { name: 'New or open…' }).click(); await expect(page.getByText('Your rooms')).toBeVisible();
});

/** A setting's dungeon as its book hands it over: two rooms, all of it open to be seen once the party is in. */
const room = (of: string, x: number) => ({ t: 'shape', form: 'rect', of, pts: [[x, 2], [x + 6, 2], [x + 6, 8], [x, 8]] });
const book = (code: string, name: string) => ({ format: 'setting-tabletop', version: 3, setting: 'the-isle', title: 'The Isle', region: code, name, rating: 'DANGEROUS', die: 'd6',
  maps: [{ id: code, name, keys: [{ code: `${code}.1`, name: 'The Hall', note: 'Quiet.', to: [] }], map: { format: 'osr-map', version: 1, id: code, name, scale: { per: 5, unit: 'feet' }, look: { floor: '#ffe0a0' }, drawing: [room(`${code}.1`, 2), room(`${code}.2`, 8), { t: 'key', n: `${code}.1`, name: '', x: 5, y: 5 }] } }] });
/** How many spots of the map are that floor's colour. */
const floor = (page: Page) => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] === 255 && d[i + 1] === 224 && d[i + 2] === 160) n++; return n; });

/** Stands in for a page of the book: any page without the app, with the file setting_builder keeps a copy of, and what it last heard from the room. */
async function sheets(browser: Browser) {
  const page = await person(browser);
  await page.goto('/tour.html');
  await page.evaluate(async () => { const w = window as any, file = '/osr-cloud.mjs'; w.cloud = await import(/* @vite-ignore */ file); w.hears = { changed: (all: any) => { w.seats = all.seats; w.all = all; }, status: (now: string) => { w.status = now; }, closed: () => { w.status = 'closed'; } }; });
  return page;
}
const hero = (id: string, name: string) => ({ id, class: 'Fighter', name, level: 2, wounds: 0, madness: 0, luck: 0, coins: 40, armorType: {}, conditions: [], weapons: [], features: [], carried: [], dice: Object.fromEntries(['combat', 'skill', 'magic'].map((k) => [k, { size: 'd6', pool: 2, ready: 2 }])) });
const seat = (page: Page, id: string) => page.evaluate((id) => (window as any).seats?.find((s: any) => s.id === id), id);

const maps = (page: Page) => page.getByRole('button', { name: 'Maps', exact: true });
/** A player has the name of the map, and nothing to open. */
const mapName = (page: Page) => page.getByTestId('map-name');
const come = async (page: Page, id: string, name: string) => { await page.goto(`/?room=${id}`); await page.getByTestId('join-name').fill(name); await page.keyboard.press('Enter'); await saved(page); };
/** The pages of a book with two dungeons, for whoever opens its table. */
const shelved = (page: Page, all = [book('HA', 'The Vault'), book('HB', 'The Crypt')]) => page.route((u) => u.pathname.startsWith('/book/'), (r) => {
  const code = /(\w+)\.json/.exec(r.request().url())?.[1]; if (!code) return r.fulfill({ contentType: 'text/html', body: 'The book' });
  return r.fulfill({ json: all.find((x) => x.region === code) ?? { format: 'setting-tabletop-list', setting: 'the-isle', regions: all.map((x) => ({ code: x.region, name: x.name, maps: x.maps.map((m) => ({ id: m.id, name: m.name })) })) } });
});
/** What the book does: a room for its characters, with its table set up. */
const roomOf = (page: Page, party: object[] = [], more: object = {}, table = true) => page.evaluate(async ([party, more, table]) => { const w = window as any, { cloud, hears } = w; await cloud.signIn(); const id = await cloud.makeRoom('The Isle', 'Referee', 'the-isle'); if (table) await cloud.setTable(id, '/book/tabletop/index.json'); w.party = await cloud.Party.open(id, 'Referee', hears); await w.party.send({ characters: (party as object[]).map((now) => ({ now })), ...(more as object) }); return id as string; }, [party, more, table] as const);
/** A book's table with its referee and a guest at it. `page` is the referee's book. */
async function bookTable(browser: Browser, party = [hero('one', 'Brannoc')], all?: ReturnType<typeof book>[]) {
  const page = await sheets(browser), referee = await page.context().newPage(), guest = await person(browser); referee.on('pageerror', (e) => { throw e; });
  for (const x of [referee, guest]) { await x.emulateMedia({ reducedMotion: 'reduce' }); await shelved(x, all); }
  const id = await roomOf(page, party); await referee.goto(`/?room=${id}`); await saved(referee); await come(guest, id, 'Ada'); await expect(referee.getByTestId('people')).toHaveText('2');
  return { page, referee, guest, id };
}

test('a book\'s map reaches everybody as its drawing, and the party moves only when the referee moves it', async ({ browser }) => {
  const { page, referee, guest, id } = await bookTable(browser);
  await expect(maps(referee)).toContainText('HA The Vault'); await expect(mapName(guest)).toHaveText('The Vault');
  await expect.poll(() => floor(referee)).toBeGreaterThan(5000); const seen = await floor(referee); await expect.poll(async () => Math.abs((await floor(guest)) - seen) / seen).toBeLessThan(.02);
  // The referee looks at another map alone.
  await maps(referee).click(); await expect(referee.getByTestId('book-maps').getByRole('button')).toHaveCount(2); await referee.getByRole('button', { name: 'HB The Crypt' }).click(); await expect(maps(referee)).toContainText('HB The Crypt'); await saved(referee);
  await expect(referee.getByTestId('away')).toContainText('Only you see this map. The party is on HA The Vault.'); await expect(mapName(guest)).toHaveText('The Vault');
  // Then takes the party there: the guest's screen, the token and the book's region go along.
  await referee.getByTestId('move-party').click(); await expect(mapName(guest)).toHaveText('The Crypt'); await expect.poll(() => page.evaluate(() => (window as any).all.time?.passing)).toMatchObject({ region: 'the-isle/HB', map: 'HB', stood: { HA: 'HA', HB: 'HB' } });
  await expect.poll(() => floor(guest)).toBeGreaterThan(5000); await expect(referee.getByTestId('away')).toHaveCount(0);
  // The book sends them back, and everybody follows.
  await page.evaluate(() => { const w = window as any, t = w.all.time; return w.party.send({ time: { ...t, passing: { ...t.passing, region: 'the-isle/HA', map: 'HA' } } }); });
  await expect(mapName(guest)).toHaveText('The Vault'); await expect(maps(referee)).toContainText('HA The Vault');
  // One link for the players, and a way to the other tab on both sides.
  await referee.getByRole('button', { name: 'People in this room' }).click(); await expect(referee.getByTestId('room-link')).toHaveValue(new RegExp(`/book/player\\.html\\?room=${id}$`)); await referee.keyboard.press('Escape');
  await expect(referee.getByTestId('beside')).toHaveAttribute('href', /region\/HA\/index\.html$/); await expect(guest.getByTestId('beside')).toHaveAttribute('href', new RegExp(`player\\.html\\?room=${id}$`));
});

test('the referee sets the grid and the colours of the maps for everybody', async ({ browser }) => {
  const { referee, guest, id } = await bookTable(browser);
  await expect.poll(() => floor(guest)).toBeGreaterThan(5000); const lined = await floor(guest);
  await maps(referee).click(); await referee.getByLabel('Show the grid').uncheck(); // The lines of the grid cover some of the floor.
  await expect.poll(() => floor(guest)).toBeGreaterThan(lined * 1.015); const bare = await floor(guest);
  await referee.getByLabel('In its own colours').uncheck(); await expect.poll(() => floor(guest)).toBe(0); await expect.poll(() => floor(referee)).toBe(0); await saved(referee);
  // It holds for whoever comes in later, and on the next map.
  const late = await person(browser); await late.emulateMedia({ reducedMotion: 'reduce' }); await shelved(late); await come(late, id, 'Bo'); expect(await floor(late)).toBe(0); await late.close();
  await referee.getByLabel('In its own colours').check(); await expect.poll(() => floor(guest)).toBeGreaterThan(lined * 1.015);
  await referee.getByLabel('Show the grid').check(); await expect.poll(() => floor(guest)).toBeLessThan((lined + bare) / 2);
  await guest.screenshot({ path: 'test-results/player-bar.png' });
});

test('a player rolls Move, and a failure waits for the referee to lower the Danger die', async ({ browser }) => {
  const { referee, guest } = await bookTable(browser), clock = guest.getByTestId('clock'), side = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
  await side(guest, 'Time'); await expect(guest.getByRole('button', { name: 'Timers', exact: true })).toHaveCount(0); await expect(guest.getByRole('button', { name: /Danger/ })).toHaveCount(0); await expect(guest.getByTestId('pass')).toHaveCount(0);
  await expect(clock).toContainText('turn 1'); const move = guest.getByRole('button', { name: 'Move d6' }), dot = referee.getByTestId('side-time').locator('.dot');
  for (let i = 2; i < 60 && !(await dot.isVisible()); i++) { await move.click(); await expect(guest.getByTestId('toast')).toContainText('Difficulty'); await expect(move).toBeEnabled(); await saved(guest); await guest.waitForTimeout(150); }
  await expect(clock).not.toContainText('turn 1,'); await side(referee, 'Time'); await expect(referee.getByRole('button', { name: 'Danger 6' })).toBeVisible();
  await referee.getByRole('button', { name: 'Lower to 5' }).click(); await expect(referee.getByRole('button', { name: 'Danger 5' })).toBeVisible(); await expect(referee.getByRole('button', { name: 'Leave it' })).toHaveCount(0);
});

test('a player sees what the referee shows: no numbers, no names before their time, and a locked door as a plain one', async ({ browser }) => {
  const { referee, guest } = await bookTable(browser);
  await expect(guest.getByRole('tab', { name: 'Keys' })).toHaveCount(0); await expect(guest.getByRole('tab', { name: 'Tables' })).toHaveCount(0);
  const find = async (words: string) => { await guest.getByRole('button', { name: 'Find anything' }).click(); await guest.getByRole('dialog').getByRole('combobox').fill(words); const text = await guest.getByRole('dialog').innerText(); await guest.getByRole('dialog').getByRole('combobox').fill(''); await guest.keyboard.press('Escape'); return text; };
  expect(await find('Hall')).not.toContain('The Hall');
  await referee.getByRole('tab', { name: 'Keys' }).click(); await referee.locator('aside li button.head').first().click(); await referee.getByLabel('Players see this place by name').check(); await saved(referee);
  await expect.poll(() => find('Hall')).toContain('The Hall'); expect(await find('Hall')).not.toContain('HA.1');
  await expect(guest.locator('body')).not.toContainText('HA');
  await guest.screenshot({ path: 'test-results/players-view.png' }); await referee.screenshot({ path: 'test-results/referees-view.png' });
});

test('the players draw a map of their own, and only the referee sees the one it is drawn from', async ({ browser }) => {
  const { referee, guest, id } = await bookTable(browser), link = `/?room=${id}`;
  const mapsIn = async (page: Page) => { await maps(page).click(); const all = await page.locator('.list button:visible').allInnerTexts(); await page.keyboard.press('Escape'); return all.map((t) => t.replace(/\s+/g, ' ').trim()); };
  await expect.poll(() => floor(guest)).toBeGreaterThan(5000);
  await maps(referee).click(); await referee.getByRole('group', { name: 'Drawn by' }).getByRole('button', { name: 'The players' }).click(); await saved(referee);
  // The guest is on blank paper with the party; the referee stays where they were.
  await expect.poll(() => floor(guest)).toBe(0); expect(await floor(referee)).toBeGreaterThan(5000);
  // Nobody of the party has been in the crypt, so the guest is not told of it.
  await expect(mapName(guest)).toHaveText('The Vault'); expect(await mapsIn(referee)).toEqual(['HA The Vault Players draw it Party', 'HB The Crypt', 'The Vault Party']);
  for (const page of [referee, guest]) { await page.getByRole('tab', { name: 'Party' }).click(); await expect(page.locator('aside .who')).toHaveCount(1); }
  // What the guest draws and keys is theirs to read, and the referee's screen does not move.
  await guest.keyboard.press('r'); await drag(guest, 620, 200, 800, 380); await saved(guest);
  const see = (name: string) => referee.getByRole('group', { name: 'Map you see' }).getByRole('button', { name }); await expect(see('Your map')).toHaveAttribute('aria-pressed', 'true');
  await see("Players' map").click();
  await expect.poll(() => floor(referee)).toBe(0); await see('Your map').click(); await expect.poll(() => floor(referee)).toBeGreaterThan(5000);
  // A room picked on the referee's map goes across, without its key.
  const spot = await referee.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, r = c.getBoundingClientRect(), k = c.width / r.width, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let x = 1e9, y = 1e9; for (let i = 0; i < d.length; i += 4) if (d[i] === 255 && d[i + 1] === 224 && d[i + 2] === 160) { x = Math.min(x, (i / 4) % c.width); y = Math.min(y, Math.floor(i / 4 / c.width)); } return { x: x / k + r.left + 14, y: y / k + r.top + 14 }; });
  await referee.keyboard.press('v'); await referee.mouse.click(spot.x, spot.y);
  await referee.screenshot({ path: 'test-results/referees-own-map.png' });
  await referee.getByRole('button', { name: "Copy to the players' map" }).click(); await saved(referee);
  await guest.getByRole('button', { name: 'Show the whole map' }).click(); await guest.screenshot({ path: 'test-results/players-map.png' });
  await guest.getByRole('tab', { name: 'Keys' }).click(); await expect(guest.getByText('No keys yet.')).toBeVisible();
  // A fight runs on the players' map from either.
  await referee.getByRole('tab', { name: 'Party' }).click(); await referee.getByLabel('Kind of foe').fill('Goblin'); await referee.keyboard.press('Enter'); await guest.getByRole('tab', { name: 'Party' }).click();
  await expect(guest.locator('aside .who')).toHaveCount(2); await referee.getByRole('button', { name: 'Start a fight' }).click(); await expect(guest.getByText(/^Round 1/)).toBeVisible();
  // Coming back, a guest is on the players' map, and so is the referee until they open their own.
  await saved(guest); await guest.goto(link); await guest.getByTestId('join-name').waitFor({ timeout: 2000 }).then(() => guest.keyboard.press('Enter')).catch(() => {}); await saved(guest); expect(await floor(guest)).toBe(0); await expect(mapName(guest)).toHaveText('The Vault');
  // The referee shows their map after all, and everybody is on it.
  await maps(referee).click(); await referee.getByRole('group', { name: 'Drawn by' }).getByRole('button', { name: 'The referee' }).click();
  await expect.poll(() => floor(guest)).toBeGreaterThan(1000);
});

test('a character is the same one on its sheet and at the table', async ({ browser }) => {
  const book = await sheets(browser), player = await sheets(browser), made = [hero('one', 'Brannoc'), hero('two', 'Sel')];
  const id = await roomOf(book, made); await shelved(book);
  // The referee's table opens with no name asked, and the party is at it.
  await book.goto(`/?room=${id}`); await saved(book); await book.getByRole('tab', { name: 'Party' }).click();
  await expect(book.locator('aside .who')).toHaveCount(2); await expect(book.locator('aside .who').first()).toContainText('Brannoc');
  await player.evaluate(async (id) => { const w = window as any; w.party = await w.cloud.Party.open(id, 'Ada', w.hears); await w.party.claim('one'); }, id);
  await expect.poll(async () => (await seat(player, 'one'))?.player).toBe('Ada');
  // From the sheet to the token, and back.
  await player.evaluate(async () => { const w = window as any, was = w.seats.find((s: any) => s.id === 'one').character; await w.party.send({ characters: [{ was, now: { ...was, wounds: 1, coins: 7 } }] }); });
  await book.locator('aside .who').first().click(); const wounds = book.getByRole('group', { name: /^Wounds of Brannoc/ });
  await expect(wounds).toHaveAccessibleName('Wounds of Brannoc, 1 of 2');
  await wounds.getByRole('button', { name: 'Wounds 2' }).click();
  await expect.poll(async () => (await seat(player, 'one')).character).toMatchObject({ wounds: 2, coins: 7, name: 'Brannoc' });
  // What a sheet cannot hold goes back to what it says.
  const armor = book.getByLabel('Armor'); await armor.fill('Shield'); await armor.press('Tab'); await expect.poll(async () => (await seat(player, 'one')).character.armorType.S).toBe(true);
  await armor.fill('Shield of tin'); await armor.press('Tab'); await expect(armor).toHaveValue('Shield');
  // A token taken off the table stays off after a reload, and the character can be brought back.
  await book.getByRole('button', { name: 'Take off the table' }).click(); await saved(book); await book.reload(); await saved(book); await book.getByRole('tab', { name: 'Party' }).click();
  await expect(book.locator('aside .who')).toHaveCount(1); await expect.poll(async () => (await seat(player, 'one')).character.wounds).toBe(2);
  await expect(book.getByText('Not at the table')).toBeVisible(); await book.getByRole('button', { name: 'Bring to the table' }).click();
  await expect(book.locator('aside .who')).toHaveCount(2); await saved(book);
  await book.screenshot({ path: 'test-results/shared-party.png' });
});

test('a player\'s dice have the colour of their own character, for everybody', async ({ browser }) => {
  const { referee, guest, id } = await bookTable(browser, [hero('one', 'Brannoc'), hero('two', 'Sel')]), ada = await guest.context().newPage(), chip = (page: Page) => page.getByTestId('result').locator('.chip');
  const paint = async (name: string, n: number) => { await referee.locator('aside .who', { hasText: name }).click(); await referee.getByRole('button', { name: `Colour ${n}`, exact: true }).click(); await referee.locator('aside .who', { hasText: name }).click(); };
  await referee.getByRole('tab', { name: 'Party' }).click(); await paint('Brannoc', 5); await paint('Sel', 3); await saved(referee);
  // Nobody's character yet: the dice are in the look's accent, and the card names no colour.
  await guest.getByTestId('d20').dblclick(); await expect(referee.getByTestId('result')).toContainText('Ada rolled'); await expect(chip(guest)).toHaveCount(0);
  await ada.goto('/tour.html'); await ada.evaluate(async (id) => { const file = '/osr-cloud.mjs', cloud = await import(/* @vite-ignore */ file), party = await cloud.Party.open(id, 'Ada', { changed() {}, status() {}, closed() {} }); await party.claim('two'); }, id);
  await guest.getByRole('tab', { name: 'Party' }).click(); await expect(guest.locator('aside .who', { hasText: 'Sel' })).toContainText('Ada');
  await guest.getByTestId('d8').dblclick(); for (const page of [guest, referee]) { await expect(page.getByTestId('result')).toContainText('d8'); await expect(chip(page)).toHaveCSS('background-color', 'rgb(47, 125, 74)'); }
  await guest.getByRole('button', { name: 'Time', exact: true }).click(); await guest.getByRole('button', { name: 'Move d6' }).click(); await expect(referee.getByTestId('result')).toContainText('Difficulty'); await expect(chip(referee)).toHaveCSS('background-color', 'rgb(47, 125, 74)');
  await referee.getByTestId('d4').dblclick(); await expect(guest.getByTestId('result')).toContainText('d4'); await expect(chip(guest)).toHaveCount(0);
  await referee.getByRole('tab', { name: 'Journal' }).click(); await expect(referee.getByRole('log').locator('.chip')).toHaveCount(2);
});

test('a player takes only a free character, and the referee frees it and deletes the room', async ({ browser }) => {
  const { referee, guest, link } = await table(browser, 'start-sample'), id = new URL(link).searchParams.get('room')!;
  const book = await sheets(browser), ada = await sheets(browser), bo = await sheets(browser);
  await book.evaluate(async ([id, now]) => { const w = window as any; await w.cloud.signIn(); w.party = await w.cloud.Party.open(id, 'Referee', w.hears); await w.party.send({ characters: [{ now }], records: [{ path: ['notes', 'A.1', 'n'], value: { id: 'n', text: 'Secret.' } }] }); }, [id, hero('one', 'Brannoc')] as const);
  for (const [page, name] of [[ada, 'Ada'], [bo, 'Bo']] as const) await page.evaluate(async ([id, name]) => { const w = window as any; w.party = await w.cloud.Party.open(id, name, w.hears); }, [id, name] as const);
  expect((await book.evaluate(() => (window as any).cloud.myRooms())).map((r: any) => r.id)).toContain(id); expect(await ada.evaluate(() => (window as any).cloud.myRooms())).toEqual([]);
  await ada.evaluate(() => (window as any).party.claim('one')); await bo.evaluate(() => (window as any).party.claim('one'));
  await expect.poll(() => bo.evaluate(() => (window as any).status)).toBe('failed'); expect((await seat(ada, 'one')).player).toBe('Ada');
  await ada.evaluate((now) => (window as any).party.send({ characters: [{ now }] }), hero('mine', 'Tamsin')); await expect.poll(async () => (await seat(book, 'mine'))?.player).toBe('Ada');
  await book.evaluate(() => (window as any).party.release('one')); await expect.poll(async () => (await seat(ada, 'one')).owner).toBe('');
  await book.evaluate((id) => (window as any).cloud.deleteRoom(id), id);
  for (const page of [referee, guest]) await expect(page.getByTestId('toast')).toHaveText('The referee has deleted that room.');
  await expect.poll(() => ada.evaluate(() => (window as any).status)).toBe('closed');
  const query = async (collectionId: string) => (await (await fetch('http://127.0.0.1:8080/v1/projects/demo-osr-vtt/databases/(default)/documents:runQuery', { method: 'POST', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId, allDescendants: true }] } }) })).json()) as { document?: { name: string } }[];
  const left = async () => (await Promise.all(['rooms', 'state', 'actors', 'log', 'maps', 'items', 'ground', 'characters', 'records', 'players'].map(query))).flat().flatMap((d) => (d.document?.name.includes(id) ? [d.document.name] : []));
  expect(await left()).toEqual([]);
});

test('the book and the table run on one clock, and the records are the referee\'s', async ({ browser }) => {
  const book = await sheets(browser), other = await sheets(browser), ada = await sheets(browser);
  const id = await roomOf(book, [], { time: { clock: 1440, timers: [{ id: 't', name: 'Torch', left: 6, every: 0 }] }, records: [{ path: ['notes', 'A.1', 'n1'], value: { id: 'n1', text: 'One' } }] });
  // A room made from the book starts its first table at the book's time, and what the table passes the book has.
  const table = await book.context().newPage(), clock = table.getByTestId('clock'); await shelved(table); await table.goto(`/?room=${id}`); await saved(table); await table.getByRole('button', { name: 'Time', exact: true }).click(); await expect(clock).toContainText('Day 2');
  await table.getByRole('button', { name: 'Timers', exact: true }).click(); await table.getByTestId('pass').click(); await expect.poll(() => book.evaluate(() => (window as any).all.time)).toMatchObject({ clock: 1450, timers: [{ left: 5 }] });
  await book.evaluate(() => { const w = window as any; return w.party.send({ time: { ...w.all.time, clock: 2880 } }); }); await table.getByRole('button', { name: 'Time', exact: true }).click(); await expect(clock).toContainText('Day 3');
  // Two devices of the referee's write to one place at once, and both hold.
  await other.evaluate(async (id) => { const w = window as any; await w.cloud.signIn(); w.party = await w.cloud.Party.open(id, 'Referee', w.hears); }, id);
  await Promise.all(([[book, 'n2'], [other, 'n3']] as const).map(([page, n]) => page.evaluate((n) => (window as any).party.send({ records: [{ path: ['notes', 'A.1', n], value: { id: n, text: n } }] }), n)));
  await expect.poll(() => other.evaluate(() => Object.keys((window as any).all.records.notes['A.1']).sort())).toEqual(['n1', 'n2', 'n3']);
  await ada.evaluate(async (id) => { const w = window as any; w.party = await w.cloud.Party.open(id, 'Ada', w.hears); }, id);
  await expect.poll(() => ada.evaluate(() => Object.keys((window as any).all ?? {}).sort())).toEqual(['day', 'seats', 'table']);
  await ada.evaluate(() => (window as any).party.send({ records: [{ path: ['notes', 'A.1', 'n1'] }] })); expect(await ada.evaluate(() => (window as any).status)).toBe('failed');
});

test('a link to no room says so', async ({ browser }) => {
  const page = await person(browser);
  await page.goto('/?room=nothinghere'); await page.getByTestId('join-name').fill('Ada'); await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('There is no room at that link.');
});

test('a guest cannot open a room or list the rooms there are, and a stranger cannot change one', async ({ browser }) => {
  const { link } = await table(browser, 'start-dungeon'), room = new URL(link).searchParams.get('room');
  const token = (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' })).json()) as { idToken: string; localId: string };
  const base = 'http://127.0.0.1:8080/v1/projects/demo-osr-vtt/databases/(default)/documents/rooms', headers = { Authorization: `Bearer ${token.idToken}`, 'Content-Type': 'application/json' };
  const ask = async (path: string, method = 'GET', fields?: object) => (await fetch(base + path, { method, headers, body: fields && JSON.stringify({ fields }) })).status;
  expect(await ask('?documentId=mine', 'POST', { gmUid: { stringValue: token.localId }, schemaVersion: { integerValue: '1' } })).toBe(403);
  expect(await ask('')).toBe(403); expect(await ask(`/${room}`)).toBe(200);
  expect(await ask(`/${room}/state/time`, 'PATCH', { json: { stringValue: '{}' } })).toBe(403);
  // Joining is what gives somebody a hand in the room, but never the referee's seat.
  expect(await ask(`/${room}/players/${token.localId}`, 'PATCH', { name: { stringValue: 'x' } })).toBe(200);
  expect(await ask(`/${room}/state/other`, 'PATCH', { json: { stringValue: '{}' } })).toBe(200);
  expect(await ask(`/${room}`, 'PATCH', { gmUid: { stringValue: token.localId }, schemaVersion: { integerValue: '1' } })).toBe(403);
});

test('a table set up from its book lists every map of it, and what is laid on one of them never changes it', async ({ browser }) => {
  const { referee, guest } = await bookTable(browser);
  await expect(mapName(guest)).toHaveText('The Vault'); await expect(maps(guest)).toHaveCount(0);
  for (const page of [referee, guest]) { await expect(page.getByTestId('tool-room')).toHaveCount(0); await expect(page.getByTestId('tool-erase')).toHaveCount(0); await expect(page.getByTestId('tool-pen')).toBeVisible(); }
  await referee.getByRole('tab', { name: 'Keys' }).click(); await expect(referee.getByRole('button', { name: 'Add a key' })).toHaveCount(0);
  await guest.getByTestId('tool-text').click(); await guest.mouse.click(600, 300); await guest.keyboard.type('Trap here'); await guest.keyboard.press('Enter'); await saved(guest);
  const before = await floor(referee); await referee.locator('aside li button.head').first().click(); await referee.locator('.host canvas').focus(); await referee.keyboard.press('Delete');
  await expect(referee.locator('aside li')).toHaveCount(1); expect(await floor(referee)).toBeGreaterThan(before * .9);
});

test('a roll is shown to everybody under the name of who rolled, unless the referee keeps it secret', async ({ browser }) => {
  const { referee, guest } = await table(browser, 'start-dungeon'), result = (page: Page) => page.getByTestId('result'), log = (page: Page) => page.getByRole('tabpanel').or(page.locator('aside'));
  for (const page of [referee, guest]) await page.emulateMedia({ reducedMotion: 'reduce' });
  await guest.getByTestId('d20').dblclick(); await expect(result(referee)).toContainText('Ada rolled'); await expect(result(guest)).toContainText('d20'); await expect(result(guest)).not.toContainText('Ada');
  await expect(guest.getByTestId('secret')).toHaveCount(0); await expect(guest.getByTestId('roll')).toBeVisible();
  await referee.getByTestId('secret').click(); await referee.getByTestId('d6').dblclick(); await expect(result(referee)).toContainText('d6'); await saved(referee);
  for (const page of [referee, guest]) await page.getByRole('tab', { name: 'Journal' }).click();
  await expect(log(referee).getByText('in secret').first()).toBeVisible();
  await referee.getByTestId('secret').click(); await referee.getByTestId('d8').dblclick(); await expect(result(guest)).toContainText('rolled'); await expect(result(guest)).toContainText('d8');
  await expect(log(guest).getByText('in secret')).toHaveCount(0); await expect(log(guest).getByText(/d6/)).toHaveCount(0); await expect(log(guest).getByText(/Ada:/).first()).toBeVisible();
});

test('a player who comes first waits, and comes in when the referee opens the table', async ({ browser }) => {
  const referee = await sheets(browser), guest = await person(browser); await shelved(referee); const id = await roomOf(referee);
  await guest.goto(`/?room=${id}`); await guest.getByTestId('join-name').fill('Ada'); await guest.keyboard.press('Enter'); await expect(guest.getByRole('alert')).toContainText('as soon as it opens');
  await referee.goto(`/?room=${id}`); await saved(referee);
  await saved(guest); await expect(guest.getByTestId('join-name')).toHaveCount(0); await expect(referee.getByTestId('people')).toHaveText('2');
});

test('players are told of a place when the referee shows it, and have no other map to open', async ({ browser }) => {
  const { referee, guest } = await table(browser, 'start-sample');
  await referee.getByTestId('tool-fog').click(); await referee.getByLabel('Hide unexplored').uncheck();
  for (const page of [referee, guest]) await page.getByRole('tab', { name: 'Keys' }).click();
  const keys = guest.locator('aside li'); await expect(keys.first()).toBeVisible(); const n = await referee.locator('aside li').count(); await expect(keys).toHaveCount(n);
  await expect(guest.getByRole('button', { name: /Renumber/ })).toHaveCount(0);
  await referee.locator('aside li button.head').first().click(); await referee.getByLabel('Players see this place by name').uncheck(); await expect(keys).toHaveCount(n - 1);
  await referee.getByLabel('Players see this place by name').check(); await expect(keys).toHaveCount(n);
  // Other maps are the referee's to open, by the finder too.
  const found = async (page: Page) => { await page.getByRole('button', { name: 'Find anything' }).click(); const box = page.getByRole('dialog'); await box.getByRole('combobox').fill('map'); const n = await box.getByRole('option').filter({ hasText: /Map$/ }).count(); await box.getByRole('combobox').fill(''); await page.keyboard.press('Escape'); return n; };
  expect(await found(referee)).toBeGreaterThan(0); expect(await found(guest)).toBe(0); await expect(maps(guest)).toHaveCount(0);
  await guest.getByRole('button', { name: 'Campaign', exact: false }).first().click(); await expect(guest.getByRole('button', { name: 'Download a backup' })).toHaveCount(0);
});
test('a book\'s campaign comes back to the browser whole, and says so to the book', async ({ browser }) => {
  const { referee, id } = await bookTable(browser); await referee.getByRole('tab', { name: 'Party' }).click();
  await referee.getByPlaceholder('Goblin').fill('Snag'); await referee.getByRole('button', { name: 'Add', exact: true }).click(); await saved(referee);
  await referee.goto(`/?room=${id}&home=1`);
  await expect.poll(() => referee.evaluate(() => JSON.parse(localStorage.getItem('solo-vtt:home') ?? '{}').room)).toBe(id);
  await expect(referee.getByTestId('status')).toHaveText('Saved in this browser'); expect(new URL(referee.url()).search).toBe('');
  await referee.reload(); await referee.getByRole('tab', { name: 'Party' }).click(); await expect(referee.getByText('Snag', { exact: true }).first()).toBeVisible();
});

test('the referee sees under stripes what the players have not explored', async ({ browser }) => {
  const { referee, guest } = await table(browser, 'start-sample');
  for (const page of [referee, guest]) await page.getByRole('tab', { name: 'Keys' }).click();
  const keys = (page: Page) => page.locator('aside li'), hidden = keys(referee).filter({ hasText: 'Not explored' });
  await expect(hidden.first()).toBeVisible(); const all = await keys(referee).count(), n = await hidden.count(); await expect(keys(guest)).toHaveCount(all - n);
  // Most of the screen is one blank colour for the players, and a drawn map for the referee.
  for (const page of [referee, guest]) await page.getByRole('button', { name: 'Show the whole map' }).click();
  const shades = (page: Page) => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, got: Record<string, number> = {}; for (let i = 0; i < d.length; i += 4) { const k = `${d[i]},${d[i + 1]},${d[i + 2]}`; got[k] = (got[k] ?? 0) + 1; } return Math.max(...Object.values(got)) / (d.length / 4); });
  await expect.poll(() => shades(guest)).toBeGreaterThan(.3); const blank = await shades(guest); await expect.poll(() => shades(referee)).toBeLessThan(blank - .1);
  await hidden.first().locator('button.head').click(); await expect(referee.getByLabel('Players see this place by name')).toBeVisible();
});

test('a player picks nothing that gives away unexplored ground', async ({ browser }) => {
  const { referee, guest } = await table(browser, 'start-sample'), options = guest.getByTestId('options');
  await guest.getByRole('button', { name: 'Show the whole map' }).click();
  // The corridor south of the hall, explored part way, and blank ground past it. The line round the corridor ends where the exploring does.
  const RED = '200,57,31', red = () => guest.evaluate((red) => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let far = 0; for (let i = 0; i < d.length; i += 4) if (`${d[i]},${d[i + 1]},${d[i + 2]}` === red) far = Math.max(far, Math.floor(i / 4 / c.width)); const r = c.getBoundingClientRect(); return r.top + far * r.height / c.height; }, RED);
  await guest.mouse.click(900, 600); await expect(options).toHaveCount(0);
  await guest.mouse.click(668, 620); await expect(options).toContainText('Corridor'); await expect.poll(red).toBeGreaterThan(640); expect(await red()).toBeLessThan(662);
  // Locked, the drawing is not theirs to pick, and the referee's still is.
  await guest.keyboard.press('Escape'); await referee.getByRole('button', { name: 'Maps', exact: true }).click(); await referee.getByLabel('Lock this map').check(); await referee.keyboard.press('Escape'); await saved(referee);
  await expect(guest.getByTestId('tool-room')).toHaveCount(0);
  for (const [x, y] of [[668, 620], [530, 470]]) { await guest.mouse.click(x!, y!); await expect(options).toHaveCount(0); }
  await guest.mouse.click(629, 208); await expect(options).toContainText(/Open it|Shut it/);
  await referee.getByRole('button', { name: 'Show the whole map' }).click(); await referee.mouse.click(440, 470); await expect(referee.getByTestId('options')).toContainText('Room');
});
