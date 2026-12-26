// Designing a level by command, on the open map of the app as it runs: what `window.table` answers to when the page is opened with ?design.
// Each command is an ordinary change to the campaign, so it can be undone, saved, played on and drawn over by hand. The level is read back off the
// map (level.ts), never kept beside it.
import { app } from './store.svelte';
import { newCampaign, newMap, uid, type Item, type Pt, type Shape } from './model';
import { boxOf, crosses, dist, floorOf, mapBox, moveItem, rect, ringSegs, roughen, round, seenFrom } from './geo';
import { DOORS, LOOKS, SYMBOLS } from './content';
import { toPng, toSvg } from './draw';
import { passage, readLevel, roomsOf, route, wallItems, type Asked, type Level, type RouteAsk } from './level';
import { map as clean } from './backup';

type Form = 'rect' | 'round' | 'octagon' | 'hexagon' | 'diamond' | 'cross' | 'apse' | 'poly' | 'cave';
export interface Ground { shape?: Form; at?: Pt; size?: Pt; points?: Pt[]; /** Degrees clockwise about its middle. */ turn?: number }
export interface RoomAsk extends Ground { name?: string; note?: string; /** Where its number stands: the middle, unless said. */ key?: Pt }
type DoorId = string | null;
export interface WayAsk extends RouteAsk { door?: DoorId; doors?: [DoorId, DoorId]; line?: Pt[]; width?: number; rough?: boolean; /** Where two touching rooms' door stands. */ at?: Pt }

let had: { items: Item[]; asked?: Asked; level: Level } | undefined;
let asked: Asked | undefined, origin: Pt = [0, 0];
const no = (why: string): never => { throw new Error(why); };
const items = () => app.map.items;

function outline(g: Ground): Pt[] {
  const form = g.shape ?? (g.points ? 'poly' : 'rect');
  let pts = g.points;
  if (!pts) {
    if (!g.at || !g.size) return no('a floor needs `at` and `size`, or `points`');
    const [x, y] = g.at, [w, h] = g.size, a: Pt = [x, y], b: Pt = [x + w, y + h], cx = x + w / 2, cy = y + h / 2, t = Math.min(w, h);
    const cut = t / (2 + Math.SQRT2);
    pts = form === 'round' || form === 'cave' ? round(a, b, 1) : form === 'hexagon' ? round(a, b, 6)
      : form === 'octagon' ? [[x + cut, y], [b[0] - cut, y], [b[0], y + cut], [b[0], b[1] - cut], [b[0] - cut, b[1]], [x + cut, b[1]], [x, b[1] - cut], [x, y + cut]]
      : form === 'diamond' ? [[cx, y], [b[0], cy], [cx, b[1]], [x, cy]]
      : form === 'cross' ? ((p, q): Pt[] => [[x + p, y], [b[0] - p, y], [b[0] - p, y + q], [b[0], y + q], [b[0], b[1] - q], [b[0] - p, b[1] - q], [b[0] - p, b[1]], [x + p, b[1]], [x + p, b[1] - q], [x, b[1] - q], [x, y + q], [x + p, y + q]])(Math.floor(w / 3), Math.floor(h / 3))
      : form === 'apse' ? [[x, b[1]], [x, y + w / 2], ...Array.from({ length: 13 }, (_, i): Pt => [cx - (w / 2) * Math.cos((i * Math.PI) / 12), y + w / 2 - (w / 2) * Math.sin((i * Math.PI) / 12)]).slice(1, -1), [b[0], y + w / 2], [b[0], b[1]]]
      : rect(a, b);
  } else if (form === 'cave') pts = rounded(pts);
  if (g.turn) { const r = (g.turn * Math.PI) / 180, [x0, y0, x1, y1] = boxOf(pts), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; pts = pts.map(([x, y]) => [cx + (x - cx) * Math.cos(r) - (y - cy) * Math.sin(r), cy + (x - cx) * Math.sin(r) + (y - cy) * Math.cos(r)]); }
  return form === 'cave' ? roughen(pts) : pts;
}
/** Corners cut twice, so that a cave's few points give a smooth wall to roughen. */
const rounded = (pts: Pt[]): Pt[] => [0, 1].reduce((p) => p.flatMap((a, i): Pt[] => { const b = p[(i + 1) % p.length]!; return [[a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]]; }), pts);
const FORM: Partial<Record<Form, Shape['form']>> = { rect: 'rect', round: 'round', cave: 'cave' };

