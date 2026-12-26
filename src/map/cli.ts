// The maps of OSR VTT without its screen, for a book to run with Node and nothing else. `npm run build:map` makes it, one file: osr-map.mjs.
//   draw FILE --fit 880x680px [--part HA.1,HA.2] [--players] [--rulers] [--from CODE]   the page as SVG; --from is what is seen from there
//        of open country: --regions, the regions alone; --part D, one region; --square 0.5, finer squares
//   read FILE [CODE ...]                    what a visitor finds, in plain words
//   check FILE [--brief BRIEF]              what is wrong with the file, or nothing
//   write FILE                              the file again, its places, ways and words made anew from the same drawing, so its approval stands
//   version                                 the version of the map file, and the commit of OSR VTT this was built from
//   design SCRIPT --out FILE [--brief BRIEF]    a map drawn from nothing by a file of commands, and what is wrong with it
//   change FILE [--brief BRIEF] 'COMMANDS'  the commands done to a map; `undo FILE` takes back the last change
//   layouts                                 the ready arrangements of rooms, and what each does in play
// draw, check and write print JSON where --json asks for it. FILE may be - for what is piped in. The commands are in src/map/design.ts for a dungeon,
// lay.ts for open country and build.ts for a town.
import { parse } from '@bgotink/kdl';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import layoutsKdl from '../../content/layouts.kdl';
import { seenFrom } from '../lib/geo';
import type { GameMap } from '../lib/model';
import { hold } from './brief';
import { Draft, type Hole, type Line } from './design';
import { Country } from './lay';
import { Town } from './build';
import { open, text, write, VERSION, type MapFile } from './file';
import { page } from './page';
import { read } from './read';
import { regionsOf } from './survey';

