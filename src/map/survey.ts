// Reads open country off its drawing: the ground each place stands on, what is near it and in sight of it, and the roads
// between places. Like read.ts for dungeons, it says only what is measured from what is drawn.
import { boxOf, clipped, dist, inRing, lineDistance, nearestOnSeg, rect, ringSegs, type Seg } from '../lib/geo';
import type { GameMap, Key, Line, Pt } from '../lib/model';
import { MARKS, TERRAIN, WET } from './catalog';
import { groundAt } from './country';
import { those } from './paint';
import { and, cap, longOf, low, meet, stretch, wind, type Exit, type Place, type Reading, type Way } from './read';
import { heightAt, reliefOf } from './relief';

const FEET: Record<string, number> = { feet: 1, yards: 3, miles: 5280 }, EYE = 6, TREES = 50;
export const feetPer = (map: GameMap) => map.scale.per * (FEET[map.scale.unit] ?? 1);
const label = (kind: string) => TERRAIN.get(kind)?.label ?? kind;
/** A distance as people say it: feet, then yards, then miles. */
export function far(map: GameMap, squares: number): string {
  const f = squares * feetPer(map); if (f < 300) return `${Math.max(5, Math.round(f / 5) * 5)} feet`; if (f < 2600) return `${Math.round(f / 150) * 50} yards`;
  const m = f / 5280, v = m < 3 ? Math.round(m * 4) / 4 : m < 10 ? Math.round(m * 2) / 2 : Math.round(m); return `${v} mile${v === 1 ? '' : 's'}`;
}
/** The regions, each the key its border belongs to. */
export const regionsOf = (map: GameMap) => those(map.items, 'border').flatMap((b) => { const key = those(map.items, 'key').find((k) => k.n === b.of); return key ? [{ code: key.n, key, pts: b.pts }] : []; });
/** The ground between two points, in the order it is crossed. */
export function crossed(map: GameMap, line: Pt[]): string[] {
  const all = longOf(line), laid = those(map.items, 'ground'), out: string[] = [], runs: [string, number][] = [];
  for (let s = 0; s <= all; s += .1) { const [x, y] = stretch(line, s, s)[0]!, kind = groundAt(map, x, y, laid), last = runs[runs.length - 1]; if (last?.[0] === kind) last[1] += .1; else runs.push([kind, .1]); }
  for (const [kind, l] of runs) if (l > .25 || runs.length === 1) if (out[out.length - 1] !== kind) out.push(kind);
  return out;
}
/** Whether somebody at one place can see another, over hills and through no trees. They may walk three hundred yards for the view. */
export function inSight(map: GameMap, a: Pt, b: Pt): boolean {
  const ways = [[0, -1], [1, 0], [0, 1], [-1, 0], [.7, -.7], [.7, .7], [-.7, .7], [-.7, -.7]] as const;
  return clearLine(map, a, b) || [300, 600, 900].some((f) => ways.some(([dx, dy]) => { const p: Pt = [a[0] + (dx * f) / feetPer(map), a[1] + (dy * f) / feetPer(map)]; return !WET.has(groundAt(map, ...p)) && clearLine(map, p, b); }));
}
function clearLine(map: GameMap, a: Pt, b: Pt): boolean {
  const g = reliefOf(map), laid = those(map.items, 'ground'), d = dist(a, b), n = Math.max(2, Math.ceil(d / .15)), h0 = Math.max(0, heightAt(g, ...a)) + EYE, h1 = Math.max(0, heightAt(g, ...b)) + EYE, per = feetPer(map);
  for (let i = 1; i < n; i++) {
    const f = i / n, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, near = Math.min(f, 1 - f) * d * per;
    // Trees are cleared for a bowshot round wherever people stand and look.
    const top = Math.max(0, heightAt(g, x, y)) + (near > 200 && TERRAIN.get(groundAt(map, x, y, laid))?.trees ? TREES : 0); if (top > h0 + (h1 - h0) * f) return false;
  }
  return true;
}

