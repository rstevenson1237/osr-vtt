import { expect, test, type Locator, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => { page.on('pageerror', (e) => { throw e; }); });
const drag = async (page: Page, x: number, y: number, X: number, Y: number) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move((x + X) / 2, (y + Y) / 2, { steps: 4 }); await page.mouse.move(X, Y, { steps: 4 }); await page.mouse.up(); };
const saved = (page: Page) => expect(page.getByTestId('status')).toHaveText('Saved in this browser');
/** The colour of one spot on the map, to tell floor from rock. */
const colour = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, r = c.getBoundingClientRect(), k = c.width / r.width; return [...c.getContext('2d')!.getImageData((x! - r.left) * k, (y! - r.top) * k, 1, 1).data].slice(0, 3).join(); }, [x, y]);
const FLOOR = '255,255,255';
/** A finished map as a setting's book hands it over: an empty stretch of jungle, or two rooms with a door between, on squares of `per` feet. */
const drawn = (id: string, scale: object, more: object) => ({ format: 'osr-map', version: 1, id, name: id, scale, ...more });
const marks = (codes: Record<string, number>, k = 1) => Object.entries(codes).map(([n, x]) => ({ t: 'key', n, name: '', x: x * k, y: 5 * k }));
const country = (id: string, code: string) => drawn(id, { per: .25, unit: 'miles' }, { land: { base: 'jungle', size: [40, 20] }, drawing: marks({ [code]: 8 }) });
const twoRooms = (per = 5) => { const k = 5 / per, at = (...p: number[][]) => p.map(([x, y]) => [x! * k, y! * k]), room = (of: string, x: number) => ({ t: 'shape', form: 'rect', of, pts: at([x, 2], [x + 6, 2], [x + 6, 8], [x, 8]) });
  return drawn('HA', { per, unit: 'feet' }, { drawing: [room('HA.1', 2), room('HA.2', 8), { t: 'wall', pts: at([8, 2], [8, 8]) }, { t: 'door', kind: 'door', x: 8 * k, y: 5 * k, a: 90, w: k }, ...marks({ 'HA.1': 5, 'HA.2': 11 }, k)] }); };

/** A setting's book at /book/, with these regions, and the party it keeps in this browser. `goto` opens its table. */
const region = (code: string, name: string, more: object) => ({ format: 'setting-tabletop', version: 3, setting: 'the-isle', title: 'The Isle', region: code, name, rating: 'WILD', die: 'd6', ...more });
const hero = { id: 'one', class: 'Fighter', name: 'Brannoc', level: 2, wounds: 0, madness: 0, luck: 0, coins: 40, armorType: {}, conditions: [], weapons: [], features: [], dice: Object.fromEntries(['combat', 'skill', 'magic'].map((k) => [k, { size: 'd6', pool: 2, ready: 2 }])) };
async function bookOf(page: Page, regions: () => any[], party: object[] = [hero], cites: object = {}) {
  await page.context().route((u) => u.pathname.startsWith('/book/'), (r) => {
    const all = regions(), name = decodeURIComponent(new URL(r.request().url()).pathname.split('/').pop()!).replace('.json', ''), one = all.find((x) => x.region === name);
    if (name === 'cites') return r.fulfill({ json: cites });
    if (name.includes('.html')) return r.fulfill({ contentType: 'text/html', body: `<title>${name}</title>` });
    return r.fulfill({ json: one ?? { format: 'setting-tabletop-list', setting: 'the-isle', regions: all.map((x) => ({ code: x.region, name: x.name, maps: x.maps.map((m: any) => ({ id: m.id, name: m.name, ...(m.map.look?.hexes ? { hexes: true } : {}) })) })) } });
  });
  await page.goto('/tour.html'); await page.evaluate((party) => localStorage.setItem('referee:the-isle', JSON.stringify({ version: 1, day: 1, time: null, notes: {}, party })), party);
}
const TABLE = '/?book=the-isle&name=The%20Isle&maps=/book/tabletop/index.json';
const side = (page: Page, name: 'Dice' | 'Time' | 'Timers') => page.getByRole('button', { name, exact: true }).click();

test('draw a room, dig a hole, undo, reload, and it is all still there', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-dungeon').click();
  await drag(page, 260, 200, 580, 480);
  await expect.poll(() => colour(page, 420, 337)).toBe(FLOOR);
  await page.keyboard.down('Alt'); await drag(page, 365, 270, 480, 400); await page.keyboard.up('Alt');
  await expect.poll(() => colour(page, 420, 337)).not.toBe(FLOOR);
  await page.keyboard.press('Control+z');
  await expect.poll(() => colour(page, 420, 337)).toBe(FLOOR);
  await saved(page); await page.reload();
  await expect(page.getByTestId('tool-select')).toBeVisible(); await expect(page.getByText('Draw a dungeon, then play it')).toHaveCount(0);
});

test('number a room, write its notes, find it again', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-dungeon').click();
  await drag(page, 260, 200, 580, 480);
  await page.keyboard.press('k'); await page.mouse.click(400, 340);
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await page.keyboard.type('Guard room'); await page.keyboard.press('Tab');
  await page.keyboard.type('Two **ogres** <b>asleep</b>'); await page.getByLabel('Name', { exact: true }).click();
  await expect(page.locator('strong', { hasText: 'ogres' })).toBeVisible(); await expect(page.getByText('<b>asleep</b>')).toBeVisible();
  await page.keyboard.press('Control+k'); await page.keyboard.type('guard'); await expect(page.locator('#hit-0')).toContainText('1. Guard room');
});

test('roll dice and find them in the journal', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?scene=blank');
  await page.getByTestId('d6').click(); await page.getByTestId('d6').click(); await page.getByTestId('roll').click();
  await expect(page.getByTestId('result')).toContainText('2d6');
  await page.getByRole('tab', { name: 'Journal' }).click(); await expect(page.getByRole('log')).toContainText('2d6 →');
});

