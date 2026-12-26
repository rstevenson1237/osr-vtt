// Holds a town to its brief, as brief.ts does a dungeon. The words a brief of a town has:
//   place CODE "what it is" size="50x40" kind="inn, hall" side=inside|outside|below on="yard, beach"     size in feet, either way round; side= of the walls; on= the ground
//   wall "palisade, 10 feet"                          it has a wall of the kind these words name; a cavern's is its rock
//   way A B by=street|down|secret most=                a walk from one's door to the other's, in feet, a way down inside, or a hidden way between two that stand close
//   way A out="B.1"                                    a way off the map from there: its exit is named "B.1", or "B.1 The Wood"
//   must seen="A,B" | unseen= | walk="A,B" least= most= | near="A,B" most= | first="A" from="GATE"     what the first place a stranger comes to is
//   must homes=20 | water="west" | gates=2 | "a sentence"
import { boxOf, dist, inRing, lineDistance, nearestOnSeg, ringSegs } from '../lib/geo';
import type { GameMap, House, Pt } from '../lib/model';
import type { Verdict } from './brief';
import { crowd } from './build';
import { BUILDINGS, groundLabel, RAMPARTS, SOLID, WET } from './catalog';
import { groundAt } from './country';
import type { Line } from './design';
import type { Answer } from './file';
import { those } from './paint';
import { longOf, low, meet, wind, type Reading } from './read';
import { facing, gatesOf, runsOf, thickOf, under } from './town';
import { feetOf, gap, standsOf, viewsOf, walked } from './streets';

