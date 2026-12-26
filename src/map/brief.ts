// Holds a map to its brief: what it must show, which places must join, and what has to be true of it. The brief says what is
// needed and why, never where. What nobody can measure is answered in a sentence, for whoever approves the map to judge.
import { dist, doorSeg, inFloor, itemBox, letsSight, nearestOnSeg, outlineSegs, type Seg } from '../lib/geo';
import type { GameMap, Pt } from '../lib/model';
import { holdLand } from './bounds';
import type { Line } from './design';
import { holdTown } from './wards';
import type { Answer } from './file';
import { those } from './paint';
import { longOf, meet, type Reading } from './read';

const OPEN = [null, 'arch'], SHUT = ['door', 'double', 'locked', 'trapped', 'portcullis', 'oneway'];
/** A way's `by`, and the doors that will do. */
const BY: Record<string, (string | null)[]> = { opening: [null], archway: ['arch'], open: OPEN, door: SHUT, locked: ['locked'], secret: ['secret'], bars: ['portcullis'], double: ['double'], portcullis: ['portcullis'] };
/** A place's size, by the longer and shorter side of the box round it, in feet. */
const SIZE: Record<string, [number, number]> = { tiny: [0, 15], small: [10, 25], medium: [20, 45], large: [40, 90], huge: [70, 1e9] };
export interface Verdict { faults: string[]; answers: Answer[]; figures: string }