test('the thrown dice land on what was rolled', async ({ page }) => {
  await page.goto('/?scene=blank');
  for (const d of ['d4', 'd6', 'd10', 'd20']) await page.getByTestId(d).click();
  await page.waitForTimeout(1500); await page.getByTestId('roll').click();
  await expect(page.getByTestId('dice3d')).toHaveCSS('opacity', '1'); await expect(page.getByTestId('result')).toBeVisible({ timeout: 25_000 });
});

test('walking opens up the map, and time runs the torch down', async ({ page }) => {
  await page.goto('/?scene=explore');
  await page.getByRole('tab', { name: 'Keys' }).click(); await expect(page.getByText('Hall of Four Kings')).toBeVisible(); const shrine = page.getByRole('button', { name: /The Lamp Shrine/ }); await expect(shrine).toContainText('Not explored');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(shrine).not.toContainText('Not explored');
  await side(page, 'Timers'); await page.getByRole('button', { name: 'Set the time and timers' }).click(); await page.getByLabel('Comes up on this or less on a d6').fill('6'); await page.keyboard.press('Tab'); await page.keyboard.press('Escape');
  await page.getByTestId('pass').click(); await expect(page.getByTestId('toast')).toContainText('Encounter check');
  await page.getByTestId('toast').getByRole('button').click(); await page.getByRole('tab', { name: 'Journal' }).click(); await expect(page.getByRole('log')).toContainText('Wandering monsters');
});

test('a backup brings a campaign back beside the one you have', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-sample').click(); await saved(page);
  await page.getByRole('button', { name: 'Campaign menu' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /backup/i }).first().click()]);
  const path = await file.path(); await page.keyboard.press('Escape'); await page.keyboard.press('Control+k'); await page.keyboard.type('new or open'); await page.keyboard.press('Enter');
  await page.locator('dialog input[type=file]').setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: (await import('fs')).readFileSync(path) });
  await expect(page.getByText('(from backup)').first()).toBeVisible();
});

test('nothing hangs off the side of a phone', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 700 }, hasTouch: true, baseURL: 'http://localhost:4174' });
  for (const s of ['start', 'draw', 'fight', 'hex', 'dice']) { await page.goto(`/?scene=${s}`); await page.waitForTimeout(300); expect(await page.evaluate(() => document.documentElement.scrollWidth), s).toBeLessThanOrEqual(360); }
  await page.getByRole('button', { name: 'Dice and time' }).click();
  for (const n of ['Dice and time', 'Clear the dice']) { const b = (await (n === 'Clear the dice' ? page.getByRole('button', { name: n }) : page.getByRole('toolbar', { name: n })).boundingBox())!; expect(b.x, n).toBeGreaterThanOrEqual(0); expect(b.x + b.width, n).toBeLessThanOrEqual(360); }
});

test('on a phone the map keeps its size and place as things are picked', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true, baseURL: 'http://localhost:4174' });
  await page.goto('/?scene=blank'); await drag(page, 120, 200, 280, 400); await page.getByTestId('tool-select').tap();
  const map = page.getByTestId('map'), options = page.getByTestId('options'); await expect(options).toHaveCount(0);
  const before = await map.boundingBox();
  await page.touchscreen.tap(200, 300); await expect(options).toBeVisible(); expect(await map.boundingBox()).toEqual(before);
  await page.touchscreen.tap(30, 130); await expect(options).toHaveCount(0); expect(await map.boundingBox()).toEqual(before);
});

test('the whole party goes down the stairs and into a fight', async ({ page }) => {
  const goes = async (key: RegExp) => { await page.getByRole('tab', { name: 'Keys' }).click(); await page.getByRole('button', { name: key }).click(); if (key.test('The Broken Stair')) await page.getByLabel('Leads to').selectOption({ index: 1 }); await page.getByRole('button', { name: 'Take the party', exact: true }).click(); await expect(page.getByTestId('toast')).toContainText('The party is on'); };
  // Out by the stair to the country above, and back down it.
  await page.goto('/?scene=play'); await goes(/The Broken Stair/); await goes(/Vault mouth/);
  await page.getByRole('tab', { name: 'Party' }).click(); await expect(page.getByRole('button', { name: 'Place on this map' })).toHaveCount(0);
  await page.getByLabel('How many').fill('4'); await page.getByLabel('Kind of foe').fill('Skeleton'); await page.getByLabel(/HP each/).fill('1d8'); await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Skeleton 4')).toBeVisible();
  await page.getByRole('button', { name: 'Start a fight' }).click(); await page.getByRole('button', { name: /By side/ }).click();
  await expect(page.getByText(/Rolled: party \d, foes \d/)).toBeVisible();
});
test('typing a new hero\'s name never picks a tool', async ({ page }) => {
  await page.goto('/?scene=blank'); await page.getByTestId('tool-select').click(); await page.getByRole('tab', { name: 'Party' }).click(); await page.getByRole('button', { name: 'Character' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused(); await page.keyboard.type('Isolde'); await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'I Isolde' })).toBeVisible(); await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
});

test('Esc on the first screen cannot leave you drawing on nothing', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-dungeon').waitFor(); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await expect(page.getByTestId('start-dungeon')).toBeVisible();
});
test('leaving the tour for a campaign of your own keeps it, and your look', async ({ page }) => {
  await page.goto('/?scene=blue'); await page.getByRole('button', { name: 'Campaign menu' }).click(); await page.getByRole('button', { name: /New or open/ }).click(); await page.getByTestId('start-dungeon').click();
  await drag(page, 260, 200, 580, 480); await saved(page); await page.reload();
  await saved(page); await expect(page.getByText('Untitled campaign')).toBeVisible(); expect(await page.evaluate(() => JSON.parse(localStorage.getItem('solo-vtt:settings')!).look)).toBe('graph');
});
test('an offer to undo ends with the next change', async ({ page }) => {
  await page.goto('/?scene=draw'); await page.keyboard.press('e'); await page.mouse.click(630, 215); await expect(page.getByTestId('toast')).toContainText('removed');
  await page.keyboard.press('r'); await drag(page, 150, 560, 300, 640); await expect(page.getByTestId('toast')).toHaveCount(0);
});
test('one double-click rolls one die', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/?scene=blank'); await page.getByTestId('d20').dblclick(); await expect(page.getByTestId('result')).toContainText('d20'); await expect(page.locator('[data-testid=result] .face')).toHaveCount(1);
});
test('pinching a hex map paints nothing', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true, baseURL: 'http://localhost:4174' }); await page.goto('/'); await page.getByTestId('start-hex').tap();
  const cdp = await page.context().newCDPSession(page), send = (type: string, pts: number[][]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: pts.map(([x, y], id) => ({ x: x!, y: y!, id })) });
  await send('touchStart', [[150, 300]]); await send('touchStart', [[150, 300], [250, 400]]); for (let i = 1; i < 6; i++) await send('touchMove', [[150 - i * 8, 300 - i * 8], [250 + i * 8, 400 + i * 8]]); await send('touchEnd', []);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

