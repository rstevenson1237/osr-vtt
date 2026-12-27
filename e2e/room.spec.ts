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
  await maps(guest).click(); await expect(guest.locator('.list button')).toHaveCount(3);
});

test('a player who has the book opens its map on their own device, not in the room', async ({ browser }) => {
  const { referee, guest } = await table(browser, 'start-dungeon'), file = { name: 'HA.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(book('HA', 'The Vault'))) };
  await referee.getByTestId('map-file').setInputFiles(file); await expect(guest.getByRole('button', { name: 'Maps', exact: true })).toContainText('HA The Vault');
  await guest.route((u) => u.pathname === '/book/HB.json', (r) => r.fulfill({ json: book('HB', 'The Crypt') }));
  await guest.goto('/?open=/book/HB.json'); await expect(guest.getByTestId('status')).toHaveText('Saved in this browser');
  await expect(guest.getByTestId('toast')).toContainText('HB The Crypt is open in a new campaign');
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