/** Set by vite.map.config.ts. */
declare const __COMMIT__: string;
const [what, file, ...rest] = process.argv.slice(2), flag = (n: string) => rest.includes(n), value = (n: string) => (flag(n) ? rest[rest.indexOf(n) + 1] : undefined), VALUES = ['--fit', '--part', '--font', '--from', '--brief', '--out', '--square'];
const said = rest.filter((x, i) => !x.startsWith('--') && !VALUES.includes(rest[i - 1] ?? ''));
const say = (s: string) => new Promise<void>((ok) => { process.stdout.write(s, () => ok()); });
const layouts = Object.fromEntries((layoutsKdl as Line[]).map((l) => [String(l.args[0]), l.children]));
function fit(v: string) { const m = /^([\d.]+)x([\d.]+)(px|mm)$/.exec(v); if (!m) throw new Error(`--fit ${v}: say a width and a height, such as 880x680px or 110x150mm`); return { w: +m[1]!, h: +m[2]!, unit: m[3] as 'px' | 'mm' }; }
function lines(kdl: string): Line[] {
  const one = (n: any): Line => ({ name: n.getName(), args: n.getArguments(), props: Object.fromEntries(n.getProperties()), children: (n.children?.nodes ?? []).map(one) });
  // KDL wants the nought before a point, which is easily left out.
  try { return parse(kdl.replace(/=(-?)\.(\d)/g, '=$10.$2')).nodes.map(one); } catch (e: any) { throw new Error((e.errors ?? [e]).map((x: any) => `line ${x.start?.startLine ?? x.token?.startLine ?? '?'}: ${x.message}`).join('\n')); }
}
const briefIn = () => { const f = value('--brief'); return f ? lines(readFileSync(f, 'utf8')).find((l) => l.name === 'map') : undefined; };
/** Where a file's own words and what its drawing says part company, and where the map misses its brief. */
function faults(f: MapFile): string[] {
  const now = write(open(f), f.id, f), out: string[] = f.carried ? [...now.faults] : hold(open(f), now, briefIn(), f.answers).faults;
  for (const k of ['places', 'ways', 'exits'] as const) if (JSON.stringify(now[k]) !== JSON.stringify(f[k])) out.push(`its ${k} are not what is drawn: write the file again`);
  return [...new Set([...out, ...unplaced(open(f))])];
}
/** What finds no room to be named: on the page, or on a country's page of regions and each region's own. */
function unplaced(map: GameMap): string[] {
  const { places } = read(map), fit = { w: 880, h: 680, unit: 'px' as const }, regions = map.land ? regionsOf(map).map((r) => r.code) : [];
  return [{ regions: regions.length > 0 }, ...regions.map((r) => ({ part: [r] }))].flatMap((ask) => page(map, places, { fit, ...ask }).unplaced.map((l) => `"${l}" finds no room on the ${'part' in ask ? `page of ${ask.part[0]}` : 'page'}`));
}
async function keep(d: Draft | Country, out: string) {
  // A brief's colours are its book's, so the map takes them.
  const brief = briefIn(); d.run(brief?.children.filter((l) => l.name === 'look') ?? []);
  const first = write(d.map, d.id, { answers: d.answers }), v = hold(d.map, first, brief, d.answers), f = write(d.map, d.id, { answers: v.answers }), wrong = [...v.faults, ...unplaced(d.map)];
  writeFileSync(out, text(f)); await say(`${v.figures}\n${wrong.length ? wrong.map((x) => `- ${x}\n`).join('') : 'Nothing is wrong with it.\n'}`); process.exitCode = wrong.length ? 1 : 0;
}
try {
  if (what === 'version') await say(`${VERSION} ${__COMMIT__}\n`);
  else if (what === 'layouts') await say((layoutsKdl as Line[]).map((l) => `${l.args[0]} (${l.children.filter((c) => c.name === 'room').length} rooms): ${l.props.gives}\n`).join(''));
  else {
    if (!file || !['draw', 'read', 'check', 'write', 'design', 'change', 'undo'].includes(what ?? '')) throw new Error('osr-map draw|read|check|write|design|change|undo FILE');
    const was = `${file}.undo`, source = what === 'undo' ? '' : readFileSync(file === '-' ? 0 : file, 'utf8');
    if (what === 'undo') {
      const kept = existsSync(was) ? (JSON.parse(readFileSync(was, 'utf8')) as string[]) : [], last = kept.pop(); if (last === undefined) throw new Error('there is no change to take back');
      writeFileSync(file, last); if (kept.length) writeFileSync(was, JSON.stringify(kept)); else rmSync(was);
    } else if (what === 'design') { const out = value('--out'); if (!out) throw new Error('--out: say which file the map goes in'); const script = lines(source); const land = script.find((l) => l.name === 'map' && l.props.land); await keep(land ? (land.props.town === 'yes' ? new Town() : new Country()).run(script) : new Draft().run(script, layouts), out); }
    else {
      const j = JSON.parse(source) as MapFile, map = open(j);
      if (what === 'draw') {
        const from = value('--from'), at = from ? read(map).places.find((p) => p.code === from)?.at : undefined; if (from && !at) throw new Error(`there is no ${from}`);
        const got = page(map, read(map).places, { fit: fit(value('--fit') ?? '880x680px'), players: flag('--players') || !!at, rulers: flag('--rulers'), regions: flag('--regions'), ...(value('--square') ? { square: Number(value('--square')) } : {}), ...(at ? { seen: seenFrom(map, at, 40) } : {}), ...(value('--part') ? { part: value('--part')!.split(',') } : {}), ...(value('--font') ? { font: value('--font')! } : {}) }); await say(flag('--json') ? JSON.stringify(got) : got.svg);
      }
      if (what === 'check') { const got = faults(j); await say(flag('--json') ? JSON.stringify(got) : got.map((f) => `${f}\n`).join('')); process.exitCode = got.length ? 1 : 0; }
      if (what === 'write') await say(text(write(map, j.id, j)));
      if (what === 'change') {
        const r = read(map), openings: Hole[] = r.ways.filter((w) => w.b && w.line.length === 1 && !w.doors[0]).map((w) => ({ a: w.a, b: w.b, at: w.line[0]!, wide: w.wide / map.scale.per }));
        const asked = lines(said.join('\n')), d = map.land ? (map.land.town ? new Town(map, j.answers) : new Country(map, j.answers)).run(asked) : new Draft(map, openings, j.answers).run(asked, layouts); writeFileSync(was, JSON.stringify([...(existsSync(was) ? (JSON.parse(readFileSync(was, 'utf8')) as string[]) : []), source])); await keep(d, file);
      }
      if (what === 'read') {
        const r = read(map), mine = (c: string) => !said.length || said.includes(c);
        await say([...r.places.filter((p) => mine(p.code)).map((p) => `${p.code} ${p.name}\n${p.says.map((l) => `  ${l}\n`).join('')}`), ...r.ways.filter((w) => mine(w.a) || mine(w.b)).map((w) => `${w.a} to ${w.b || `${w.off} (off this map)`}: ${w.says}\n`)].join('\n'));
      }
    }
  }
} catch (e) { console.error(process.env.PLAIN && e instanceof Error ? e.stack : e instanceof Error ? e.message : String(e)); process.exitCode = 2; }