const TILE = async (page: Page, w: number, h: number) => (await page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w!; c.height = h!; const x = c.getContext('2d')!; x.fillStyle = '#3a7d44'; x.fillRect(0, 0, w!, h!); return c.toDataURL('image/png').split(',')[1]!; }, [w, h]));
test('both sides throw together, and the panel keeps quiet until the dice land', async ({ page }) => {
  await page.goto('/?scene=play'); await page.getByRole('tab', { name: 'Party' }).click(); await page.waitForTimeout(1500);
  // Watched from inside the page: a slow machine can miss the moment between the throw and the landing.
  await page.evaluate(() => new MutationObserver((_, o) => { if (!/Rolled: party \d/.test(document.body.innerText)) return; document.body.dataset.told = document.querySelector('[data-testid=result]') ? 'after' : 'before'; o.disconnect(); }).observe(document.body, { subtree: true, childList: true, characterData: true }));
  await page.getByRole('button', { name: 'Start a fight' }).click(); await page.getByRole('button', { name: /By side/ }).click();
  await expect(page.getByTestId('dice3d')).toHaveCSS('opacity', '1');
  await expect(page.getByTestId('result')).toContainText(/Party\s*\d\s*Foes\s*\d/, { timeout: 20_000 });
  await expect(page.getByTestId('dice3d').locator('+ div')).toHaveText('PartyFoes');
  await expect(page.getByText(/Rolled: party \d, foes \d/)).toBeVisible({ timeout: 20_000 }); await expect(page.locator('body')).toHaveAttribute('data-told', 'after');
});
test('one by one, everybody\'s dice are named and in order', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/?scene=play'); await page.getByRole('tab', { name: 'Party' }).click();
  await page.getByRole('button', { name: 'Start a fight' }).click(); await page.getByRole('button', { name: /One by one/ }).click();
  const got = page.getByTestId('result').locator('li'); await expect(got).toHaveCount(6);
  const n = (await got.locator('b').allTextContents()).map(Number); expect(n).toEqual([...n].sort((a, b) => b - a));
});
test('a Universal VTT map comes in with its walls, and can be walked', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-dungeon').click();
  const p = (x: number, y: number) => ({ x, y }), image = await TILE(page, 400, 240);
  const file = { format: 0.3, resolution: { map_origin: p(0, 0), map_size: p(10, 6), pixels_per_grid: 40 }, line_of_sight: [[p(5, 0), p(5, 2)], [p(5, 3), p(5, 6)]], portals: [{ position: p(5, 2.5), bounds: [p(5, 2), p(5, 3)], closed: true }], lights: [], image };
  await page.getByTestId('map-file').setInputFiles({ name: 'Old_Crypt.dd2vtt', mimeType: 'application/octet-stream', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.getByTestId('toast')).toContainText('Old Crypt is in, with 2 walls and 1 door.'); await expect(page.getByRole('button', { name: 'Maps' })).toContainText('Old Crypt');
  await expect.poll(() => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 40) if (d[i] === 58 && d[i + 1] === 125) n++; return n; })).toBeGreaterThan(500);
  await saved(page); await page.reload(); await expect(page.getByRole('button', { name: 'Maps' })).toContainText('Old Crypt');
  await page.getByTestId('map-file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') }); await expect(page.getByTestId('toast')).toContainText('not a map');
});
test('a map is saved as a map file and opens again as it was drawn', async ({ page }) => {
  await page.goto('/'); await page.getByTestId('start-dungeon').click(); await drag(page, 260, 200, 580, 480); await page.keyboard.press('k'); await page.mouse.click(400, 340); await expect(page.getByLabel('Name', { exact: true })).toBeFocused(); await page.keyboard.type('Guard room'); await page.keyboard.press('Tab'); await saved(page);
  await page.getByRole('button', { name: 'Save or print the map' }).click(); await page.getByRole('button', { name: 'Map file', exact: true }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save map file' }).click()]), json = JSON.parse((await import('fs')).readFileSync(await file.path(), 'utf8'));
  expect(json).toMatchObject({ format: 'osr-map', places: [{ code: '1', name: 'Guard room' }] });
  json.name = 'Handed over'; json.look = { floor: '#aaccee' };
  await page.getByTestId('map-file').setInputFiles({ name: 'x.map.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) });
  await expect(page.getByTestId('toast')).toContainText('Handed over is in, and locked.');
  const own = () => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 40) if (d[i] === 170 && d[i + 1] === 204 && d[i + 2] === 238) n++; return n; });
  await expect.poll(own).toBeGreaterThan(500);
  // Its room can be picked, but not dragged, nudged or deleted, and no key can be added, until the referee unlocks it.
  const shapes = () => page.evaluate(() => new Promise<string>((ok) => { const q = indexedDB.open('solo-vtt'); q.onsuccess = () => { const s = q.result.transaction('campaigns').objectStore('campaigns').getAll(); s.onsuccess = () => ok(JSON.stringify(s.result.find((c) => c.maps?.length === 2)?.maps[1].items)); }; }));
  const meddle = async () => { await page.keyboard.press('0'); await page.mouse.click(450, 250); await expect(page.getByTestId('options')).toContainText('Room'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('0'); await drag(page, 450, 250, 500, 290); };
  await saved(page); const was = await shapes(); expect(was).toContain('Guard room'); await expect(page.getByTestId('tool-room')).toHaveCount(0); await expect(page.getByTestId('tool-key')).toHaveCount(0);
  await meddle(); await page.keyboard.press('Delete'); await page.getByRole('button', { name: 'Maps' }).click(); await page.waitForTimeout(700); await saved(page); expect(await shapes()).toBe(was);
  await page.getByLabel('Lock this map').uncheck(); await page.keyboard.press('Escape'); await expect(page.getByTestId('tool-key')).toBeVisible(); await meddle(); await expect.poll(shapes).not.toBe(was);
});
test('one goblin\'s picture can go to all of them, and to the next', async ({ page }) => {
  await page.goto('/?scene=play'); await page.getByRole('tab', { name: 'Party' }).click(); await page.getByRole('button', { name: /Goblin 2/ }).first().click();
  await page.getByRole('button', { name: 'Picture…' }).click(); await page.getByTestId('token-file').setInputFiles({ name: 'g.png', mimeType: 'image/png', buffer: Buffer.from(await TILE(page, 60, 90), 'base64') });
  await page.getByRole('button', { name: 'Use it for all 3' }).click(); await expect(page.locator('.disc img')).toHaveCount(3);
  await page.getByRole('button', { name: 'Add', exact: true }).click(); await expect(page.locator('.disc img')).toHaveCount(4);
});
test('print to scale makes a PDF of true-size pages', async ({ page }) => {
  await page.goto('/?scene=draw'); await page.getByRole('button', { name: 'Save or print the map' }).click(); await page.getByRole('button', { name: 'Print to scale' }).click();
  await page.getByLabel(/^Paper/).selectOption('letter'); const said = await page.getByTestId('sheets').textContent(), n = parseInt(said!, 10); expect(n).toBeGreaterThan(1);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save PDF to print' }).click()]);
  const pdf = (await import('fs')).readFileSync(await file.path()).toString('latin1'); expect(pdf.slice(0, 5)).toBe('%PDF-'); expect(pdf.match(/\/MediaBox \[0 0 (612\.000 792|792\.000 612)\.000\]/g)).toHaveLength(n);
});

const HERO = { id: 'c1', class: 'Fighter', name: 'Maren', level: 2, dice: { combat: { size: 'd8', pool: 2, ready: 2 }, skill: { size: 'd6', pool: 1, ready: 1 }, magic: { size: 'd4', pool: 1, ready: 1 } }, weapons: ['Longsword'], armorType: { L: true }, wounds: 0, madness: 0, luck: 0, features: [], conditions: [] };
test('Action Dice: a sheet from the Party page fights a round of Encounter Initiative', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await bookOf(page, () => [region('HA', 'The Vault', { maps: [{ id: 'HA', name: 'The Vault', map: twoRooms(), keys: [] }] })], [HERO]);
  await page.goto(TABLE); await expect(page.locator('li', { hasText: 'Maren' })).toContainText('2/2d8');
  await page.getByLabel('Kind of foe').fill('Tyrant'); await page.getByLabel('Action Dice each, a number or dice').fill('4d6+1'); await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Multiple Attack').fill('2'); await page.keyboard.press('Tab');
  await page.getByRole('button', { name: 'Start a fight' }).click(); await page.getByLabel('Die Maren declares').selectOption('skill'); await page.locator('.fight').getByRole('button', { name: 'Roll' }).click();
  await expect(page.getByTestId('result').locator('li')).toHaveCount(2); await expect(page.getByTestId('result').locator('li', { hasText: 'Tyrant' }).locator('b')).toHaveText(/^\d, \d$/);
  // Two rolls for the Tyrant and one for Maren: three turns, highest first, and either Tyrant row can lose a die.
  await expect(page.getByText(/roll [12] of 2/)).toHaveCount(2); const n = (await page.getByTitle('Rolled').allTextContents()).map(Number); expect(n).toHaveLength(3); expect(n).toEqual([...n].sort((x, y) => y - x));
  const next = page.getByRole('button', { name: 'Next', exact: true }); await page.getByRole('button', { name: 'Action Dice down for Tyrant' }).last().click(); await expect(page.getByText('3/4d6+1')).toHaveCount(2);
  await next.click(); await next.click(); await expect(page.getByText(/^Round 1:/)).toBeVisible(); await next.click(); await expect(page.getByText('Round 2: declare')).toBeVisible();
  await page.getByRole('button', { name: 'Skill down for Maren' }).click(); await expect(page.locator('li .hp').first()).toContainText('0/1d6');
  await saved(page); await page.reload(); await page.getByRole('tab', { name: 'Party' }).click(); await expect(page.getByText('Round 2: declare')).toBeVisible();
});
test('Action Dice: a sheet has the Party page\'s dots, and a die that fails can be given up', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/?scene=play'); await page.getByRole('tab', { name: 'Party' }).click();
  await page.getByRole('button', { name: 'Sheet fields…' }).click(); await page.getByRole('button', { name: 'Action Dice', exact: true }).click(); await page.getByRole('button', { name: 'Done' }).click();
  const maren = page.locator('li', { hasText: 'Maren' }), roll = maren.getByRole('button', { name: 'Roll Skill for Maren' });
  await maren.getByRole('button', { name: 'Level 3', exact: true }).click(); await maren.getByRole('button', { name: 'Wounds 3' }).click(); await expect(maren.getByLabel('Down', { exact: true })).not.toBeChecked();
  await maren.getByRole('button', { name: 'Wounds 4' }).click(); await expect(maren.getByLabel('Down', { exact: true })).toBeChecked();
  const lose = page.getByRole('button', { name: 'Lose the die' });
  for (let i = 0; i < 40 && !(await lose.isVisible()); i++) { await roll.click(); await expect(page.getByTestId('result')).toContainText(/SUCCESS|COMPLICATION|FAILURE/); }
  await lose.click(); await expect(maren.getByLabel('Skill dice of Maren')).toHaveValue('0/1d6'); await roll.click(); await expect(page.getByTestId('toast')).toContainText('no Skill dice ready');
});
test('a creature\'s dice have the colour of its token, and each side of the play bar its own', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await bookOf(page, () => [region('HA', 'The Vault', { maps: [{ id: 'HA', name: 'The Vault', map: twoRooms(), keys: [] }] })]); await page.goto(TABLE);
  await page.getByLabel('Kind of foe').fill('Tyrant'); await page.getByLabel('Action Dice each, a number or dice').fill('4d6'); await page.getByRole('button', { name: 'Add', exact: true }).click();
  const tyrant = page.locator('li', { hasText: 'Tyrant' }); await expect(tyrant.getByRole('button', { name: 'Colour 5', exact: true })).toHaveAttribute('aria-pressed', 'true'); await tyrant.getByRole('button', { name: 'Colour 6', exact: true }).click(); await tyrant.getByRole('button', { name: 'Roll Action Dice for Tyrant' }).click();
  await expect(page.getByTestId('result').locator('.chip')).toHaveCSS('background-color', 'rgb(168, 50, 94)');
  await page.getByRole('tab', { name: 'Journal' }).click(); const mark = page.getByRole('log').locator('.e.roll .chip'); await expect(mark).toHaveCSS('background-color', 'rgb(168, 50, 94)');
  await page.getByTestId('d6').dblclick(); await expect(page.getByTestId('result')).not.toContainText('Tyrant'); await expect(page.getByTestId('result').locator('.chip')).toHaveCount(0);
  await expect(mark).toHaveCount(1); await saved(page); await page.reload(); await page.getByRole('tab', { name: 'Journal' }).click(); await expect(mark).toHaveCount(1);
  const seen = new Set<string>(); for (const id of ['dice', 'time', 'timers']) { await page.getByTestId(`side-${id}`).click(); seen.add(await page.getByTestId(`side-${id}`).evaluate((e) => getComputedStyle(e).backgroundColor)); } expect(seen.size).toBe(3);
});
test('success, complication and failure belong to Action Dice, not to D&D', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/?scene=blank');
  const two = async () => { await page.getByTestId('d6').click(); await page.getByTestId('d6').click(); await page.getByRole('button', { name: 'Read the dice one by one' }).click(); await page.getByTestId('roll').click(); };
  await two(); await expect(page.locator('[data-testid=result] .face')).toHaveCount(2); await expect(page.locator('[data-testid=result] .band')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Party' }).click(); await page.getByRole('button', { name: 'Sheet fields…' }).click(); await page.getByRole('button', { name: 'Action Dice', exact: true }).click(); await page.getByRole('button', { name: 'Done' }).click();
  await two(); await expect(page.locator('[data-testid=result] .band')).toHaveCount(2);
});
test('changing the rules of a campaign can be undone', async ({ page }) => {
  await page.goto('/?scene=play'); await page.getByRole('tab', { name: 'Party' }).click(); await page.getByRole('button', { name: 'Sheet fields…' }).click();
  await page.getByRole('button', { name: 'Action Dice', exact: true }).click(); await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('li', { hasText: 'Maren' })).toContainText('1/1d6'); await page.keyboard.press('Control+z'); await expect(page.locator('li', { hasText: 'Maren' })).toContainText('7/8');
});

