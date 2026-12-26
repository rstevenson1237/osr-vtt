// A picture of a map file to look at: node scripts/look.mjs MAP.json OUT.png [WIDTHxHEIGHT] [osr-map draw's other flags]
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const [map, out, size = '1400x1000', ...flags] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
const svg = execFileSync('node', [new URL('../dist-map/osr-map.mjs', import.meta.url).pathname, 'draw', map, '--fit', `${size}px`, ...flags], { maxBuffer: 1e8 }).toString();
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width, height } });
await page.setContent(`<body style="margin:0;background:#fff">${svg}`); await page.screenshot({ path: out }); await browser.close();