const listed = (v: unknown) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
export function holdTown(map: GameMap, r: Reading & { id?: string }, brief: Line | undefined, answers: Answer[]): Verdict {
  const faults = [...r.faults, ...drawn(map)], known: Answer[] = [], stands = standsOf(map), laid = those(map.items, 'ground'), feet = feetOf(map), rings = those(map.items, 'wall').filter((w) => w.pts.length > 3 && dist(w.pts[0]!, w.pts[w.pts.length - 1]!) < 6), homes = those(map.items, 'house').filter((h) => !h.of).length, gates = new Set(those(map.items, 'wall').filter((w) => RAMPARTS.get(w.kind ?? 'stone')?.stops).flatMap((w) => gatesOf(map, w))).size;
  const figures = `${stands.length} places, ${homes} homes, ${gates} gates, ${Math.round(those(map.items, 'road').reduce((n, l) => n + longOf(l.pts), 0) * map.scale.per)} ${map.scale.unit} of street; ${map.land!.size.map((v) => v * map.scale.per).join(' by ')} ${map.scale.unit}`;
  if (!brief) return { faults: [...new Set(faults)], answers, figures };
  const at = (c: string) => stands.find((s) => s.code === c), sees = viewsOf(map, stands), say = (must: string, met: boolean, answer: string) => { known.push({ must, answer, met }); if (!met) faults.push(`must ${must}: ${answer}`); };
  const square = String(brief.props.square ?? ''); if (square && parseFloat(square) !== map.scale.per) faults.push(`a square should be ${square}`);
  for (const l of brief.children) {
    const [a, b] = l.args.map(String) as [string, string | undefined], p = l.props;
    if (l.name === 'place') {
      const s = at(a); if (!s) { faults.push(`${a} is not on the map`); continue; }
      const want = /^([\d.]+)x([\d.]+)$/.exec(String(p.size ?? '')); if (want && !s.gate) { const ask = [+want[1]!, +want[2]!].sort((x, y) => x - y), fits = (is: number[]) => ask.every((v, i) => Math.abs(v - is[i]!) <= Math.max(5, v * .12)), all = sidesOf(s).map((v) => v * feet), main = s.houses.length > 1 && !s.gate ? sidesOf({ ...s, outline: [s.houses[0]!.pts] }).map((v) => v * feet) : all, is = fits(main) ? main : all; if (!fits(is)) faults.push(`${a} should be ${p.size}, and is ${Math.round(is[1]!)}x${Math.round(is[0]!)}`); }
      const kinds = [...s.houses.map((h) => h.kind), ...(s.ground ? [s.ground.kind] : []), ...(s.gate ? ['gate'] : [])]; if (p.kind && !listed(p.kind).some((k) => kinds.includes(k))) faults.push(`${a} should be ${listed(p.kind).join(' or ')}, and is ${kinds.join(' and ') || 'only a mark'}`);
      if (p.side === 'below' ? !s.below : p.side && !s.gate && rings.some((w) => inRing(w.pts, ...s.at)) !== (p.side === 'inside')) faults.push(`${a} should stand ${p.side === 'below' ? 'below another place' : `${p.side} the walls`}`);
      if (p.on) { const on = groundAt(map, ...s.at, laid); if (!listed(p.on).includes(on)) faults.push(`${a} should stand on ${listed(p.on).join(' or ')}, and stands on ${on}`); }
    } else if (l.name === 'way') {
      if (p.out !== undefined) { if (!r.exits.some((e) => e.from === a && (e.to === String(p.out) || e.to.startsWith(`${p.out} `)))) faults.push(`${a} should lead off the map to ${p.out}`); continue; }
      if (!b) continue; const d = walked(r, a, b);
      if (p.by === 'down') { if (!(at(a)?.below || at(b)?.below) || !r.ways.some((w) => [w.a, w.b].sort().join() === [a, b].sort().join())) faults.push(`${b} should lie under ${a}`); }
      else if (p.by === 'secret') { const [s, t] = [at(a), at(b)], off = s && t ? gap(s.outline, t.outline).d * feet : Infinity, most = +String(p.most ?? 100); if (off > most) faults.push(`${a} and ${b} should be within ${most} feet of each other, for a hidden way, and are ${Math.round(off)}`); }
      else if (d === Infinity) faults.push(`no street joins ${a} and ${b}`); else if (p.most && d * (feet / map.scale.per) > +String(p.most)) faults.push(`the walk from ${a} to ${b} should be at most ${p.most} feet, and is ${Math.round(d * (feet / map.scale.per))}`);
    } else if (l.name === 'wall') {
      const kinds = new Set(those(map.items, 'wall').map((w) => w.kind ?? 'stone')), named = [...RAMPARTS].filter(([id, w]) => new RegExp(`\\b(${id}|${low(w.label)})\\b`, 'i').test(a)).map(([id]) => id);
      if (/\bcavern\b/i.test(a) ? !laid.some((g) => g.kind === 'cavern') : !(named.length ? named.some((k) => kinds.has(k)) : kinds.size)) faults.push(`it should have a wall: ${a}`);
    } else if (l.name === 'must') {
      if (l.args.length) { const got = answers.find((x) => x.must === a); say(a, !!got?.answer, got?.answer ?? 'no answer says how the map meets this'); continue; }
      const pair = (k: string) => { const [x, y] = listed(p[k]), [s, t] = [at(x ?? ''), at(y ?? '')]; if (!s || !t) { faults.push(`a must names ${s ? y : x}, which is not on the map`); return null; } return [s, t] as const; }, held = (v: number) => v >= Number(p.least ?? 0) && v <= Number(p.most ?? Infinity), range = `${p.least !== undefined ? `at least ${p.least}` : ''}${p.most !== undefined ? ` at most ${p.most}` : ''}`.trim();
      for (const k of ['seen', 'unseen']) if (p[k] !== undefined) { const w = pair(k); if (!w) continue; const s = sees(w[0], w[1]); say(`${k === 'seen' ? 'show' : 'hide'} ${w[1].code} from ${w[0].code}`, s === (k === 'seen'), s ? 'nothing stands between them' : 'roofs, walls or rock stand between them'); }
      if (p.walk !== undefined) { const w = pair('walk'); if (w) { const d = walked(r, w[0].code, w[1].code) * (feet / map.scale.per); say(`have ${range} feet to walk from ${w[0].code} to ${w[1].code}`, d < Infinity && held(d), d < Infinity ? `it is ${Math.round(d)}` : 'no street joins them'); } }
      if (p.near !== undefined) { const w = pair('near'); if (w) { const d = gap(w[0].outline, w[1].outline).d * feet; say(`keep ${w[0].code} within ${p.most} feet of ${w[1].code}`, held(d), `they are ${Math.round(d)} apart`); } }
      if (p.first !== undefined) { const from = String(p.from), all = stands.filter((s) => s.code !== from && !s.below).map((s) => ({ c: s.code, d: walked(r, from, s.code) })).sort((x, y) => x.d - y.d)[0]; say(`bring a stranger from ${from} to ${p.first} first`, all?.c === String(p.first), `${all?.c ?? 'nothing'} is the nearest by street`); }
      if (p.homes !== undefined) say(`have ${p.homes} homes or more`, homes >= +String(p.homes), `it has ${homes}`);
      if (p.gates !== undefined) say(`have ${p.gates} gates`, gates === +String(p.gates), `it has ${gates}`);
      if (p.water !== undefined) { const [w, h] = map.land!.size; let n = 0, x = 0, y = 0; for (let i = .5; i < w; i++) for (let j = .5; j < h; j++) if (WET.has(groundAt(map, i, j, laid))) { n++; x += i; y += j; } const is = n ? wind(x / n - w / 2, y / n - h / 2) : ''; say(`have its water to the ${p.water}`, is === String(p.water), n ? `it lies to the ${is}` : 'it has no water'); }
    }
  }
  const told = new Set(brief.children.filter((l) => l.name === 'place').map((l) => String(l.args[0]))); for (const s of stands) if (!told.has(s.code)) faults.push(`${s.code} is on the map and not in the brief`);
  const id = String(brief.args[0] ?? ''); if (id && r.id && id !== r.id) faults.push(`the brief is for ${id}`);
  return { faults: [...new Set(faults)], answers: known, figures };
}
/** The two sides of a place, shorter first, in squares: of all its roofs together, or of its ground. */
function sidesOf(s: ReturnType<typeof standsOf>[number]): [number, number] {
  const one = s.gate ? s.houses.map((h) => h.pts) : s.outline, r = one[0]; if (r && one.length === 1 && r.length === 4) return [dist(r[0]!, r[1]!), dist(r[1]!, r[2]!)].sort((x, y) => x - y) as [number, number];
  // Several roofs are measured square to the first.
  const pts = (one.length ? one : s.outline).flat(), first = one[0] ?? s.outline[0]!, turn = first.length === 4 ? Math.atan2(first[1]![1] - first[0]![1], first[1]![0] - first[0]![0]) : 0, b = boxOf(pts.map(([x, y]): Pt => [x * Math.cos(turn) + y * Math.sin(turn), y * Math.cos(turn) - x * Math.sin(turn)])); return [b[2] - b[0], b[3] - b[1]].sort((x, y) => x - y) as [number, number];
}