test('a setting\'s creatures stand up from their key, and join from the Bestiary, with their own dice', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const creatures = [{ name: 'Snake Man', ad: '2d6', ma: 2, special: 'Its bite is Lethal Poison.', numbers: '6', note: '*Humanoid*\n\nScaled and patient.' }, { name: 'Kunotewa', ad: '10d6+2', ma: 3, special: '', numbers: '1', note: 'The bone-maker.', named: true }];
  await bookOf(page, () => [region('E', 'The Jungle', { creatures, maps: [{ id: 'E', name: 'The Jungle', map: country('E', 'E.1'),
    keys: [{ code: 'E.1', name: 'The Foot', note: 'A stair.', to: [], creatures: [{ name: 'Snake Man', count: '3' }, { name: 'Kunotewa', count: '1' }] }] }] })], []);
  await page.goto(TABLE);
  const toast = page.getByTestId('toast'), row = (name: string) => page.locator('li', { has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) });
  await page.getByRole('tab', { name: 'Keys' }).click(); await page.getByRole('button', { name: /The Foot/ }).click(); await page.getByRole('button', { name: '3 × Snake Man' }).click(); await expect(toast).toContainText('Snake Man 1 to 3 are on the map.');
  // There is one Kunotewa, however often it is met.
  for (const said of ['Kunotewa is on the map.', 'Kunotewa is here.']) { await page.getByRole('button', { name: 'Kunotewa', exact: true }).click(); await expect(toast).toContainText(said); }
  await page.getByRole('tab', { name: 'Party' }).click(); await expect(row('Kunotewa')).toHaveCount(1); await expect(row('Kunotewa')).toContainText('10/10d6+2');
  await row('Snake Man 2').getByRole('button', { name: 'Snake Man 2', exact: false }).first().click(); await expect(page.getByLabel('Multiple Attack')).toHaveValue('2'); await expect(page.getByLabel('Special')).toHaveValue('Its bite is Lethal Poison.'); await expect(page.getByText('Scaled and patient.')).toBeVisible();
  await page.getByRole('button', { name: 'Choose a creature' }).click(); await page.getByRole('button', { name: /Snake Man\s*2d6, Multiple Attack 2/ }).click(); await expect(page.getByLabel('How many')).toHaveValue('6'); await page.getByLabel('How many').fill('2');
  await page.getByRole('button', { name: 'Add', exact: true }).click(); await expect(row('Snake Man 5')).toContainText('2/2d6');
});
test('a region\'s own dice: a move in a dungeon, the Danger die, and the weather outside', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const six = (w: string) => Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [n, `${w} ${n}`])), key = (code: string, to: string) => ({ code, name: code, note: 'x', to: [to] });
  const ruled = (code: string, name: string, rating: string, die: string, to: string) => region(code, name, { rating, die, rows: six(name), weather: six('Sky'), distance: six('Far'), maps: [{ id: code, name, map: code === 'HA' ? twoRooms() : country(code, `${code}.1`), keys: [key(`${code}.1`, to)] }] });
  await bookOf(page, () => [ruled('HA', 'Vault', 'DANGEROUS', 'd10', 'E.1'), ruled('E', 'Jungle', 'WILD', 'd8', 'HA.1')]);
  const toast = page.getByTestId('toast'), clock = page.getByTestId('clock'), danger = page.getByRole('button', { name: /^Danger \d$/ }), maps = page.getByRole('button', { name: 'Maps' });
  await page.goto(TABLE); await expect(maps).toContainText('HA Vault'); await side(page, 'Time'); await expect(clock).toContainText('Day 1, watch 1, turn 1');
  await page.getByRole('button', { name: 'Move d10' }).click(); await expect(toast).toContainText(/Difficulty \d+, (SUCCESS|COMPLICATION|FAILURE)/); await expect(clock).toContainText('turn 2');
  await danger.click(); await page.getByRole('button', { name: 'Set Danger to 3' }).click(); await expect(page.getByText('Danger 3. Vault 3')).toBeVisible(); await page.keyboard.press('Escape'); await expect(danger).toHaveText('Danger 3');
  await page.getByRole('tab', { name: 'Journal' }).click(); await expect(page.getByLabel('Notebook').getByText('Vault 3')).toBeVisible();
  // A look at the jungle moves nobody. Going there is a press of its own: a watch passes at a time there, and Danger starts again on the way back.
  await maps.click(); await page.getByRole('button', { name: 'E Jungle' }).click(); await expect(maps).toContainText('E Jungle'); await expect(page.getByTestId('away')).toContainText('The party is on HA Vault.'); await expect(danger).toHaveText('Danger 3');
  await page.getByTestId('move-party').click(); await expect(toast).toContainText('The party is on E Jungle.'); await expect(page.getByTestId('away')).toHaveCount(0); await expect(clock).toHaveText('Day 1, watch 1');
  // The dot on the time side says that a table is due.
  await side(page, 'Dice'); await expect(page.getByTestId('side-time').locator('.dot')).toBeVisible(); await side(page, 'Time');
  await page.getByRole('button', { name: 'Roll Weather' }).click(); await expect(toast).toContainText(/Weather \d\. Sky \d Lasts/); await expect(page.getByRole('button', { name: 'Roll Weather' })).toHaveCount(0);
  await side(page, 'Timers'); await page.getByTestId('pass').click(); await side(page, 'Time'); await expect(clock).toContainText('watch 2');
  await page.getByRole('tab', { name: 'Keys' }).click(); await page.getByRole('button', { name: /^E\.1/ }).click(); await page.getByRole('button', { name: 'Take the party', exact: true }).click(); await expect(danger).toHaveText('Danger 6');
});
test('a book\'s table has every map of it, opens on the first, and hears where the book sends the party', async ({ page }) => {
  const key = (code: string, name: string, to: string[]) => ({ code, name, note: `**The smell:** of ${name}.`, to });
  const vault = region('HA', 'The Vault', { rating: 'DANGEROUS', creatures: [{ name: 'Snake Man', ad: '2d6', ma: 1, special: '', numbers: '6', note: '' }], maps: [{ id: 'HA', name: 'The Vault', map: twoRooms(), keys: [key('HA.1', 'The Gate Room', ['E.1']), { ...key('HA.2', 'The Back Room', []), creatures: [{ name: 'Snake Man', count: '2' }] }] }] });
  const jungle = region('E', 'The Jungle', { die: 'd6', maps: [{ id: 'E', name: 'The Jungle', map: country('E', 'E.1'), keys: [key('E.1', 'The Foot', ['HA.1'])] }] });
  await bookOf(page, () => [vault, jungle]);
  const maps = page.getByRole('button', { name: 'Maps' }), toast = page.getByTestId('toast'), kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('referee:the-isle')!).time);
  await page.goto(TABLE); await expect(maps).toContainText('HA The Vault'); expect(new URL(page.url()).search).toBe(''); await expect.poll(kept).toMatchObject({ region: 'HA', map: 'HA' });
  await expect(page.getByTestId('beside')).toHaveAttribute('href', /\/book\/region\/HA\/index\.html$/);
  await page.getByRole('tab', { name: 'Keys' }).click(); await expect(page.getByText('The Gate Room', { exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: /The Back Room/ })).toContainText('Not explored');
  // Creatures stood in a room not found yet are left out of a fight.
  await page.getByRole('button', { name: /The Back Room/ }).click(); await page.getByRole('button', { name: '2 × Snake Man' }).click(); await expect(toast).toContainText('out of sight until the party finds them');
  await page.getByRole('tab', { name: 'Party' }).click(); await expect(page.getByText('Snake Man 1', { exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: 'Start a fight' })).toBeDisabled();
  // The jungle is in the list before anybody has opened it, and lies on hexes or smooth as its book draws it.
  await maps.click(); await expect(page.getByTestId('book-maps').getByRole('button')).toHaveText([/HA The Vault\s*Party/, 'E The Jungle']); await page.getByRole('button', { name: 'E The Jungle' }).click(); await expect(maps).toContainText('E The Jungle');
  await expect.poll(() => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.host canvas')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 40) if (d[i + 1]! > d[i]! + 8 && d[i + 1]! > d[i + 2]! + 8) n++; return n; })).toBeGreaterThan(500);
  await page.getByRole('tab', { name: 'Keys' }).click(); await page.getByRole('button', { name: /E\.1/ }).click(); await expect(page.locator('strong', { hasText: 'The smell:' })).toBeVisible();
  await page.getByTestId('away').getByRole('button', { name: 'Go there' }).click(); await expect(maps).toContainText('HA The Vault');
  // The book in another tab moves the party: the table, its token and the clock's region go along, and so does one press back.
  const other = await page.context().newPage(); await other.goto('/tour.html');
  await other.evaluate(() => { const j = JSON.parse(localStorage.getItem('referee:the-isle')!); j.time = { ...j.time, region: 'E', map: 'E' }; localStorage.setItem('referee:the-isle', JSON.stringify(j)); });
  await expect(maps).toContainText('E The Jungle'); await expect(toast).toContainText('The party is on E The Jungle.'); await expect(page.getByTestId('away')).toHaveCount(0);
  await maps.click(); await page.getByRole('button', { name: 'HA The Vault' }).click(); await page.getByTestId('move-party').click(); await expect.poll(kept).toMatchObject({ region: 'HA', map: 'HA', stood: { HA: 'HA', E: 'E' } });
  await toast.getByRole('button', { name: 'Move them back' }).click(); await expect.poll(kept).toMatchObject({ region: 'E' }); await saved(page);
  // Opening the table again from the book finds the same one, as it was left.
  await page.goto(TABLE); await expect(maps).toContainText('E The Jungle'); await maps.click(); await expect(page.getByTestId('book-maps').getByRole('button')).toHaveCount(2);
});