export function survey(map: GameMap): Reading {
  const { items } = map, regions = regionsOf(map), keys = those(items, 'key'), sites = keys.filter((k) => !regions.some((r) => r.key === k)), relief = reliefOf(map), laid = those(items, 'ground'), per = feetPer(map), [W, H] = map.land!.size, faults: string[] = [];
  const height = (p: Pt) => heightAt(relief, ...p), feet = (v: number) => `${Math.round(v / 10) * 10} feet`, at = (p: Pt) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`, of = (k: Key) => regions.find((r) => inRing(r.pts, k.x, k.y))?.code;
  const rivers = those(items, 'river'), roads = those(items, 'road'), syms = those(items, 'symbol'), toward = (p: Pt, q: Pt) => `${far(map, dist(p, q))} ${wind(q[0] - p[0], q[1] - p[1])}`;
  const nearest = (line: Pt[], p: Pt, closed = false): Pt => ringSegs(line, closed).reduce((m, s) => { const n = nearestOnSeg(s, ...p); return n.d < m.d ? n : m; }, { p: line[0]!, d: Infinity }).p;
  const visible = new Map(sites.map((k) => [k.n, sites.filter((q) => q !== k && dist([k.x, k.y], [q.x, q.y]) * per < 8 * 5280 && inSight(map, [k.x, k.y], [q.x, q.y])).map((q) => q.n)]));

  const places = keys.map((k): Place => {
    const region = regions.find((r) => r.key === k), p: Pt = [k.x, k.y], says: string[] = [];
    if (region) {
      const box = boxOf(region.pts), many = new Map<string, number>(), hs: number[] = []; let n = 0;
      for (let x = box[0] + .125; x < box[2]; x += .25) for (let y = box[1] + .125; y < box[3]; y += .25) if (inRing(region.pts, x, y)) { const g = groundAt(map, x, y, laid); many.set(g, (many.get(g) ?? 0) + 1); hs.push(height([x, y])); n++; }
      says.push(`${far(map, box[2] - box[0])} east to west and ${far(map, box[3] - box[1])} north to south. ${cap(and([...many].sort((a, b) => b[1] - a[1]).filter(([, v]) => v / n > .03).map(([g, v]) => `${low(label(g))} ${Math.round((v / n) * 100)}%`)))}.`);
      const most = Math.max(0, ...hs); if (most > 20) says.push(`Its highest ground is ${feet(most)} up.`);
      const beside = regions.filter((r) => r !== region && r.pts.some((q) => lineDistance(region.pts, ...q, true) < .3)); if (beside.length) says.push(`Borders ${and(beside.map((r) => `${r.code} ${r.key.name}`.trim()))}.`);
      const held = [...rivers, ...roads].filter((l) => l.name && l.pts.some((q) => inRing(region.pts, ...q))); if (held.length) says.push(`Crossed by ${and([...new Set(held.map((l) => l.name!))])}.`);
      return { code: k.n, name: k.name, at: p, box, outline: [region.pts], says, high: Math.max(0, Math.round(height(p) / 10) * 10) };
    }
    const g = groundAt(map, ...p, laid), h = WET.has(g) && WET.has(map.land!.base) ? 0 : height(p), d = .25, dx = (height([p[0] + d, p[1]]) - height([p[0] - d, p[1]])) / (2 * d * per), dy = (height([p[0], p[1] + d]) - height([p[0], p[1] - d])) / (2 * d * per), slope = Math.hypot(dx, dy), here = of(k);
    says.push(`${label(g)}${h > 15 ? `, ${feet(h)} above the ${WET.has(map.land!.base) ? 'sea' : 'lowest ground'}` : ''}${slope > .03 ? `, ${slope > .4 ? 'very steep' : slope > .15 ? 'steep' : 'sloping'}, falling to the ${wind(-dx, -dy)}` : h > 15 ? ', nearly level' : ''}.${here ? ` In ${here}.` : ''}`);
    const mark = syms.filter((s) => s.of === k.n && s.kind !== 'landmark').map((s) => low(MARKS.get(s.kind)?.label ?? s.kind)); if (mark.length) says.push(`${cap(and(mark))} here.`);
    // What is close, nearest first: other ground, water, roads and places.
    const about: { d: number; say: string }[] = [], add = (q: Pt, what: string) => { const l = dist(p, q); if (l > .08) about.push({ d: l, say: `${what} ${toward(p, q)}` }); };
    for (const l of [...rivers, ...roads]) { const q = nearest(l.pts, p), l0 = dist(p, q), what = l.name ?? (l.t === 'river' ? 'a river' : 'a road'); if (l0 <= .08) says.push(`${cap(what)} runs through it.`); else if (l0 < 4) add(q, what); }
    const ring = new Map<string, Pt>(); for (let r = .15; r < 4; r += .15) for (let i = 0; i < 24; i++) { const q: Pt = [p[0] + r * Math.sin((i * Math.PI) / 12), p[1] - r * Math.cos((i * Math.PI) / 12)]; if (q[0] < 0 || q[1] < 0 || q[0] > W || q[1] > H) continue; const o = groundAt(map, ...q, laid); if (o !== g && !ring.has(o)) ring.set(o, q); }
    for (const [o, q] of [...ring].slice(0, 3)) add(q, low(label(o)));
    for (const q of sites) if (q !== k) add([q.x, q.y], `${q.n} ${q.name}`.trim());
    for (const t of those(items, 'text')) add([t.x, t.y], t.text);
    if (about.length) says.push(`Near it: ${about.sort((a, b) => a.d - b.d).slice(0, 6).map((x) => x.say).join('; ')}.`);
    const see = visible.get(k.n)!; if (see.length) says.push(`In plain sight from here: ${and(see)}.`);
    return { code: k.n, name: k.name, at: p, box: [p[0] - .3, p[1] - .3, p[0] + .3, p[1] + .3], outline: [rect([p[0] - .3, p[1] - .3], [p[0] + .3, p[1] + .3])], says, high: Math.round(h / 10) * 10 };
  });

  // ---- the roads, as points joined where one meets another ----
  const NEAR = .3, spots: Pt[] = [], joins: Map<number, { to: number; d: number }>[] = [], spot = (p: Pt) => { let n = spots.findIndex((q) => dist(p, q) < .06); if (n < 0) { n = spots.push(p) - 1; joins.push(new Map()); } return n; }, join = (a: number, b: number) => { if (a === b) return; const d = dist(spots[a]!, spots[b]!); joins[a]!.set(b, { to: b, d }); joins[b]!.set(a, { to: a, d }); };
  const legs = roads.map((r) => { const cuts: Pt[] = [...sites.map((k): Pt => [k.x, k.y]), ...roads.filter((o) => o !== r).flatMap((o) => [o.pts[0]!, o.pts[o.pts.length - 1]!])].filter((q) => lineDistance(r.pts, ...q) < NEAR).map((q) => nearest(r.pts, q)); for (const o of roads) if (o !== r) for (const s of ringSegs(r.pts, false)) for (const t of ringSegs(o.pts, false)) { const m = meet(s, t); if (m) cuts.push(m); } return ringSegs(r.pts, false).flatMap((s) => { const on = cuts.filter((q) => nearestOnSeg(s, ...q).d < .01).sort((a, b) => dist([s[0], s[1]], a) - dist([s[0], s[1]], b)), l: Pt[] = [[s[0], s[1]], ...on, [s[2], s[3]]]; return l.slice(1).map((q, i): Seg => [...l[i]!, ...q]); }); });
  for (const s of legs.flat()) join(spot([s[0], s[1]]), spot([s[2], s[3]]));
  for (const r of roads) for (const e of [r.pts[0]!, r.pts[r.pts.length - 1]!]) for (const o of roads) if (o !== r && lineDistance(o.pts, ...e) < NEAR) join(spot(e), spot(nearest(o.pts, e)));
  const door = new Map(sites.map((k) => [k.n, spots.map((q, i) => ({ i, d: dist(q, [k.x, k.y]) })).filter((x) => x.d < NEAR).sort((a, b) => a.d - b.d).map((x) => x.i)])), whose = new Map([...door].flatMap(([c, l]) => l.map((i) => [i, c] as const)));
  const ways: Way[] = [];
  for (const k of sites) {
    const d = new Map<number, number>(), from = new Map<number, number>(), open = new Set(door.get(k.n)!); for (const i of open) d.set(i, 0);
    while (open.size) { const i = [...open].reduce((a, b) => (d.get(b)! < d.get(a)! ? b : a)); open.delete(i); if (whose.has(i) && whose.get(i) !== k.n) continue; for (const j of joins[i]!.values()) if (d.get(i)! + j.d < (d.get(j.to) ?? Infinity)) { d.set(j.to, d.get(i)! + j.d); from.set(j.to, i); open.add(j.to); } }
    for (const q of sites.slice(sites.indexOf(k) + 1)) {
      const end = door.get(q.n)!.filter((i) => d.has(i)).sort((a, b) => d.get(a)! - d.get(b)!)[0]; if (end === undefined) continue;
      const line: Pt[] = [spots[end]!]; for (let i = end; from.has(i);) { i = from.get(i)!; line.unshift(spots[i]!); } if (line.length < 2) continue;
      const long = longOf(line) + dist([k.x, k.y], line[0]!) + dist(line[line.length - 1]!, [q.x, q.y]), over = crossed(map, line), fords = rivers.flatMap((r) => ringSegs(r.pts, false).flatMap((s) => ringSegs(line, false).flatMap((t) => { const m = meet(s, t); return m ? [{ m, r }] : []; })));
      const how = fords.map(({ m, r }) => `${syms.some((s) => s.kind === 'bridge' && dist([s.x, s.y], m) < .5) ? 'a bridge over' : 'a ford of'} ${r.name ?? 'a river'}`), h = line.map(height), climb = Math.max(...h) - Math.min(...h);
      ways.push({ a: k.n, b: q.n, doors: [null, null], between: [], long: Math.round(long * map.scale.per * 100) / 100, wide: 0, line, says: `Road, ${far(map, long)} long, where a straight line is ${far(map, dist([k.x, k.y], [q.x, q.y]))}. Over ${and(over.map((g) => low(label(g))))}.${how.length ? ` ${cap(and([...new Set(how)]))} on the way.` : ''}${climb > 60 ? ` It climbs and falls through ${feet(climb)}.` : ''}` });
    }
  }
  const exits: Exit[] = syms.filter((s) => s.to !== undefined).map((s) => ({ from: s.of ?? '', kind: s.kind, to: s.to!, at: [s.x, s.y] }));

  // ---- what no country does ----
  for (const r of rivers) { let low_ = Infinity, up = 0; const l = longOf(r.pts); for (let s = 0; s <= l; s += .25) { const p = stretch(r.pts, s, s)[0]!, h = Math.max(0, height(p)); if (h < low_) low_ = h; else if (h - low_ > up) up = h - low_; } if (up > 60) faults.push(`${r.name ?? `the river from ${at(r.pts[0]!)}`} runs ${feet(up)} uphill`); const end = r.pts[r.pts.length - 1]!; if (!WET.has(groundAt(map, ...end, laid)) && !rivers.some((o) => o !== r && lineDistance(o.pts, ...end) < .3) && end[0] > .3 && end[1] > .3 && end[0] < W - .3 && end[1] < H - .3 && !['marsh', 'swamp'].includes(groundAt(map, ...end, laid))) faults.push(`${r.name ?? 'the river'} ends on dry land at ${at(end)}`); }
  for (const r of roads) { const wet = wade(r); if (wet) faults.push(`${r.name ?? 'the road'} runs through water at ${at(wet)}`); }
  for (const k of sites) { const home = regions.find((r) => k.n.startsWith(`${r.code}.`)); if (home && !inRing(home.pts, k.x, k.y)) faults.push(`${k.n} stands outside ${home.code}`); if (k.x < 0 || k.y < 0 || k.x > W || k.y > H) faults.push(`${k.n} stands off the map`); }
  regions.forEach((r, i) => regions.slice(0, i).forEach((q) => { const o = clipped(r.pts, [q.pts]).reduce((n, p) => n + Math.abs(p.reduce((m, a, j) => { const b = p[(j + 1) % p.length]!; return m + (a[0] * b[1] - b[0] * a[1]) / 2; }, 0)), 0); if (o > .4) faults.push(`${q.code} and ${r.code} lie over each other`); }));
  return { places, ways, exits, loops: 0, faults };
  function wade(r: Line): Pt | null { const l = longOf(r.pts); for (let s = 0; s <= l; s += .15) { const p = stretch(r.pts, s, s)[0]!; if (WET.has(groundAt(map, ...p, laid)) && !syms.some((q) => ['bridge', 'ford'].includes(q.kind) && dist([q.x, q.y], p) < 1)) return p; } return null; }
}
