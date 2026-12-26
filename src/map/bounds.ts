// Holds a map of open country to its brief, as brief.ts does a dungeon. The words a brief of country has:
//   region CODE "Name" { ground KIND least= most= }       the share of its dry land, in hundredths; KIND may be several, "forest, jungle"
//   place CODE "Name" in=REGION on="ground, ground" mark=KIND least=, most= (feet up)
//   way A B by="road" | "open" | "water"                  two places or two regions: a road between them, a shared edge, or water to go by
//   way A out="..."                                       a mark there leads off the map
//   must seen="A,B" | unseen= | apart="A,B" least= most= | near="A,B" most= | walk="A,B" least= most= | "a sentence"
import { boxOf, dist, inRing, lineDistance } from '../lib/geo';
import type { GameMap, Pt } from '../lib/model';
import type { Verdict } from './brief';
import { TERRAIN, WET } from './catalog';
import { groundAt } from './country';
import type { Line } from './design';
import type { Answer } from './file';
import { those } from './paint';
import type { Reading } from './read';
import { heightAt, reliefOf } from './relief';
import { far, inSight, regionsOf } from './survey';

const listed = (v: unknown) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export function holdLand(map: GameMap, r: Reading & { id?: string }, brief: Line | undefined, answers: Answer[]): Verdict {
  const faults = [...r.faults], known: Answer[] = [], laid = those(map.items, 'ground'), regions = regionsOf(map), sites = r.places.filter((p) => !regions.some((q) => q.code === p.code)), per = map.scale.per;
  if (!brief) return { faults, answers, figures: figures() };
  const place = (c: string) => r.places.find((p) => p.code === c), region = (c: string) => regions.find((q) => q.code === c), say = (must: string, met: boolean, answer: string) => { known.push({ must, answer, met }); if (!met) faults.push(`must ${must}: ${answer}`); };
  const square = String(brief.props.square ?? ''); if (square && parseFloat(square) !== per) faults.push(`a square should be ${square}`);
  const land = String(brief.props.land ?? ''); if (land && land !== map.land!.size.join('x')) faults.push(`the map should be ${land} squares, and is ${map.land!.size.join('x')}`);
  for (const l of brief.children) {
    const [a, b] = l.args.map(String) as [string, string | undefined], p = l.props;
    if (l.name === 'region') {
      const it = region(a); if (!it) { faults.push(`region ${a} is not on the map`); continue; }
      const share = shares(it.pts); for (const g of l.children) if (g.name === 'ground') { const kinds = listed(g.args[0]), odd = kinds.find((k) => !TERRAIN.has(k)); if (odd) faults.push(`the brief asks ${a} for "${odd}", which is no ground`); const n = Math.round(kinds.reduce((m, k) => m + (share.get(k) ?? 0), 0) * 100); if (n < Number(g.props.least ?? 0) || n > Number(g.props.most ?? 100)) faults.push(`${a} should be ${g.props.least !== undefined ? `at least ${g.props.least}%` : ''}${g.props.most !== undefined ? ` at most ${g.props.most}%` : ''} ${kinds.join(' or ')}, and is ${n}%`); }
    } else if (l.name === 'place') {
      const it = place(a); if (!it) { faults.push(`${a} is not on the map`); continue; }
      const [x, y] = it.at, on = groundAt(map, x, y, laid), high = Math.max(0, heightAt(reliefOf(map), x, y)); if (p.in && !(region(String(p.in)) && inRing(region(String(p.in))!.pts, x, y))) faults.push(`${a} should stand in ${p.in}`);
      if (p.on && !listed(p.on).includes(on)) faults.push(`${a} should stand on ${listed(p.on).join(' or ')}, and stands on ${on}`); if (p.least !== undefined && high < +String(p.least)) faults.push(`${a} should stand ${p.least} feet up or more, and stands at ${Math.round(high)}`); if (p.most !== undefined && high > +String(p.most)) faults.push(`${a} should stand ${p.most} feet up or less, and stands at ${Math.round(high)}`);
      if (p.mark && !those(map.items, 'symbol').some((s) => s.of === a && s.kind === p.mark)) faults.push(`${a} should be marked with a ${p.mark}`);
    } else if (l.name === 'way') {
      if (p.out !== undefined) { if (!r.exits.some((e) => e.from === a && e.to === String(p.out))) faults.push(`${a} should lead off the map to ${p.out}`); continue; }
      if (!b) continue; const [q, s] = [region(a), region(b)], by = String(p.by ?? 'open');
      if (by === 'road') { if (!(q && s ? those(map.items, 'road').some((o) => o.pts.some((t) => inRing(q.pts, ...t)) && o.pts.some((t) => inRing(s.pts, ...t))) : r.ways.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a) || q || s) || walked(r, a, b) < Infinity)) faults.push(`a road should join ${a} and ${b}`); }
      else if (by === 'water') { const from = spots(a, q?.pts), to = spots(b, s?.pts); if (!from.some((u) => to.some((v) => dist(u, v) < 2))) faults.push(`water should lead from ${a} to ${b}`); }
      else if (q && s && !q.pts.some((t) => lineDistance(s.pts, ...t, true) < .3)) faults.push(`${a} and ${b} should share an edge`);
    } else if (l.name === 'must') {
      if (l.args.length) { const got = answers.find((x) => x.must === a); say(a, !!got?.answer, got?.answer ?? 'no answer says how the map meets this'); continue; }
      const two = (k: string) => listed(p[k]).map((c) => ({ c, at: place(c)?.at })), missing = (l2: { c: string; at?: Pt }[]) => { const m = l2.find((x) => !x.at); if (m) faults.push(`a must names ${m.c}, which is not on the map`); return !!m; }, range = `${p.least !== undefined ? `at least ${p.least}` : ''}${p.most !== undefined ? ` at most ${p.most}` : ''}`.trim(), held = (v: number) => v >= Number(p.least ?? 0) && v <= Number(p.most ?? Infinity);
      for (const k of ['seen', 'unseen']) if (p[k] !== undefined) { const w = two(k); if (missing(w)) continue; const sees = inSight(map, w[0]!.at!, w[1]!.at!); say(`${k === 'seen' ? 'show' : 'hide'} ${w[1]!.c} from ${w[0]!.c}`, sees === (k === 'seen'), sees ? 'nothing stands between them' : 'the ground or trees stand between them'); }
      for (const k of ['apart', 'near']) if (p[k] !== undefined) { const w = two(k); if (missing(w)) continue; const d = dist(w[0]!.at!, w[1]!.at!); say(`keep ${w[0]!.c} and ${w[1]!.c} ${range} ${map.scale.unit} apart`, held(d * per), `they are ${far(map, d)} apart`); }
      if (p.walk !== undefined) { const w = two('walk'); if (missing(w)) continue; const d = walked(r, w[0]!.c, w[1]!.c); say(`have ${range} ${map.scale.unit} of road from ${w[0]!.c} to ${w[1]!.c}`, d < Infinity && held(d), d < Infinity ? `it is ${far(map, d / per)}` : 'no road joins them'); }
    }
  }
  const told = new Set(brief.children.filter((l) => ['place', 'region'].includes(l.name)).map((l) => String(l.args[0]))); for (const p of r.places) if (!told.has(p.code)) faults.push(`${p.code} is on the map and not in the brief`);
  const id = String(brief.args[0] ?? ''); if (id && r.id && id !== r.id) faults.push(`the brief is for ${id}`);
  return { faults: [...new Set(faults)], answers: known, figures: figures() };

  function shares(ring: Pt[]) { const b = boxOf(ring), out = new Map<string, number>(); let n = 0; for (let x = b[0] + .125; x < b[2]; x += .25) for (let y = b[1] + .125; y < b[3]; y += .25) if (inRing(ring, x, y)) { const g = groundAt(map, x, y, laid); if (WET.has(g)) continue; out.set(g, (out.get(g) ?? 0) + 1); n++; } return new Map([...out].map(([k, v]) => [k, v / n])); }
  /** Where a boat can lie: water near a place, or anywhere in a region. */
  function spots(c: string, ring?: Pt[]): Pt[] { const at = place(c)?.at, b = ring ? boxOf(ring) : at ? [at[0] - .6, at[1] - .6, at[0] + .6, at[1] + .6] as const : null, out: Pt[] = []; if (b) for (let x = b[0]; x <= b[2]; x += .3) for (let y = b[1]; y <= b[3]; y += .3) if (WET.has(groundAt(map, x, y, laid)) && (!ring || inRing(ring, x, y))) out.push([x, y]); return out; }
  function figures() { const dry = new Map<string, number>(), [w, h] = map.land!.size, by = Math.max(.25, Math.max(w, h) / 160); let n = 0; for (let x = by / 2; x < w; x += by) for (let y = by / 2; y < h; y += by) { const g = groundAt(map, x, y, laid); dry.set(g, (dry.get(g) ?? 0) + 1); n++; } const top = Math.max(0, ...reliefOf(map).v); return `${regions.length} regions, ${sites.length} places, ${r.ways.length} ways by road; ${w * per} by ${h * per} ${map.scale.unit}, up to ${Math.round(top / 10) * 10} feet: ${[...dry].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([g, v]) => `${g} ${Math.round((v / n) * 100)}%`).join(', ')}`; }
}
/** The shortest way by road, in the map's unit. */
function walked(r: Reading, a: string, b: string): number {
  const far_ = new Map([[a, 0]]), open = new Set([a]), done = new Set<string>();
  while (open.size) { const c = [...open].reduce((x, y) => (far_.get(y)! < far_.get(x)! ? y : x)); open.delete(c); done.add(c); if (c === b) return far_.get(c)!; for (const w of r.ways) if (w.a === c || w.b === c) { const o = w.a === c ? w.b : w.a, d = far_.get(c)! + w.long; if (!done.has(o) && d < (far_.get(o) ?? Infinity)) { far_.set(o, d); open.add(o); } } }
  return Infinity;
}