test('what a location names opens below it, and a code goes to its place and back', async ({ page }) => {
  const key = (code: string, name: string, note: string) => ({ code, name, note, to: [] }), link = (name: string) => page.locator('.part').getByRole('link', { name, exact: true });
  const vault = region('HA', 'The Vault', { maps: [{ id: 'HA', name: 'The Vault', map: twoRooms(), keys: [key('HA.1', 'The Gate Room', '**Cole:** Groom (Quest: The Barge).\n- Knows: The hill (E.1).\n\n**The box:** Coins (Magic, d12).'), key('HA.2', 'The Back Room', 'Dust.')] }] });
  const jungle = region('E', 'The Jungle', { die: 'd6', maps: [{ id: 'E', name: 'The Jungle', map: country('E', 'E.1'), keys: [key('E.1', 'The Foot', 'A stair.')] }] });
  await bookOf(page, () => [vault, jungle], [hero], { entry: { Quests: { 'The Barge': { html: '<h4>The Barge</h4><script>document.title = "ran"</script><table><tr><th>At</th><td onclick="document.title = 1"><a href="region/E/1.html">E.1</a></td></tr></table>', page: 'quests.html#the-barge' } } }, roll: { Magic: { 1: '<table><tr><th>Item</th><td>A brass ring</td></tr></table>' } }, who: { 'HA.1': { Cole: { role: 'groom', html: '<table><tr><th>Quest</th><td><a href="quests.html" data-cite="entry" data-table="Quests" data-title="The Barge">The Barge</a></td></tr></table>' } } }, pages: {} });
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto(TABLE); await page.getByRole('tab', { name: 'Keys' }).click(); await page.getByRole('button', { name: /^HA\.1/ }).click();
  const cole = page.getByRole('group', { name: 'Cole, groom' }), quest = page.getByRole('group', { name: 'Quests' });
  await link('Cole').click(); await expect(cole).toBeVisible(); await cole.getByRole('link', { name: 'The Barge' }).click(); await expect(cole).toHaveCount(0); await expect(quest.getByRole('heading')).toHaveText('The Barge');
  expect(await quest.locator('script, [onclick]').count()).toBe(0);
  await link('The Barge').click(); await expect(quest).toHaveCount(0);
  await link('Magic').click(); await expect(page.getByRole('group', { name: /^Magic: rolled \d+ on d12$/ })).toContainText('A brass ring');
  await link('E.1').click(); await expect(page.getByRole('button', { name: 'Maps' })).toContainText('E The Jungle'); await expect(page.getByLabel('Name', { exact: true })).toHaveValue('The Foot');
  await page.getByTestId('toast').getByRole('button', { name: 'Go back' }).click(); await expect(page.getByRole('button', { name: 'Maps' })).toContainText('HA The Vault'); await expect(page.getByLabel('Name', { exact: true })).toHaveValue('The Gate Room');
  await page.getByText('Dust.').or(page.getByText('Coins')).first().click(); await expect(page.getByRole('textbox', { name: 'Notes for The Gate Room' })).toBeFocused();
});

