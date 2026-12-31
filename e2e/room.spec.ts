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
  await expect(referee.getByTestId('tool-fog')).toBeVisible(); await expect(guest.getByTestId('tool-fog')).toHaveCount(0); await expect(guest.getByRole('button', { name: 'Peek' })).toHaveCount(0);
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

test('a map from a setting reaches everybody as its drawing, and its book leads back into the room', async ({ browser }) => {
  const { referee, guest, link } = await table(browser, 'start-dungeon'), maps = (page: Page) => page.getByRole('button', { name: 'Maps', exact: true });
  await referee.getByTestId('map-file').setInputFiles({ name: 'HA.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(book('HA', 'The Vault'))) });
  await expect(maps(guest)).toContainText('HA The Vault'); await saved(referee);
  await expect.poll(() => floor(referee)).toBeGreaterThan(5000); const seen = await floor(referee); await expect.poll(async () => Math.abs((await floor(guest)) - seen) / seen).toBeLessThan(.02);
  await referee.route((u) => u.pathname === '/book/HB.json', (r) => r.fulfill({ json: book('HB', 'The Crypt') }));
  await referee.goto('/?open=/book/HB.json'); await saved(referee);
  await expect(maps(referee)).toContainText('HB The Crypt'); expect(referee.url()).toBe(link); await expect(maps(guest)).toContainText('HB The Crypt');
  await maps(guest).click(); await expect(guest.locator('.list button')).toHaveCount(2);
});

test('a player who has the book opens its map on their own device, not in the room', async ({ browser }) => {
  const { referee, guest } = await table(browser, 'start-dungeon'), file = { name: 'HA.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(book('HA', 'The Vault'))) };
  await referee.getByTestId('map-file').setInputFiles(file); await expect(guest.getByRole('button', { name: 'Maps', exact: true })).toContainText('HA The Vault');
  await guest.route((u) => u.pathname === '/book/HB.json', (r) => r.fulfill({ json: book('HB', 'The Crypt') }));
  await guest.goto('/?open=/book/HB.json'); await expect(guest.getByTestId('status')).toHaveText('Saved in this browser');
  await expect(guest.getByTestId('toast')).toContainText('HB The Crypt is open in a new campaign');
});

test('the players draw a map of their own, and only the referee sees the one it is drawn from', async ({ browser }) => {
  const { referee, guest, link } = await table(browser, 'start-dungeon'), maps = (page: Page) => page.getByRole('button', { name: 'Maps', exact: true });
  const mapsIn = async (page: Page) => { await maps(page).click(); const all = await page.locator('.list button').allInnerTexts(); await page.keyboard.press('Escape'); return all.map((t) => t.replace(/\s+/g, ' ').trim()); };
  await referee.getByTestId('map-file').setInputFiles({ name: 'HA.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(book('HA', 'The Vault'))) });
  await expect(maps(guest)).toContainText('HA The Vault'); await expect.poll(() => floor(guest)).toBeGreaterThan(5000);
  await maps(guest).click(); await expect(guest.getByRole('group', { name: 'Drawn by' })).toHaveCount(0); await guest.keyboard.press('Escape');
  await maps(referee).click(); await referee.getByRole('group', { name: 'Drawn by' }).getByRole('button', { name: 'The players' }).click(); await saved(referee);
  // The guest is on blank paper with the party; the referee stays where they were.
  await expect.poll(() => floor(guest)).toBe(0); expect(await floor(referee)).toBeGreaterThan(5000);
  // Nobody of the party has been on Level 1, so the guest is not told of it.
  expect(await mapsIn(guest)).toEqual(['HA The Vault']); expect(await mapsIn(referee)).toEqual(['Level 1', 'HA The Vault Only yours', "HA The Vault Players'"]);
  for (const page of [referee, guest]) { await page.getByRole('tab', { name: 'Party' }).click(); await expect(page.locator('aside .who')).toHaveCount(1); }
  // What the guest draws and keys is theirs to read, and the referee's screen does not move.
  await guest.keyboard.press('r'); await drag(guest, 620, 200, 800, 380); await saved(guest);
  const see = (name: string) => referee.getByRole('group', { name: 'Map you see' }).getByRole('button', { name }); await expect(see('Your map')).toHaveAttribute('aria-pressed', 'true');
  await see("Players' map").click();
  await expect.poll(() => floor(referee)).toBe(0); await see('Your map').click(); await expect.poll(() => floor(referee)).toBeGreaterThan(5000);
  // A room picked on the referee's map goes across, without its key.
  const items = async () => (await mapsIn(guest)).length; expect(await items()).toBe(1);
  const spot = await referee.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, r = c.getBoundingClientRect(), k = c.width / r.width, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let x = 1e9, y = 1e9; for (let i = 0; i < d.length; i += 4) if (d[i] === 255 && d[i + 1] === 224 && d[i + 2] === 160) { x = Math.min(x, (i / 4) % c.width); y = Math.min(y, Math.floor(i / 4 / c.width)); } return { x: x / k + r.left + 14, y: y / k + r.top + 14 }; });
  await referee.keyboard.press('v'); await referee.mouse.click(spot.x, spot.y);
  await referee.screenshot({ path: 'test-results/referees-own-map.png' });
  await referee.getByRole('button', { name: "Copy to the players' map" }).click(); await saved(referee);
  await guest.getByRole('button', { name: 'Show the whole map' }).click(); await guest.screenshot({ path: 'test-results/players-map.png' });
  await guest.getByRole('tab', { name: 'Keys' }).click(); await expect(guest.getByText('No keys yet.')).toBeVisible();
  // A fight runs on the players' map from either.
  await referee.getByRole('tab', { name: 'Party' }).click(); await referee.getByLabel('Kind of foe').fill('Goblin'); await referee.keyboard.press('Enter'); await guest.getByRole('tab', { name: 'Party' }).click();
  await expect(guest.locator('aside .who')).toHaveCount(2); await referee.getByRole('button', { name: 'Start a fight' }).click(); await referee.getByRole('button', { name: 'One by one' }).click(); await expect(guest.getByText(/^Round 1/)).toBeVisible();
  // Coming back, a guest is on the players' map, and so is the referee until they open their own.
  await saved(guest); await guest.goto(link); await guest.getByTestId('join-name').waitFor({ timeout: 2000 }).then(() => guest.keyboard.press('Enter')).catch(() => {}); await saved(guest); expect(await floor(guest)).toBe(0); expect(await mapsIn(guest)).toEqual(['HA The Vault']);
  // The referee shows their map after all, and everybody is on it.
  await maps(referee).click(); await referee.getByRole('group', { name: 'Drawn by' }).getByRole('button', { name: 'The referee' }).click();
  await expect.poll(() => floor(guest)).toBeGreaterThan(1000); expect(await mapsIn(guest)).toHaveLength(2);
});

/** Stands in for a page of the book: any page without the app, with the file setting_builder keeps a copy of, and what it last heard from the room. */
async function sheets(browser: Browser) {
  const page = await person(browser);
  await page.goto('/tour.html');
  await page.evaluate(async () => { const w = window as any, file = '/osr-cloud.mjs'; w.cloud = await import(/* @vite-ignore */ file); w.hears = { changed: (all: any) => { w.seats = all.seats; w.all = all; }, status: (now: string) => { w.status = now; }, closed: () => { w.status = 'closed'; } }; });
  return page;
}
const hero = (id: string, name: string) => ({ id, class: 'Fighter', name, level: 2, wounds: 0, madness: 0, luck: 0, coins: 40, armorType: {}, conditions: [], weapons: [], features: [], carried: [], dice: Object.fromEntries(['combat', 'skill', 'magic'].map((k) => [k, { size: 'd6', pool: 2, ready: 2 }])) });
const seat = (page: Page, id: string) => page.evaluate((id) => (window as any).seats?.find((s: any) => s.id === id), id);

test('a character is the same one on its sheet and at the table', async ({ browser }) => {
  const book = await sheets(browser), player = await sheets(browser), made = [hero('one', 'Brannoc'), hero('two', 'Sel')];
  const id = await book.evaluate(async (made) => { const { cloud, hears } = window as any; await cloud.signIn(); const id = await cloud.makeRoom('The Isle', 'Referee', 'the-isle'); (window as any).party = await cloud.Party.open(id, 'Referee', hears); await (window as any).party.send({ characters: made.map((now) => ({ now })) }); return id as string; }, made);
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
  await book.getByRole('button', { name: 'Remove Brannoc' }).click(); await saved(book); await book.reload(); await saved(book); await book.getByRole('tab', { name: 'Party' }).click();
  await expect(book.locator('aside .who')).toHaveCount(1); await expect.poll(async () => (await seat(player, 'one')).character.wounds).toBe(2);
  await book.getByRole('button', { name: 'Bring in a character' }).click(); await book.getByRole('button', { name: /^Brannoc/ }).click();
  await expect(book.locator('aside .who')).toHaveCount(2); await saved(book);
  await book.screenshot({ path: 'test-results/shared-party.png' });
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
  const id = await book.evaluate(async () => { const w = window as any; await w.cloud.signIn(); const id = await w.cloud.makeRoom('The Isle', 'Referee', 'the-isle'); w.party = await w.cloud.Party.open(id, 'Referee', w.hears); await w.party.send({ time: { clock: 1440, timers: [{ id: 't', name: 'Torch', left: 6, every: 0 }] }, records: [{ path: ['notes', 'A.1', 'n1'], value: { id: 'n1', text: 'One' } }] }); return id as string; });
  // A room made from the book starts its first table at the book's time, and what the table passes the book has.
  const table = await book.context().newPage(); await table.goto(`/?room=${id}`); await saved(table); await expect(table.getByRole('button', { name: 'Clock and timers' })).toContainText('Day 2');
  await table.getByTestId('pass').click(); await expect.poll(() => book.evaluate(() => (window as any).all.time)).toMatchObject({ clock: 1450, timers: [{ left: 5 }] });
  await book.evaluate(() => { const w = window as any; return w.party.send({ time: { ...w.all.time, clock: 2880 } }); }); await expect(table.getByRole('button', { name: 'Clock and timers' })).toContainText('Day 3');
  // Two devices of the referee's write to one place at once, and both hold.
  await other.evaluate(async (id) => { const w = window as any; await w.cloud.signIn(); w.party = await w.cloud.Party.open(id, 'Referee', w.hears); }, id);
  await Promise.all(([[book, 'n2'], [other, 'n3']] as const).map(([page, n]) => page.evaluate((n) => (window as any).party.send({ records: [{ path: ['notes', 'A.1', n], value: { id: n, text: n } }] }), n)));
  await expect.poll(() => other.evaluate(() => Object.keys((window as any).all.records.notes['A.1']).sort())).toEqual(['n1', 'n2', 'n3']);
  await ada.evaluate(async (id) => { const w = window as any; w.party = await w.cloud.Party.open(id, 'Ada', w.hears); }, id);
  await expect.poll(() => ada.evaluate(() => Object.keys((window as any).all ?? {}).sort())).toEqual(['seats', 'table']);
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
  const referee = await person(browser), guest = await person(browser), maps = (page: Page) => page.getByRole('button', { name: 'Maps', exact: true });
  const files: Record<string, unknown> = { index: { format: 'setting-tabletop-list', setting: 'the-isle', regions: ['HA', 'HB'].map((code) => ({ code, name: code, maps: [{ id: code, name: `Vault ${code}` }] })) }, HA: book('HA', 'Vault HA'), HB: book('HB', 'Vault HB') };
  for (const page of [referee, guest]) await page.route((u) => u.pathname.startsWith('/book/tabletop/'), (r) => r.fulfill({ json: files[/(\w+)\.json/.exec(r.request().url())![1]!] as object }));
  // What the book does: a room for its characters, then its table.
  await referee.goto('/'); const id = await referee.evaluate(async () => { const c = await import(/* @vite-ignore */ `${location.origin}/osr-cloud.mjs`); await c.signIn(); const id = await c.makeRoom('The Isle', 'Referee', 'the-isle'); await c.setTable(id, '/book/tabletop/index.json'); return id as string; });
  await referee.goto(`/?room=${id}`); await referee.getByTestId('join-name').fill('Referee'); await referee.keyboard.press('Enter'); await saved(referee);
  await expect(referee.getByTestId('toast')).toContainText('Every map of the book'); await maps(referee).click(); await expect(referee.getByTestId('shelf').getByRole('button')).toHaveCount(2);
  await referee.getByTestId('shelf').getByRole('button', { name: 'HB Vault HB' }).click(); await expect(maps(referee)).toContainText('HB Vault HB'); await saved(referee);
  await maps(referee).click(); await expect(referee.getByTestId('shelf').getByRole('button')).toHaveCount(1); await referee.keyboard.press('Escape');
  await guest.goto(`/?room=${id}`); await guest.getByTestId('join-name').fill('Ada'); await guest.keyboard.press('Enter'); await saved(guest);
  await maps(guest).click(); await expect(guest.getByTestId('shelf')).toHaveCount(0); await expect(guest.getByRole('button', { name: 'Delete this map' })).toHaveCount(0); await guest.keyboard.press('Escape');
  for (const page of [referee, guest]) { await expect(page.getByTestId('tool-room')).toHaveCount(0); await expect(page.getByTestId('tool-erase')).toHaveCount(0); await expect(page.getByTestId('tool-pen')).toBeVisible(); await page.getByRole('tab', { name: 'Keys' }).click(); await expect(page.getByRole('button', { name: 'Add a key' })).toHaveCount(0); }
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
  const referee = await person(browser), guest = await person(browser);
  await referee.goto('/'); const id = await referee.evaluate(async () => { const c = await import(/* @vite-ignore */ `${location.origin}/osr-cloud.mjs`); await c.signIn(); return c.makeRoom('The Isle', 'Referee', 'the-isle'); });
  await guest.goto(`/?room=${id}`); await guest.getByTestId('join-name').fill('Ada'); await guest.keyboard.press('Enter'); await expect(guest.getByRole('alert')).toContainText('as soon as it opens');
  await referee.goto(`/?room=${id}`); await referee.getByTestId('join-name').fill('Referee'); await referee.keyboard.press('Enter'); await saved(referee);
  await saved(guest); await expect(guest.getByTestId('join-name')).toHaveCount(0); await expect(referee.getByTestId('people')).toHaveText('2');
});

test('players are told of a place when the referee shows it, and of a map when they get there', async ({ browser }) => {
  const { referee, guest } = await table(browser, 'start-sample'), menu = (page: Page) => page.getByRole('button', { name: 'Maps', exact: true });
  await referee.getByTestId('tool-fog').click(); await referee.getByLabel('Hide unexplored').uncheck();
  for (const page of [referee, guest]) await page.getByRole('tab', { name: 'Keys' }).click();
  const keys = guest.locator('aside li'); await expect(keys.first()).toBeVisible(); const n = await referee.locator('aside li').count(); await expect(keys).toHaveCount(n);
  await expect(guest.getByRole('button', { name: /Renumber/ })).toHaveCount(0);
  await referee.locator('aside li button.head').first().click(); await referee.getByLabel('Players can see this place').uncheck(); await expect(keys).toHaveCount(n - 1);
  await referee.getByLabel('Players can see this place').check(); await expect(keys).toHaveCount(n);
  // A map nobody has been to is the referee's to know of.
  const count = async (page: Page) => { await menu(page).click(); const rows = await page.locator('.item').allInnerTexts(); await page.keyboard.press('Escape'); return rows; };
  const his = await count(referee), hers = await count(guest); expect(hers.length).toBeLessThan(his.length);
  await guest.getByRole('button', { name: 'Campaign', exact: false }).first().click(); await expect(guest.getByRole('button', { name: 'Download a backup' })).toHaveCount(0);
});
