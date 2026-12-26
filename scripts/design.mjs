// Runs design commands on the app itself and says what came of them.
//   node scripts/design.mjs FOLDER COMMANDS.js [--on] [--look graph] [--fog]
// COMMANDS.js is plain script with `table` in reach (src/lib/design.ts). It starts from empty ground, or with --on from FOLDER/level.json, which may
// have been drawn over by hand since; --fog pictures only what the party has seen. Into FOLDER go picture.png, level.json (what a book takes), level.svg and campaign.json (opens in the app).
// Serves dist/ itself: run `npm run build` first.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const [folder, commands] = process.argv.slice(2), flag = (n) => process.argv.includes(n), arg = (n, or) => (flag(n) ? process.argv[process.argv.indexOf(n) + 1] : or);
if (!commands) { console.error('node scripts/design.mjs FOLDER COMMANDS.js [--on] [--look graph] [--fog]'); process.exit(2); }
const dist = resolve(import.meta.dirname, '../dist'), TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = createServer((q, s) => { const f = join(dist, new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html')); if (!f.startsWith(dist) || !existsSync(f)) { s.writeHead(404).end(); return; } s.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f)); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch(), out = (n) => join(folder, n);
let bad = 0;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(`page: ${e.message}`));
  await page.goto(`http://127.0.0.1:${server.address().port}/?design`);
  await page.waitForFunction(() => window.table);
  if (flag('--on')) await page.evaluate((j) => window.table.open(j), JSON.parse(readFileSync(out('level.json'), 'utf8')));
  // A command that cannot be done is told and passed over, so that one run tells every one.
  const said = await page.evaluate(async (code) => {
    const failed = [], table = new Proxy(window.table, { get: (t, k) => (typeof t[k] !== 'function' ? t[k] : (...a) => { try { return t[k](...a); } catch (e) { failed.push(`${String(k)}(${a.map((x) => JSON.stringify(x)).join(', ').slice(0, 90)}): ${e.message}`); } }) });
    try { await new (Object.getPrototypeOf(async () => {}).constructor)('table', code)(table); } catch (e) { failed.push(`the script stopped: ${e.message}`); }
    return { failed, report: window.table.report() };
  }, readFileSync(commands, 'utf8'));
  for (const f of said.failed) console.log(`NOT DONE ${f}`);
  console.log(said.report);
  bad = said.failed.length;
  const [png, level, campaign] = await page.evaluate(async ([look, fog]) => [await window.table.picture({ look, fog }), await window.table.hand(window.table.read().rooms[0]?.code.split('.')[0] ?? 'level'), window.table.campaign()], [arg('--look', 'graph'), flag('--fog')]);
  writeFileSync(out('picture.png'), Buffer.from(png.split(',')[1], 'base64'));
  writeFileSync(out('level.svg'), level.svg);
  writeFileSync(out('level.json'), `${JSON.stringify(level, null, 1)}\n`);
  writeFileSync(out('campaign.json'), campaign);
} finally { await browser.close(); server.close(); }
process.exitCode = bad ? 1 : 0;