test('a map in hexes has the hexagon in the list and at the top, before and after it is opened', async ({ page }) => {
  const vale = region('A', 'The Vale', { maps: [{ id: 'A', name: 'The Vale', map: { ...country('A', 'A.1'), look: { hexes: true } }, keys: [] }] });
  await bookOf(page, () => [region('HA', 'The Vault', { maps: [{ id: 'HA', name: 'The Vault', map: twoRooms(), keys: [] }] }), vale]);
  const maps = page.getByRole('button', { name: 'Maps' }), list = page.getByTestId('book-maps').getByRole('button'), hexagon = /^M8 4\.5h8/, folded = /^M3 6l6-2/, icon = (of: Locator) => expect(of.locator('svg path').first());
  await page.goto(TABLE); await expect(maps).toContainText('HA The Vault'); await icon(maps).toHaveAttribute('d', folded);
  await maps.click(); await icon(list.nth(0)).toHaveAttribute('d', folded); await icon(list.nth(1)).toHaveAttribute('d', hexagon);
  await list.nth(1).click(); await expect(maps).toContainText('A The Vale'); await icon(maps).toHaveAttribute('d', hexagon);
  await maps.click(); await icon(list.nth(1)).toHaveAttribute('d', hexagon);
});

test('a book\'s map takes the scale its book has now, and a new map starts from it', async ({ page }) => {
  let per = 10; await bookOf(page, () => [region('HA', 'The Vault', { scales: { square: { per, unit: 'feet' } }, maps: [{ id: 'HA', name: 'The Vault', map: twoRooms(per), keys: [{ code: 'HA.1', name: 'The Gate Room', note: 'x', to: [] }] }] })]);
  const maps = page.getByRole('button', { name: 'Maps' }), one = page.getByLabel('One square is'), says = page.getByText(/One square is \d+ feet/);
  await page.goto(TABLE); await maps.click(); await expect(says).toContainText('10 feet'); await expect(one).toHaveCount(0); await page.keyboard.press('Escape'); await saved(page);
  per = 5; await page.reload(); await saved(page); await maps.click(); await page.getByTestId('book-maps').getByRole('button').click(); await maps.click(); await expect(says).toContainText('5 feet');
  await page.getByText('Add a map…').click(); await page.getByRole('button', { name: 'Dungeon', exact: true }).click(); await maps.click(); await expect(one).toHaveValue('5');
  // One drawn here is only called another size, and the next starts from it.
  await one.fill('20'); await one.press('Tab'); await page.getByText('Add a map…').click(); await page.getByRole('button', { name: 'Dungeon', exact: true }).click(); await maps.click(); await expect(one).toHaveValue('20');
});