/** What is wrong with a town whatever it was meant to be. */
function drawn(map: GameMap): string[] {
  const out: string[] = [], houses = those(map.items, 'house').filter((h) => !under(h)), laid = those(map.items, 'ground'), roads = those(map.items, 'road'), walls = those(map.items, 'wall'), [W, H] = map.land!.size, spot = (p: Pt) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`, mid = (h: House): Pt => { const b = boxOf(h.pts); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; }, called = (h: House & { of?: string }) => h.of ?? `the ${low(BUILDINGS.get(h.kind)!.label)} at ${spot(mid(h))}`, tight = (r: Pt[]): Pt[] => { const m = r.reduce<Pt>((n, p) => [n[0] + p[0] / r.length, n[1] + p[1] / r.length], [0, 0]); return r.map(([x, y]) => { const d = dist([x, y], m) || 1, f = Math.max(0, d - .12) / d; return [m[0] + (x - m[0]) * f, m[1] + (y - m[1]) * f]; }); };
  houses.forEach((h: House & { of?: string }, i) => {
    houses.slice(0, i).forEach((q: House & { of?: string }) => { if (!(h.of && h.of === q.of) && crowd(tight(h.pts), tight(q.pts))) out.push(`${called(h)} and ${called(q)} stand on each other`); });
    const pass = ['gatehouse', 'tower', 'keep', 'ruin'].includes(h.kind), body = tight(h.pts); if (!pass) for (const r of roads) if (r.pts.some((p) => inRing(body, ...p)) || ringSegs(r.pts, false).some((s) => ringSegs(body).some((t) => meet(s, t)))) out.push(`${r.name ?? 'a street'} runs through ${called(h)}`);
    if (!pass) for (const w of walls) if (runsOf(map, w).some((run) => run.some((p) => inRing(body, ...p)) || ringSegs(run, false).some((s) => ringSegs(body).some((t) => meet(s, t))))) out.push(`${called(h)} stands across ${w.name ?? 'a wall'}`);
    if (h.kind !== 'cut-rooms') for (const p of body) { const g = groundAt(map, ...p, laid); if (g === SOLID || (WET.has(g) && h.kind !== 'boathouse')) { out.push(`${called(h)} stands in ${low(groundLabel(g))}`); break; } }
    if (h.pts.some(([x, y]) => x < 0 || y < 0 || x > W || y > H)) out.push(`${called(h)} runs off the map`);
    for (const d of h.doors ?? []) { const t = (facing(h, d) * Math.PI) / 180, clear: Pt = [d[0] + Math.sin(t) * .35, d[1] - Math.cos(t) * .35], b = houses.find((q) => q !== h && inRing(q.pts, ...clear)) , g = groundAt(map, ...clear, laid); if (b || g === SOLID || walls.some((w) => runsOf(map, w).some((run) => lineDistance(run, ...clear) < thickOf(map, w) / 2))) out.push(`the door of ${called(h)} opens onto ${b ? called(b) : g === SOLID ? 'solid rock' : 'a wall'}`); }
  });
  for (const w of walls) for (const run of runsOf(map, w)) if (['stone', 'inner', 'palisade'].includes(w.kind ?? 'stone')) for (const r of roads) for (const s of ringSegs(run, false)) for (const t of ringSegs(r.pts, false)) { const m = meet(s, t); if (m && !houses.some((h) => inRing(h.pts, ...m))) out.push(`${r.name ?? 'a street'} meets ${w.name ?? 'a wall'} at ${spot(m)}, where it has no gate`); }
  for (const r of roads) for (const s of ringSegs(r.pts, false)) { const p: Pt = [(s[0] + s[2]) / 2, (s[1] + s[3]) / 2], g = groundAt(map, ...p, laid); if (g === SOLID || (WET.has(g) && !['boards', 'bridge'].includes(r.kind ?? ''))) { out.push(`${r.name ?? 'a street'} runs through ${low(groundLabel(g))} at ${spot(p)}`); break; } }
  for (const d of those(map.items, 'door')) if (!walls.some((w) => gatesOf(map, w).includes(d)) && !houses.some((h) => ringSegs(h.pts).some((s) => nearestOnSeg(s, d.x, d.y).d < .2))) out.push(`the gate at ${spot([d.x, d.y])} stands in no wall`);
  return out;
}