export function hold(map: GameMap, r: Reading & { id?: string }, brief: Line | undefined, answers: Answer[]): Verdict {
  if (map.land) return map.land.town ? holdTown(map, r, brief, answers) : holdLand(map, r, brief, answers);
  const faults = [...r.faults, ...drawn(map, r)], known: Answer[] = [];
  if (!brief) return { faults, answers, figures: figures(map, r) };
  const codes = new Set<string>(), per = map.scale.per, place = (c: string) => r.places.find((p) => p.code === c), told = new Set<string>(), say = (must: string, met: boolean, answer: string) => { known.push({ must, answer, met }); if (!met) faults.push(`must ${must}: ${answer}`); };
  const id = String(brief.args[0] ?? ''), square = String(brief.props.square ?? ''); if (square && square !== `${per} ${map.scale.unit}`) faults.push(`a square should be ${square}`);
  for (const l of brief.children) {
    const [a, b] = l.args.map(String) as [string, string | undefined], p = l.props;
    if (l.name === 'place') {
      codes.add(a); const at = place(a); if (!at) { faults.push(`${a} is not on the map`); continue; }
      const sides = [at.box[2] - at.box[0], at.box[3] - at.box[1]].map((v) => v * per).sort((x, y) => x - y) as [number, number], want = String(p.size ?? '');
      if (SIZE[want] && ((sides[0] + sides[1]) / 2 < SIZE[want][0] || (sides[0] + sides[1]) / 2 > SIZE[want][1])) faults.push(`${a} should be ${want}, and is ${sides[1]} by ${sides[0]}`);
      // A size in feet is held to exactly, whichever way round the room lies.
      const exact = /^([\d.]+)x([\d.]+)$/.exec(want); if (exact && [+exact[1]!, +exact[2]!].sort((x, y) => x - y).some((v, i) => Math.abs(v - sides[i]!) > per * .6)) faults.push(`${a} should be ${want}, and is ${sides[1]} by ${sides[0]}`); else if (want && !exact && !SIZE[want]) faults.push(`the brief gives ${a} the size "${want}", which is none of ${Object.keys(SIZE).join(', ')} and no size in feet such as 30x20`);
      if (p.water && !at.says.some((s) => s.startsWith('Water'))) faults.push(`${a} should hold water`); if (p.sky && !at.says.some((s) => s.startsWith('Open to the sky'))) faults.push(`${a} should lie open to the sky`);
      if (p.high !== undefined && those(map.items, 'key').find((k) => k.n === a)?.high !== +String(p.high)) faults.push(`${a} should have high=${p.high}`);
      // A symbol the room must show, as often as the brief names it; a trap may stand in the passage it guards.
      const stands = those(map.items, 'symbol').filter((s) => s.of === a || inFloor(at.outline, s.x, s.y)).map((s) => s.kind), need = new Map<string, number>();
      for (const h of l.children) if (h.name === 'holds') need.set(String(h.args[0]), (need.get(String(h.args[0])) ?? 0) + 1);
      for (const [kind, n] of need) { const got = stands.filter((s) => s === kind).length; if (got < n && !(kind === 'pool' && at.says.some((s) => s.startsWith('Water')))) faults.push(`${a} should show ${n > 1 ? `${n} of ` : 'a '}${kind}, and shows ${got || 'none'}`); }
    } else if (l.name === 'way') {
      if (p.out !== undefined) {
        const to = String(p.out), e = r.exits.find((x) => x.to === to && (x.from === a || r.ways.some((w) => w.a === a && w.off === to)));
        if (!e) faults.push(`${a} should lead off the map to ${to}`); else if (p.by && !e.kind.includes(String(p.by)) && !(p.by === 'passage' && e.kind === 'way-out')) faults.push(`${a} should lead to ${to} by ${p.by}, and does by ${e.kind}`);
        // Two maps' stairs line up where both stand over the same ground.
        if (e && p.at && map.at) { const [x, y] = String(p.at).split(',').map(Number) as [number, number], here: Pt = [map.at[0] + e.at[0] * per, map.at[1] - e.at[1] * per], off = dist(here, [x, y]); if (off > per * 1.5) faults.push(`${a}'s way to ${to} should stand at ${x},${y}, and stands at ${Math.round(here[0])},${Math.round(here[1])}`); }
        continue;
      }
      if (!b) continue; told.add([a, b].sort().join('>')); const by = String(p.by ?? '').split(',').map((s) => s.trim()).filter(Boolean), found = r.ways.filter((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a));
      if (!found.length) { faults.push(`${a} and ${b} should be joined, and are not`); continue; }
      const ok = (w: (typeof found)[number]) => { const d = w.a === a ? w.doors : ([w.doors[1], w.doors[0]] as typeof w.doors); return by.length === 1 ? BY[by[0]!]?.some((k) => d.includes(k)) ?? true : by.every((k, i) => !BY[k] || BY[k]!.includes(d[i] ?? null)); };
      for (const k of by) if (!BY[k]) faults.push(`the brief joins ${a} and ${b} by "${k}", which is none of ${Object.keys(BY).join(', ')}`);
      if (by.length && !found.some(ok)) faults.push(`${a} and ${b} should be joined by ${by.join(' and ')}, and are by ${found.map((w) => (w.a === a ? w.doors : [...w.doors].reverse()).map((d) => d ?? 'an opening').join(' and ')).join('; ')}`);
      if (p.least && !found.some((w) => w.long >= +String(p.least))) faults.push(`the way from ${a} to ${b} should be at least ${p.least} long`); if (p.most && !found.some((w) => w.long <= +String(p.most))) faults.push(`the way from ${a} to ${b} should be at most ${p.most} long`);
    } else if (l.name === 'must') {
      if (l.args.length) { const got = answers.find((x) => x.must === a); say(a, !!got?.answer, got?.answer ?? 'no answer says how the map meets this'); continue; }
      const pair = (k: string) => String(p[k]).split(',').map((s) => s.trim()) as [string, string];
      if (p.loops !== undefined) say(`have ${p.loops} loops`, r.loops >= +String(p.loops), `it has ${r.loops}`);
      if (p.apart !== undefined) { const [x, y] = pair('apart'), far = walk(r, per, x, y); say(`keep ${x} and ${y} ${p.least} apart`, far >= +String(p.least), `the shortest walk is ${Math.round(far)}`); }
      if (p.unseen !== undefined) { const [x, y] = pair('unseen'), seen = place(x) && place(y) ? sight(map, r, x, y) : false; say(`hide ${x} from ${y}`, !seen, seen ? 'some of its floor shows' : 'none of its floor shows'); }
      if (p.seen !== undefined) { const [x, y] = pair('seen'), seen = place(x) && place(y) ? sight(map, r, x, y) : false; say(`show ${x} from ${y}`, seen, seen ? 'some of its floor shows' : 'none of its floor shows'); }
      if (p.within !== undefined) { const b0 = bounds(map), [w, h] = [(b0[2] - b0[0]) * per, (b0[3] - b0[1]) * per], [mw, mh] = String(p.within).split('x').map(Number) as [number, number]; say(`fit in ${mw} by ${mh}`, w <= mw && h <= mh, `it is ${Math.round(w)} by ${Math.round(h)}`); }
    }
  }
  for (const p of r.places) if (!codes.has(p.code)) faults.push(`${p.code} is on the map and not in the brief`);
  // A brief that joins nothing leaves the ways to the design.
  if (told.size) for (const w of r.ways) if (w.b && w.a !== w.b && !told.has([w.a, w.b].sort().join('>'))) faults.push(`the map joins ${w.a} and ${w.b}, which the brief does not`);
  if (id && r.id && id !== r.id) faults.push(`the brief is for ${id}`);
  return { faults: [...new Set(faults)], answers: known, figures: figures(map, r) };
}