test('open country stays on its hexes in every look, and a picture to trace lies on a map of its own', async ({ page }) => {
  const hexed = { ...country('E', 'E.1'), look: { hexes: true } };
  await bookOf(page, () => [region('E', 'The Jungle', { maps: [{ id: 'E', name: 'The Jungle', map: hexed, keys: [] }] })]);
  const maps = page.getByRole('button', { name: 'Maps' }); await page.goto(TABLE); await maps.click(); await expect(page.getByText(/One hex is/)).toBeVisible();
  await page.getByLabel('In its own colours').click(); await expect(page.getByText(/One hex is/)).toBeVisible();
  await page.getByText('Add a map…').click(); const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Picture on squares…' }).click()]);
  await pick.setFiles({ name: 'old_keep.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await expect(maps).toContainText('old_keep'); await maps.click(); await expect(page.getByLabel('One square is')).toBeVisible(); await expect(page.getByTestId('book-maps').getByRole('button')).toHaveCount(1);
});

test('playing alone never fetches anything for rooms', async ({ page }) => {
  const asked: string[] = []; page.on('request', (r) => asked.push(r.url()));
  await page.goto('/'); await page.getByTestId('start-sample').click(); await saved(page); await page.reload(); await saved(page);
  expect(asked.filter((u) => /room-|firebase|google/i.test(u))).toEqual([]); expect(asked.every((u) => u.startsWith('http://localhost:4174') || /^(data|blob):/.test(u))).toBe(true);
});

test('a new campaign is not called saved before it is stored', async ({ page }) => {
  await page.goto('/'); await expect(page.getByTestId('start-sample')).toBeEnabled();
  // Something else keeps the store busy, as a slow disk would.
  await page.evaluate(() => new Promise<void>((ready) => {
    const open = indexedDB.open('solo-vtt'), w = window as unknown as { free: boolean };
    open.onsuccess = () => {
      const store = open.result.transaction('campaigns', 'readwrite').objectStore('campaigns');
      const hold = () => { store.get('none').onsuccess = () => { ready(); if (!w.free) hold(); }; };
      hold();
    };
  }));
  await page.getByTestId('start-sample').click();
  await expect(page.getByTestId('status')).toHaveText('Saving…');
  await page.evaluate(() => { (window as unknown as { free: boolean }).free = true; });
  await saved(page); await page.reload(); await saved(page);
});

test('a campaign and its setting\'s book share one clock and one party in this browser', async ({ page }) => {
  await bookOf(page, () => [region('E', 'The Jungle', { maps: [{ id: 'E', name: 'The Jungle', map: country('E', 'E.1'), keys: [] }] })]);
  const book = () => page.evaluate(() => JSON.parse(localStorage.getItem('referee:the-isle')!)), clock = page.getByTestId('clock');
  await page.evaluate(() => { const j = JSON.parse(localStorage.getItem('referee:the-isle')!); localStorage.setItem('referee:the-isle', JSON.stringify({ ...j, day: 2, notes: { 'A.1': [{ id: 'n' }] } })); });
  await page.goto(TABLE); await side(page, 'Time'); await expect(clock).toContainText('Day 2'); await expect(page.locator('aside .who')).toHaveCount(1);
  await page.locator('aside .who').first().click(); await page.getByRole('button', { name: 'Wounds 1' }).click(); await side(page, 'Timers'); await page.getByRole('button', { name: 'Set the time and timers' }).click(); await page.getByRole('button', { name: '+ Turn' }).click(); await page.keyboard.press('Escape'); await side(page, 'Time');
  await expect.poll(book).toMatchObject({ day: 2, time: { turn: 1 }, notes: { 'A.1': [{ id: 'n' }] }, party: [{ wounds: 1, coins: 40 }] });
  // The book in another tab changes both. Undo here takes back only what was done here.
  const other = await page.context().newPage(); await other.goto('/tour.html');
  await other.evaluate(() => { const j = JSON.parse(localStorage.getItem('referee:the-isle')!); j.day = 5; j.party[0].name = 'Bran'; localStorage.setItem('referee:the-isle', JSON.stringify(j)); });
  await expect(clock).toContainText('Day 5'); await expect(page.locator('aside .who').first()).toContainText('Bran');
  // Off the table, the character is still in the book, and can come back.
  await page.getByRole('button', { name: 'Take off the table' }).click(); await expect(page.locator('aside .who')).toHaveCount(0); await expect(page.getByText('Not at the table')).toBeVisible(); await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await expect(page.locator('aside .who')).toHaveCount(1); await expect(clock).toContainText('Day 5'); expect((await book()).party[0]).toMatchObject({ name: 'Bran', wounds: 1 });
  // A mule has no sheet, and says so. A hero's sheet opens in the book's own tab.
  await page.getByRole('button', { name: 'Extra token' }).click(); await expect(page.getByText('Only at the table')).toBeVisible();
  await page.locator('aside .who').first().click(); const [sheet] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Open the sheet' }).click()]); await expect(sheet).toHaveURL(/\/book\/party\.html#c=one$/);
  await expect(page.getByTestId('status')).toHaveText('Saved in this browser'); await page.goto(TABLE); await expect(clock).toContainText('Day 5'); await expect(page.locator('aside .who')).toHaveCount(2);
});
