// Reads a town off its drawing: what each building and open place is, how it stands to its street and its neighbours, who can
// see it, and the walk from door to door. Like survey.ts for country, it says only what is measured from what is drawn.
import { boxOf, dist, inRing, lineDistance, nearestOnSeg, openOf, ringSegs, type Seg } from '../lib/geo';
import type { Door, GameMap, Ground, House, Line, Pt, Wall } from '../lib/model';
import { BUILDINGS, groundLabel, MARKS, PAVINGS, RAMPARTS, WET } from './catalog';
import { groundAt } from './country';
import { nearest, network } from './network';
import { those } from './paint';
import { a, and, cap, longOf, low, meet, wind, type Exit, type Place, type Reading, type Way } from './read';
import { heightAt, reliefOf } from './relief';
import { facing, runsOf, thickOf, under } from './town';

const UNIT: Record<string, number> = { feet: 1, yards: 3 };
/** One place of a town: its roofs, its open ground, or the gate it is. */
export interface Stand { code: string; name: string; at: Pt; houses: House[]; ground?: Ground; gate?: Door; below: boolean; outline: Pt[][] }
/** Whether a room below lies under any part of a building. */
const covers = (up: Stand, s: Stand) => up.outline.some((r) => s.outline.some((q) => q.some((p) => inRing(r, ...p)) || r.some((p) => inRing(q, ...p))));
/** A height to the nearest ten feet, the lower where it lies between two: the ground within the highest line is said to be at that line. */
const tens = (v: number) => Math.ceil(v / 10 - .5) * 10;
export const feetOf = (map: GameMap) => map.scale.per * (UNIT[map.scale.unit] ?? 1);
export function standsOf(map: GameMap): Stand[] {
  return those(map.items, 'key').map((k): Stand => {
    const own = those(map.items, 'house').filter((h) => h.of === k.n), ground = those(map.items, 'ground').find((g) => g.of === k.n), gate = those(map.items, 'door').find((d) => d.of === k.n), at: Pt = [k.x, k.y], r = gate ? Math.max(1, gate.w / 2) : .5;
    return { code: k.n, name: k.name, at, houses: own, ...(ground ? { ground } : {}), ...(gate ? { gate } : {}), below: own.length > 0 && own.every(under), outline: own.length && !gate ? own.map((h) => h.pts) : ground ? [ground.pts] : [[[at[0] - r, at[1] - r], [at[0] + r, at[1] - r], [at[0] + r, at[1] + r], [at[0] - r, at[1] + r]], ...own.map((h) => h.pts)] };
  });
}
const turned = (deg: number): Pt => [Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)];
/** Where people stand to look out of a place, or where it shows: before each side of a building, about an open one, and either side of a gate. */
function spots(s: Stand): Pt[] {
  if (s.below) return []; if (s.gate) { const n = turned(s.gate.a), off = 1.2; return [[s.at[0] + n[0] * off, s.at[1] + n[1] * off], [s.at[0] - n[0] * off, s.at[1] - n[1] * off]]; }
  if (s.houses.length) return s.houses.filter((h) => !under(h)).flatMap((h) => { const segs = ringSegs(h.pts); return segs.filter((_, i) => segs.length <= 8 || i % Math.ceil(segs.length / 8) === 0).map((g): Pt => { const m: Pt = [(g[0] + g[2]) / 2, (g[1] + g[3]) / 2], n = turned(facing(h, m)); return [m[0] + n[0] * .15, m[1] + n[1] * .15]; }); });
  if (!s.ground) return [s.at]; const b = boxOf(s.ground.pts), out: Pt[] = [s.at]; for (let i = 1; i < 5; i++) for (let j = 1; j < 5; j++) { const q: Pt = [b[0] + ((b[2] - b[0]) * i) / 5, b[1] + ((b[3] - b[1]) * j) / 5]; if (inRing(s.ground.pts, ...q)) out.push(q); } return out;
}
/** Whether anyone at one place sees another. Roofs, walls and rock stand in the way, and gates are open; from a tower only rock and other towers do. */
export function viewsOf(map: GameMap, stands: Stand[]): (a: Stand, b: Stand) => boolean {
  const houses = those(map.items, 'house').filter((h) => !under(h)), walls = those(map.items, 'wall').filter((w) => RAMPARTS.get(w.kind ?? 'stone')?.stops).flatMap((w) => runsOf(map, w).flatMap((r) => ringSegs(r, false))), rock = openOf(map).flatMap((r) => ringSegs(r)), at = new Map(stands.map((s) => [s, spots(s)])), tall = (h: House) => !!BUILDINGS.get(h.kind)?.tall, high = (s: Stand) => s.houses.some(tall), sides = houses.map((h) => ({ h, segs: ringSegs(h.pts) }));
  return (p, q) => {
    if (p === q || !at.get(p)!.length || !at.get(q)!.length) return false; const up = high(p) || high(q), mine = new Set([p, q].flatMap((s) => (s.gate ? s.houses : s.houses.filter((h) => up && tall(h))))), block = [...rock, ...(up ? [] : walls), ...sides.filter(({ h }) => !mine.has(h) && (!up || tall(h))).flatMap((x) => x.segs)];
    return at.get(p)!.some((u) => at.get(q)!.some((v) => { const ray: Seg = [...u, ...v]; return !block.some((s) => meet(ray, s)); }));
  };
}
/** How far one outline stands from another, and which way. */
export function gap(p: Pt[][], q: Pt[][]): { d: number; from: Pt; to: Pt } {
  let best = { d: Infinity, from: p[0]![0]!, to: q[0]![0]! };
  for (const r of p) for (const s of q) { if (r.some((v) => inRing(s, ...v)) || s.some((v) => inRing(r, ...v))) return { d: 0, from: r[0]!, to: s[0]! }; for (const v of r) for (const g of ringSegs(s)) { const n = nearestOnSeg(g, ...v); if (n.d < best.d) best = { d: n.d, from: v, to: n.p }; } for (const v of s) for (const g of ringSegs(r)) { const n = nearestOnSeg(g, ...v); if (n.d < best.d) best = { d: n.d, from: n.p, to: v }; } }
  return best;
}
/** The streets a place opens onto, each with where, as near as five squares from its door. An open place meets every street that touches it. */
export function fronts(roads: Line[], s: Stand): { road: Line; door: Pt; at: Pt }[] {
  if (s.below) return []; const doors = s.gate ? [s.at] : s.houses.length ? s.houses.flatMap((h) => h.doors ?? []) : [s.at], reach = (r: Line, d: Pt) => { const at = nearest(r.pts, d); return { road: r, door: d, at, d: dist(d, at) - (r.w ?? 1) / 2 }; };
  if (s.ground && !s.houses.length) return roads.flatMap((r) => { const near = r.pts.filter((q) => inRing(s.ground!.pts, ...q)), cut = ringSegs(r.pts, false).flatMap((g) => ringSegs(s.ground!.pts).flatMap((h) => { const m = meet(g, h); return m ? [m] : []; })), end = [r.pts[0]!, r.pts[r.pts.length - 1]!].filter((q) => lineDistance(s.ground!.pts, ...q, true) < 1.5), all = [...near, ...cut, ...end], at = all.sort((x, y) => dist(x, s.at) - dist(y, s.at))[0] ?? (gap([s.ground!.pts], [r.pts]).d < (r.w ?? 1) / 2 + 1.5 ? nearest(r.pts, s.at) : undefined); return at ? [{ road: r, door: s.at, at }] : []; });
  return doors.flatMap((d) => { const all = roads.map((r) => reach(r, d)).filter((x) => x.d < 5).sort((x, y) => x.d - y.d); return all.length ? s.gate ? all.filter((x) => x.d < .3) : [all[0]!] : []; });
}