/** One command: the change, then the walls between floors that touch, as one step to undo. */
function put(change: (list: Item[]) => Item[]) {
  app.editMap((m) => { const next = change([...(m.items as Item[])]).filter((i) => i.of !== '='); m.items = [...next, ...wallItems(next, uid)]; });
}
const has = (code: string) => roomsOf(items()).has(code) || no(`there is no room ${code}`);
const doorId = (d: DoorId | undefined) => (d == null || DOORS.some((x) => x.id === d) ? d ?? null : no(`no door is called ${d}; there are ${DOORS.map((x) => x.id).join(', ')}`));

/** Where a line first meets a room's wall, and the wall's direction taken square to the line. */
function mouth(line: Pt[], code: string, list: Item[]): { x: number; y: number; a: number } | null {
  const walls = floorOf(roomsOf(list).get(code)!).flatMap((r) => ringSegs(r));
  for (const [x0, y0, x1, y1] of ringSegs(line, false)) {
    const hits = walls.filter((w) => crosses([x0, y0, x1, y1], w)).map((w): Pt => { const d = (x1 - x0) * (w[3] - w[1]) - (y1 - y0) * (w[2] - w[0]), t = ((w[0] - x0) * (w[3] - w[1]) - (w[1] - y0) * (w[2] - w[0])) / d; return [x0 + t * (x1 - x0), y0 + t * (y1 - y0)]; });
    const p = hits.sort((p, q) => dist(p, [x0, y0]) - dist(q, [x0, y0])).pop();
    if (p) return { x: p[0], y: p[1], a: ((Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI + 90 + 360) % 180 };
  }
  return null;
}

export const table = {
  /** Starts a level on empty ground. `origin` is the square corner its feet are counted from in what is handed back. */
  level(name: string, o: { origin?: Pt; per?: number; unit?: string } = {}) {
    const m = newMap('square', name); m.scale = { per: o.per ?? 10, unit: o.unit ?? 'feet' }; origin = o.origin ?? [0, 0]; asked = undefined;
    app.begin(newCampaign(name, m, 'action'));
  },
  /** What the level is asked to hold. The report says where it falls short. */
  ask(a: Asked) { asked = a; },
  room(code: string, r: RoomAsk) {
    if (roomsOf(items()).has(code)) no(`${code} is drawn already: use \`more\`, \`move\` or \`remove\``);
    const pts = outline(r), [x0, y0, x1, y1] = boxOf(pts), k = r.key ?? [Math.floor((x0 + x1) / 2) + .5, Math.floor((y0 + y1) / 2) + .5], want = asked?.rooms.find((x) => x.code === code);
    put((l) => [...l, { id: uid(), t: 'shape', of: code, form: FORM[r.shape ?? 'poly'] ?? (r.points || r.shape ? 'poly' : 'rect'), pts }, { id: uid(), t: 'key', of: code, n: code, name: r.name ?? want?.name ?? '', note: r.note ?? '', x: k[0], y: k[1] }]);
  },
  /** More floor for a room: a bay, a second cave, the arm of an L. */
  more(code: string, g: Ground) { has(code); put((l) => [...l, { id: uid(), t: 'shape', of: code, form: FORM[g.shape ?? 'poly'] ?? 'poly', pts: outline(g) }]); },
  /** Rock left standing: a pillar, an island, the bite out of a wall. */
  rock(g: Ground) { put((l) => [...l, { id: uid(), t: 'shape', form: 'poly', cut: true, pts: outline(g) }]); },
  /** A door in the wall two rooms share, or a passage between them: found for you, by `via` squares, or along your own `line`. `b` may be a point where it leaves the map. */
  way(a: string, b: string | Pt, w: WayAsk = {}) {
    has(a); if (typeof b === 'string') has(b);
    const [da, db] = (w.doors ?? [w.door, w.door]).map(doorId) as [DoorId, DoorId], of = `${a}>${typeof b === 'string' ? b : ''}`, list = items(), width = w.width ?? 1;
    if (typeof b === 'string' && !w.line && !w.via) {
      const shared = wallItems(list.filter((i) => i.of === a || i.of === b), uid).map((x) => x.pts as [Pt, Pt]).sort((p, q) => dist(...q) - dist(...p));
      const wall = w.at ? shared.find(([p, q]) => dist(p, w.at!) + dist(q, w.at!) < dist(p, q) + .05) : shared[0];
      if (w.at && !wall) no(`${a} and ${b} share no wall at ${w.at}`);
      if (wall && dist(...wall) >= .99) {
        // On a whole square, so that the door stands in one and not across two.
        const [p, q] = wall, n = Math.floor(dist(p, q) / 2) + .5, u: Pt = [(q[0] - p[0]) / dist(p, q), (q[1] - p[1]) / dist(p, q)], at = w.at ?? [p[0] + u[0] * Math.min(n, dist(p, q) - .5), p[1] + u[1] * Math.min(n, dist(p, q) - .5)];
        put((l) => [...l, { id: uid(), t: 'door', of, x: at[0], y: at[1], a: ((Math.atan2(u[1], u[0]) * 180) / Math.PI + 180) % 180, kind: da ?? db ?? 'arch', w: 1 }]);
        return;
      }
    }
    const line = w.line ?? route(list, a, b, w) ?? route(list, a, b, { ...w, join: true });
    if (!line) return no(`no way through the rock from ${a} to ${b}: move something, or give \`via\` or \`line\``);
    // The passage runs from wall to wall; its floor reaches half its width past each end, so nothing is left standing in the opening.
    const back = [...line].reverse(), ma = mouth(line, a, list), mb = typeof b === 'string' ? mouth(back, b, list) : null;
    if (!ma || (typeof b === 'string' && !mb)) no(`the line from ${a} does not start and end inside its rooms`);
    const run: Pt[] = [[ma!.x, ma!.y], ...line.slice(1, -1), mb ? [mb.x, mb.y] : line[line.length - 1]!];
    const doors = ([[ma, da], [mb, db]] as const).flatMap(([m, kind]): Item[] => (m && kind ? [{ id: uid(), t: 'door', of, ...m, kind, w: width }] : []));
    put((l) => [...l, { id: uid(), t: 'shape', of, form: 'corridor', line: run, w: width, ...(w.rough ? { rough: true } : {}), pts: passage(run, width, !!w.rough) }, ...doors]);
  },
  /** A stair or shaft that leaves the map from a room, and where it goes. */
  exit(code: string, to: string, kind: string, at: Pt) { has(code); table.mark(kind, at, { to, of: code }); },
  mark(kind: string, at: Pt, o: { turn?: number; size?: number; to?: string; of?: string } = {}) {
    if (!SYMBOLS.some((s) => s.id === kind)) no(`no symbol is called ${kind}; there are ${SYMBOLS.map((s) => s.id).join(', ')}`);
    put((l) => [...l, { id: uid(), t: 'symbol', kind, x: at[0], y: at[1], a: o.turn ?? 0, s: o.size ?? 1, ...(o.to ? { to: o.to } : {}), ...(o.of ? { of: o.of } : {}) }]);
  },
  text(text: string, at: Pt, size = .6) { put((l) => [...l, { id: uid(), t: 'text', x: at[0], y: at[1], text, size }]); },
  /** A line drawn on the floor by hand: a cliff's edge, a step, a stream. */
  pen(...pts: Pt[]) { put((l) => [...l, { id: uid(), t: 'pen', pts }]); },
  wall(...pts: Pt[]) { put((l) => [...l, { id: uid(), t: 'wall', pts }]); },
  /** Takes away a room with its ways, or one way as `A>B`. */
  remove(what: string) { put((l) => l.filter((i) => i.of !== what && !(i.of ?? '').split('>').includes(what))); },
  /** Moves a room and what stands in it, and takes away its ways, to be drawn again. */
  move(code: string, by: Pt) { has(code); put((l) => l.filter((i) => !(i.of?.includes('>') && i.of.split('>').includes(code))).map((i) => { if (i.of !== code) return i; const c = structuredClone(i); moveItem(c, ...by); return c; })); },
  undo() { app.undo(); },

  // ---- looking ----
  read(): Level { if (had?.items !== items() || had.asked !== asked) had = { items: items(), asked, level: readLevel(app.map, asked) }; return had.level; },
  /** The level in words: what to weigh before looking at the picture. */
  report(): string {
    const l = table.read(), t = l.ways.length, box = mapBox(app.map) ?? [0, 0, 0, 0], ground = (box[2] - box[0]) * (box[3] - box[1]), per = app.map.scale.per;
    const long = l.ways.filter((w) => w.squares > 12).map((w) => `${w.a} to ${w.b} ${w.squares * per}`), plain = l.rooms.filter((r) => r.form === 'rect').length;
    return [`${l.rooms.length} rooms, ${t} ways, ${l.exits.length} off the map; ${l.loops} loops; dead ends: ${l.deadEnds.join(', ') || 'none'}`,
      `${Math.round(((box[2] - box[0]) * per))} by ${Math.round((box[3] - box[1]) * per)} ${app.map.scale.unit}, ${Math.round((l.carved / ground) * 100)}% carved; ${plain} of ${l.rooms.length} rooms plain boxes`,
      ...(long.length ? [`long ways, in ${app.map.scale.unit}: ${long.join('; ')}`] : []), ...l.rooms.filter((r) => r.sees.length > 1).map((r) => `from ${r.code} you see into ${r.sees.join(', ')}`),
      ...(l.faults.length ? ['FAULTS', ...l.faults.map((f) => `- ${f}`)] : ['no faults'])].join('\n');
  },
  /** What a party standing in a room sees, before it opens a door: every square, on the map as it would show them. */
  stand(code: string, from?: string) { const k = items().find((i) => i.t === 'key' && i.n === code) as { x: number; y: number } | undefined ?? no(`there is no key ${code}`); const seen = Object.fromEntries((from ? [from, code] : [code]).flatMap((c) => { const q = items().find((i) => i.t === 'key' && i.n === c) as { x: number; y: number }; return seenFrom(app.map, [q.x, q.y], app.map.fog.radius); }).map((s) => [s, 1 as const])); app.editMap((m) => { m.fog = { ...m.fog, on: true, seen }; }); return k; },
  async picture(o: { look?: string; px?: number; codes?: boolean; names?: boolean; fog?: boolean } = {}): Promise<string> {
    const blob = await toPng(app.map, mapBox(app.map)!, o.px ?? 24, { look: LOOKS.find((l) => l.id === (o.look ?? 'graph'))!, grid: true, keys: o.codes ?? true, names: o.names ?? false, fog: o.fog ? 1 : 0 });
    return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(blob); });
  },
  svg: (look = 'graph', codes = true) => toSvg(app.map, mapBox(app.map)!, 24, { look: LOOKS.find((l) => l.id === look)!, grid: true, keys: codes, names: false, fog: 0 }),

  // ---- handing over ----
  /** The finished level: what a book needs to write by and to show, in feet east and north of `origin`, and the map itself, so that it opens here again. */
  async hand(id: string, look = 'playbook') {
    const l = table.read(), { per, unit } = app.map.scale, r2 = (v: number) => Math.round(v * 100) / 100, at = ([x, y]: Pt): Pt => [r2((x - origin[0]) * per), r2((origin[1] - y) * per)];
    return { format: 'setting-level', version: 1, id, name: app.map.name, scale: { per, unit }, origin, loops: l.loops, faults: l.faults,
      rooms: l.rooms.map((r) => ({ code: r.code, form: r.form, at: at([(r.box[0] + r.box[2]) / 2, (r.box[1] + r.box[3]) / 2]), width: r2((r.box[2] - r.box[0]) * per), length: r2((r.box[3] - r.box[1]) * per), squares: r.squares, outline: r.outline[0]!.map(at), sees: r.sees })),
      ways: l.ways.map((w) => ({ a: w.a, b: w.b, ends: w.ends, doors: w.doors, from: w.from, to: w.to, feet: w.squares * per, line: w.line.map(at) })),
      passages: items().flatMap((i) => { if (i.t !== 'shape' || i.form !== 'corridor' || !i.line || !i.of) return []; const [a, b] = i.of.split('>'), on = items().filter((d) => d.t === 'door' && d.of === i.of) as { x: number; y: number; kind: string }[], end = (p: Pt) => on.find((d) => dist([d.x, d.y], p) < .02)?.kind ?? null;
        return [{ a, b, line: i.line.map(at), width: r2(i.w! * per), rough: !!i.rough, doors: [end(i.line[0]!), end(i.line[i.line.length - 1]!)] }]; }),
      doors: items().flatMap((d) => (d.t === 'door' && d.of && !items().some((i) => i.t === 'shape' && i.of === d.of) ? [{ a: d.of.split('>')[0], b: d.of.split('>')[1], kind: d.kind, at: at([d.x, d.y]) }] : [])),
      exits: l.exits.map((e) => ({ ...e, at: at(e.at) })), svg: await table.svg(look), asked, map: app.map };
  },
  /** Takes up a level that was handed over, or a map somebody changed by hand since. */
  open(j: any) { const m = clean(j.map, uid()); app.begin(newCampaign(m.name, m, 'action')); origin = j.origin ?? [0, 0]; asked = j.asked; },
  /** The campaign as a backup anybody can open in the app. */
  campaign: () => JSON.stringify(app.doc),
};
export type Table = typeof table;