/** What is wrong with a drawing whatever it was meant to be. */
function drawn(map: GameMap, r: Reading): string[] {
  const out: string[] = [], halls = those(map.items, 'shape').filter((s) => s.form === 'corridor' && s.line), at = (p: Pt) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  r.places.forEach((p, i) => r.places.slice(0, i).forEach((q) => {
    const [x0, y0, x1, y1] = [Math.max(p.box[0], q.box[0]), Math.max(p.box[1], q.box[1]), Math.min(p.box[2], q.box[2]), Math.min(p.box[3], q.box[3])]; let n = 0;
    for (let x = x0 + .125; x < x1; x += .25) for (let y = y0 + .125; y < y1; y += .25) if (inFloor(p.outline, x, y) && inFloor(q.outline, x, y)) n++;
    if (n > 3) out.push(`${p.code} and ${q.code} lie over each other round ${at([(x0 + x1) / 2, (y0 + y1) / 2])}`);
  }));
  for (const h of halls) {
    const all = longOf(h.line!), ends = h.of?.split('>') ?? []; let run = 0;
    for (let i = 1; i < h.line!.length; i++) { const [p, q] = [h.line![i - 1]!, h.line![i]!], l = dist(p, q); for (let s = 0; s < l; s += .25) { const m: Pt = [p[0] + ((q[0] - p[0]) * s) / l, p[1] + ((q[1] - p[1]) * s) / l]; if (run + s < .5 || run + s > all - .5) continue; const in_ = r.places.find((x) => inFloor(x.outline, ...m)); if (in_) { out.push(`the passage ${ends.length ? `from ${ends.join(' to ')}` : `at ${at(h.line![0]!)}`} runs through ${in_.code} at ${at(m)}`); s = l; i = h.line!.length; } } run += l; }
  }
  const doors = those(map.items, 'door');
  for (const s of those(map.items, 'symbol')) {
    if (s.kind === 'way-out') continue; const label = `the ${s.kind} at ${at([s.x, s.y])}`;
    if (!r.places.some((p) => inFloor(p.outline, s.x, s.y)) && !halls.some((h) => nearestLine(h.line!, [s.x, s.y]) < (h.w ?? 1) / 2)) out.push(`${label} stands in the rock`);
    if (doors.some((d) => nearestOnSeg(doorSeg(d), s.x, s.y).d < s.s * .45)) out.push(`${label} blocks a door`);
    if (those(map.items, 'symbol').some((q) => q !== s && q.kind !== 'way-out' && s.x <= q.x && dist([q.x, q.y], [s.x, s.y]) < (s.s + q.s) * .4)) out.push(`${label} stands on another`);
  }
  return out;
}
const nearestLine = (l: Pt[], p: Pt) => Math.min(...l.slice(1).map((q, i) => nearestOnSeg([...l[i]!, ...q] as Seg, ...p).d));
const bounds = (map: GameMap) => map.items.filter((i) => i.t === 'shape' && !i.cut).map(itemBox).reduce((b, c) => [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[2]), Math.max(b[3], c[3])]);
/** The shortest walk between the middles of two places, in the map's unit. */
function walk(r: Reading, per: number, a: string, b: string): number {
  const far = new Map([[a, 0]]), open = new Set(r.places.map((p) => p.code)), mid = new Map(r.places.map((p) => [p.code, p.at])), step = (c: string, w: Reading['ways'][number]) => { const m = mid.get(c)!; return per * Math.min(dist(m, w.line[0]!), dist(m, w.line[w.line.length - 1]!)); };
  while (open.size) {
    const c = [...open].reduce((x, y) => ((far.get(y) ?? Infinity) < (far.get(x) ?? Infinity) ? y : x)); open.delete(c); if (c === b || !far.has(c)) break;
    for (const w of r.ways) if (w.b && (w.a === c || w.b === c)) { const o = w.a === c ? w.b : w.a, d = far.get(c)! + step(c, w) + w.long + step(o, w); if (d < (far.get(o) ?? Infinity)) far.set(o, d); }
  }
  return far.get(b) ?? Infinity;
}
/** Whether anyone standing in one place can see any floor of another, its shut doors shut. */
function sight(map: GameMap, r: Reading, a: string, b: string): boolean {
  const doors = those(map.items, 'door'), shut = doors.filter((d) => !letsSight(d)).map(doorSeg), gaps = doors.filter(letsSight).map(doorSeg), walls = outlineSegs(map), spots = (c: string) => { const p = r.places.find((x) => x.code === c)!, out: Pt[] = [], by = Math.max(.5, Math.max(p.box[2] - p.box[0], p.box[3] - p.box[1]) / 8); for (let x = p.box[0] + by / 2; x < p.box[2]; x += by) for (let y = p.box[1] + by / 2; y < p.box[3]; y += by) if (inFloor(p.outline, x, y)) out.push([x, y]); return out; };
  const to = spots(b); return spots(a).some((p) => to.some((q) => { const ray: Seg = [...p, ...q] as Seg; return !shut.some((s) => meet(ray, s)) && !walls.some((s) => { const m = meet(ray, s); return m && !gaps.some((g) => nearestOnSeg(g, ...m).d < .12); }); }));
}
/** A map in numbers: how large, how full, how joined up. */
function figures(map: GameMap, r: Reading): string {
  if (!r.places.length) return 'nothing drawn yet';
  const b = bounds(map), per = map.scale.per; let floor = 0, n = 0; const rings = those(map.items, 'shape');
  for (let x = b[0] + .25; x < b[2]; x += .5) for (let y = b[1] + .25; y < b[3]; y += .5) { n++; if (rings.some((s) => !s.cut && inFloor([s.pts], x, y))) floor++; }
  const joins = (c: string) => new Set([...r.ways.filter((w) => w.a === c || w.b === c).map((w) => (w.a === c ? w.b || w.off! : w.a)), ...r.exits.filter((e) => e.from === c).map((e) => e.to)]).size, ends = r.places.filter((p) => joins(p.code) < 2).map((p) => p.code);
  return `${r.places.length} places, ${r.loops} loops, ${r.exits.length} ways off the map, ${ends.length} dead ends${ends.length ? ` (${ends.join(', ')})` : ''}; ${Math.round((b[2] - b[0]) * per)} by ${Math.round((b[3] - b[1]) * per)} ${map.scale.unit}, ${Math.round((floor / n) * 100)}% of it floor`;
}