/** The shortest walk between two places' doors, in the map's unit. */
export function walked({ ways }: Pick<Reading, 'ways'>, a: string, b: string): number {
  const far = new Map([[a, 0]]), open = new Set([a]), done = new Set<string>();
  while (open.size) { const c = [...open].reduce((x, y) => (far.get(y)! < far.get(x)! ? y : x)); open.delete(c); done.add(c); if (c === b) return far.get(c)!; for (const w of ways) if (w.a === c || w.b === c) { const o = w.a === c ? w.b : w.a, d = far.get(c)! + w.long; if (!done.has(o) && d < (far.get(o) ?? Infinity)) { far.set(o, d); open.add(o); } } }
  return Infinity;
}

export function readTown(map: GameMap): Reading {
  const { items } = map, per = map.scale.per, unit = map.scale.unit, stands = standsOf(map), roads = those(items, 'road'), laid = those(items, 'ground'), syms = those(items, 'symbol'), walls = those(items, 'wall'), homes = those(items, 'house').filter((h) => !h.of), sees = viewsOf(map, stands), faults: string[] = [], relief = reliefOf(map), [W, H] = map.land!.size;
  const say = (squares: number) => { const v = squares * per; return `${v < 100 ? Math.max(5, Math.round(v / 5) * 5) : Math.round(v / 10) * 10} ${unit}`; }, exact = (v: number) => Math.round(v * per), way = (p: Pt, q: Pt) => wind(q[0] - p[0], q[1] - p[1]), named = (r: { name?: string; kind?: string }) => r.name ?? a(PAVINGS.get(r.kind ?? 'earth')!.label), title = (s: Stand) => `${s.code} ${s.name}`.trim();
  const size = (pts: Pt[]) => { if (pts.length === 4) { const [u, v] = [dist(pts[0]!, pts[1]!), dist(pts[1]!, pts[2]!)]; return `${exact(Math.max(u, v))} by ${exact(Math.min(u, v))} ${unit}`; } const b = boxOf(pts), [u, v] = [b[2] - b[0], b[3] - b[1]]; return pts.length > 20 && Math.abs(u - v) < .3 ? `${exact(u)} ${unit} across` : `about ${exact(Math.max(u, v))} by ${exact(Math.min(u, v))} ${unit}`; };
  const ringed = walls.filter((w) => w.pts.length > 3 && dist(w.pts[0]!, w.pts[w.pts.length - 1]!) < 6), within = (p: Pt) => ringed.filter((w) => inRing(w.pts, ...p)), wallName = (w: Wall) => (w.name ? w.name : `the ${low(RAMPARTS.get(w.kind ?? 'stone')!.label)}`), open = new Map(stands.map((s) => [s, fronts(roads, s)]));

  const places = stands.map((s): Place => {
    const says: string[] = [], box = boxOf(s.outline.flat()), ground = Math.max(0, heightAt(relief, ...s.at)), up = s.below ? those(items, 'key').find((k) => k.n === s.code)!.high ?? tens(ground) - 10 : ground, main = s.houses[0];
    if (s.gate) {
      const wall = walls.find((w) => ringSegs(w.pts, false).some((g) => nearestOnSeg(g, ...s.at).d < .2)), b = wall ? boxOf(wall.pts) : box, side = wind(s.at[0] - (b[0] + b[2]) / 2, s.at[1] - (b[1] + b[3]) / 2);
      says.push(`${s.gate.kind === 'arch' ? 'Open gateway' : s.gate.kind === 'portcullis' ? 'Gate with a portcullis' : s.gate.kind === 'secret' ? 'Hidden gate' : 'Gate'} ${exact(s.gate.w)} ${unit} wide${wall ? ` on the ${side} side of ${wallName(wall)}` : ''}${s.houses.length ? `, with ${s.houses.length === 2 ? 'a tower on each side' : and(s.houses.map((h) => a(BUILDINGS.get(h.kind)!.label)))}` : ''}.${open.get(s)!.length ? ` ${cap(and(open.get(s)!.map((f) => named(f.road))))} ${open.get(s)!.length > 1 ? 'run' : 'runs'} through it.` : ''}`);
    } else if (main) {
      const label = BUILDINGS.get(main.kind)!.label, doors = s.houses.flatMap((h) => (h.doors ?? []).map((d) => ({ face: wind(...turned(facing(h, d))), d }))), front = open.get(s)!;
      says.push(`${label}, ${size(main.pts)}${doors.length ? `, its door facing ${and([...new Set(doors.map((d) => d.face))])}${front.length ? ` onto ${and([...new Set(front.map((f) => named(f.road)))])}` : ''}` : ''}.`);
      for (const h of s.houses.slice(1)) says.push(s.below ? `A passage reaches it from the ${way(mid(main.pts), mid(h.pts))}.` : `${h.kind === main.kind ? 'A wing' : cap(a(BUILDINGS.get(h.kind)!.label))}, ${size(h.pts)}, to the ${way(mid(main.pts), mid(h.pts))}.`);
      if (s.below) { const roof = stands.find((q) => q !== s && !q.below && !q.ground && covers(q, s)); says.push(roof ? `${roof.outline.some((r) => [...main.pts, s.at].some((p) => inRing(r, ...p))) ? `Under ${title(roof)}, below its ${way(roof.at, s.at)} side` : `Under the ground, ${way(roof.at, s.at)} of ${title(roof)}`}.` : 'Under the ground.'); }
      const deep = stands.filter((q) => q !== s && q.below && covers(s, q)); if (deep.length) says.push(`Under it: ${and(deep.map(title))}.`);
    } else if (s.ground) says.push(`${groundLabel(s.ground.kind)}, ${size(s.ground.pts)}.${open.get(s)!.length ? ` ${cap(and([...new Set(open.get(s)!.map((f) => `${named(f.road)} meets it on the ${way(s.at, f.at)}`))]))}.` : ''}`);
    else says.push(`${cap(and(syms.filter((q) => q.of === s.code).map((q) => MARKS.get(q.kind)?.label ?? q.kind)) || 'A spot')} on ${low(groundLabel(groundAt(map, ...s.at, laid)))}.`);
    const mine = syms.filter((q) => (s.ground || main) && q.kind !== 'way-out' && (q.of === s.code || s.outline.some((r) => inRing(r, q.x, q.y)))); for (const q of mine) says.push(`${cap(low(MARKS.get(q.kind)?.label ?? q.kind))} ${dist([q.x, q.y], s.at) < 1 ? 'in the middle' : `toward the ${way(s.at, [q.x, q.y])}`}${q.to ? `, to ${q.to}` : ''}.`);
    if (!s.gate && ringed.length) { const w = within(s.at); says.push(w.length ? `Inside ${and(w.map(wallName))}.` : 'Outside the walls.'); }
    if (s.below && up !== tens(ground) - 10) says.push(`Its floor stands ${up} feet up.`); else if (up > 5 && !s.below) says.push(`Its ground stands ${tens(up)} feet up.`);
    if (!s.below) {
      const near = stands.filter((q) => q !== s && !q.below).map((q) => ({ q, ...gap(s.outline, q.outline) })).filter((x) => x.d * per < 150).sort((x, y) => x.d - y.d).slice(0, 4), close = homes.filter((h) => gap(s.outline, [h.pts]).d * per < 60).length;
      const wet = nearWet(s); const told = [...near.map((x) => `${title(x.q)} ${x.d < .5 ? 'right beside it' : say(x.d)} ${x.d < .5 ? 'to the ' : ''}${way(s.at, x.q.at)}`), ...(close ? [`${close === 1 ? 'one home' : `${close} homes`} within 60 feet`] : []), ...(wet ? [wet] : [])]; if (told.length) says.push(`Near it: ${told.join('; ')}.`);
      const seen = stands.filter((q) => sees(q, s)); if (seen.length) says.push(`In plain sight of ${and(seen.map((q) => q.code))}.`); else says.push('No other place overlooks it.');
    }
    return { code: s.code, name: s.name, at: s.at, box, outline: s.outline, says, ...(s.below ? { high: up } : up > 5 ? { high: tens(up) } : {}) };
  });

  // ---- from door to door ----
  const stops: { n: string; at: Pt; door: Pt }[] = [], extra: Pt[][] = [], off = (p: Pt): Pt => (stops.some((t) => dist(t.at, p) < .12) ? off([p[0] + .13, p[1] + .05]) : p);
  for (const s of stands) { const f = open.get(s)!; if (s.ground && !s.houses.length) { if (f.length || stands.some((q) => q.houses.some((h) => (h.doors ?? []).some((d) => beside(s, d))))) { stops.push({ n: s.code, at: s.at, door: s.at }); for (const x of f) if (dist(x.at, s.at) > .1) extra.push([s.at, x.at]); } } }
  for (const s of stands) { if (s.ground && !s.houses.length) continue; const f = open.get(s)![0], yard = s.houses.length ? stands.find((q) => q.ground && !q.houses.length && stops.some((t) => t.n === q.code) && s.houses.some((h) => (h.doors ?? []).some((d) => beside(q, d)))) : undefined, door = s.houses.flatMap((h) => h.doors ?? [])[0] ?? s.at; if (yard) { stops.push({ n: s.code, at: door, door }); extra.push([door, yard.at]); if (f && dist(f.at, door) > .1) extra.push([door, f.at]); } else if (f) stops.push({ n: s.code, at: nearest(f.road.pts, off(f.at)), door: s.gate ? s.at : f.door }); }
  const web = network([...roads.map((r) => r.pts), ...extra], stops, .09, 1.6), all = web.ways.map(({ a: p, b: q, line }): Way => {
    const [s, t] = [p, q].map((c) => stops.find((x) => x.n === c)!) as [(typeof stops)[number], (typeof stops)[number]], full = [...(dist(s.door, line[0]!) > .05 ? [s.door] : []), ...line, ...(dist(t.door, line[line.length - 1]!) > .05 ? [t.door] : [])], long = longOf(full), by = [...new Set(roads.filter((r) => ringSegs(line, false).some((g) => Math.hypot(g[2] - g[0], g[3] - g[1]) > .4 && lineDistance(r.pts, (g[0] + g[2]) / 2, (g[1] + g[3]) / 2) < .05)).map(named))], past = homes.filter((h) => (h.doors ?? []).some((d) => lineDistance(full, ...d) < 4)).length;
    const gates = those(items, 'door').filter((d) => d.of !== p && d.of !== q && lineDistance(full, d.x, d.y) < d.w / 2).length, wide = Math.min(...roads.filter((r) => by.includes(named(r))).map((r) => r.w ?? 1), 9);
    return { a: p, b: q, doors: [null, null], between: [], long: Math.round(long * per * 100) / 100, wide: wide < 9 ? wide * per : 0, line: full, says: `${by.length ? `By ${and(by)}` : 'Across open ground'}, ${say(long)}${past ? `, past ${past === 1 ? 'one home' : `${past} homes`}` : ''}${gates ? `, through ${gates === 1 ? 'a gate' : `${gates} gates`}` : ''}.` };
  }), ways: Way[] = [];
  // A way longer than going by another place's door is no news.
  for (const w of all.sort((p, q) => p.long - q.long)) if (walked({ ways }, w.a, w.b) > w.long * 1.02) ways.push(w);
  for (const s of stands) if (s.below) {
    const roof = stands.find((q) => q !== s && !q.below && !q.ground && covers(q, s)); if (!roof) continue;
    // A passage to a room that lies off to one side is as long as half its outline.
    const under = roof.outline.some((r) => [...s.houses[0]!.pts, s.at].some((p) => inRing(r, ...p))), long = under ? 0 : s.houses.slice(1).reduce((n, h) => n + longOf([...h.pts, h.pts[0]!]) / 2, 0);
    ways.push({ a: roof.code, b: s.code, doors: [null, null], between: [], long: Math.round(long * per * 100) / 100, wide: 0, line: [s.at], says: long ? `By a passage under the ground, ${say(long)}.` : `Straight down from inside ${roof.code}.` });
  }
  const exits: Exit[] = syms.filter((s) => s.to !== undefined).map((s) => ({ from: s.of ?? '', kind: s.kind, to: s.to!, at: [s.x, s.y] }));
  for (const s of stands) { if (s.at[0] < 0 || s.at[1] < 0 || s.at[0] > W || s.at[1] > H) faults.push(`${s.code} stands off the map`); if (!s.below && roads.length && !stops.some((t) => t.n === s.code)) faults.push(`no street comes within 50 feet of ${s.code}'s door`); }
  return { places, ways, exits, loops: web.loops, faults };

  function beside(s: Stand, d: Pt) { return !!s.ground && (inRing(s.ground.pts, ...d) || lineDistance(s.ground.pts, ...d, true) < 1); }
  function nearWet(s: Stand): string | null { if (WET.has(groundAt(map, ...s.at, laid))) return null; for (let r = 1; r * per < 200; r += 1) for (let i = 0; i < 16; i++) { const q: Pt = [s.at[0] + r * Math.sin((i * Math.PI) / 8), s.at[1] - r * Math.cos((i * Math.PI) / 8)]; if (q[0] < 0 || q[1] < 0 || q[0] > W || q[1] > H || !WET.has(groundAt(map, ...q, laid))) continue; const d = gap(s.outline, [[q, [q[0] + .01, q[1]], [q[0], q[1] + .01]]]).d; return `water ${say(d)} ${way(s.at, q)}`; } for (const r of those(items, 'river')) { const q = nearest(r.pts, s.at), d = dist(q, s.at); if (d * per < 200) return `${r.name ?? 'a river'} ${say(d)} ${way(s.at, q)}`; } return null; }
}
const mid = (r: Pt[]): Pt => { const b = boxOf(r); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; };
