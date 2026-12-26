// The display and the reader as one command, for a book to run with Node and nothing else. `npm run build:map` makes it, one file: osr-map.mjs.
//   node osr-map.mjs draw FILE --fit 880x680px [--part HA.1,HA.2] [--players]   the page as SVG
//   node osr-map.mjs read FILE [CODE ...]                                       what a visitor finds, in plain words
//   node osr-map.mjs check FILE                                                 what is wrong with the file, or nothing
//   node osr-map.mjs write FILE                                                 the file again, its places, ways and words made anew
// draw, check and write print JSON where --json asks for it. FILE may be - for what is piped in.
import { readFileSync } from 'node:fs';
import { open, text, write, VERSION, type MapFile } from './file';
import { page } from './page';
import { read } from './read';

const [what, file, ...rest] = process.argv.slice(2), flag = (n: string) => rest.includes(n), value = (n: string) => (flag(n) ? rest[rest.indexOf(n) + 1] : undefined);
const say = (s: string) => new Promise<void>((ok) => { process.stdout.write(s, () => ok()); });
function fit(v: string) { const m = /^([\d.]+)x([\d.]+)(px|mm)$/.exec(v); if (!m) throw new Error(`--fit ${v}: say a width and a height, such as 880x680px or 110x150mm`); return { w: +m[1]!, h: +m[2]!, unit: m[3] as 'px' | 'mm' }; }
/** Where a file's own words and what its drawing says part company. */
function faults(f: MapFile): string[] {
  const now = write(open(f), f.id, f), out = [...now.faults];
  for (const k of ['places', 'ways', 'exits'] as const) if (JSON.stringify(now[k]) !== JSON.stringify(f[k])) out.push(`its ${k} are not what is drawn: write the file again`);
  return [...out, ...page(open(f), now.places, { fit: { w: 880, h: 680, unit: 'px' } }).unplaced.map((l) => `"${l}" finds no room on the page`)];
}
try {
  if (what === 'version') await say(`${VERSION}\n`);
  else {
    if (!file || !['draw', 'read', 'check', 'write'].includes(what ?? '')) throw new Error('osr-map draw|read|check|write FILE');
    const j = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8')) as MapFile, map = open(j);
    if (what === 'draw') { const got = page(map, read(map).places, { fit: fit(value('--fit') ?? '880x680px'), players: flag('--players'), ...(value('--part') ? { part: value('--part')!.split(',') } : {}), ...(value('--font') ? { font: value('--font')! } : {}) }); await say(flag('--json') ? JSON.stringify(got) : got.svg); }
    if (what === 'check') { const got = faults(j); await say(flag('--json') ? JSON.stringify(got) : got.map((f) => `${f}\n`).join('')); process.exitCode = got.length ? 1 : 0; }
    if (what === 'write') await say(text(write(map, j.id, j)));
    if (what === 'read') {
      const r = read(map), codes = rest.filter((x) => !x.startsWith('--')), mine = (c: string) => !codes.length || codes.includes(c);
      await say([...r.places.filter((p) => mine(p.code)).map((p) => `${p.code} ${p.name}\n${p.says.map((l) => `  ${l}\n`).join('')}`), ...r.ways.filter((w) => mine(w.a) || mine(w.b)).map((w) => `${w.a} to ${w.b || `${w.off} (off this map)`}: ${w.says}\n`)].join('\n'));
    }
  }
} catch (e) { console.error(e instanceof Error ? e.message : String(e)); process.exitCode = 2; }
