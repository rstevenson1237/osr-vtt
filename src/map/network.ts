// The roads or streets of a map as points joined where one meets another, and the ways they make between places.
import { dist, lineDistance, nearestOnSeg, ringSegs, type Seg } from '../lib/geo';
import type { Pt } from '../lib/model';
import { meet } from './read';

export const nearest = (line: Pt[], p: Pt, closed = false): Pt => ringSegs(line, closed).reduce((m, s) => { const n = nearestOnSeg(s, ...p); return n.d < m.d ? n : m; }, { p: line[0]!, d: Infinity }).p;
/** Every way by road from one place to another that passes no third, and how many loops the roads make. A place is on a road within `near` of it, and a road's end meets another within `tie`. */
export function network(roads: Pt[][], sites: { n: string; at: Pt }[], near: number, tie = near): { ways: { a: string; b: string; line: Pt[] }[]; loops: number } {
  const spots: Pt[] = [], joins: Map<number, { to: number; d: number }>[] = [], spot = (p: Pt) => { let n = spots.findIndex((q) => dist(p, q) < .06); if (n < 0) { n = spots.push(p) - 1; joins.push(new Map()); } return n; }, join = (a: number, b: number) => { if (a === b) return; const d = dist(spots[a]!, spots[b]!); joins[a]!.set(b, { to: b, d }); joins[b]!.set(a, { to: a, d }); };
  const ends = (r: Pt[]) => [r[0]!, r[r.length - 1]!];
  const legs = roads.map((r) => {
    const cuts: Pt[] = [...sites.map((k) => k.at).filter((q) => lineDistance(r, ...q) < near), ...roads.filter((o) => o !== r).flatMap(ends).filter((q) => lineDistance(r, ...q) < tie)].map((q) => nearest(r, q)); for (const o of roads) if (o !== r) for (const s of ringSegs(r, false)) for (const t of ringSegs(o, false)) { const m = meet(s, t); if (m) cuts.push(m); }
    return ringSegs(r, false).flatMap((s) => { const on = cuts.filter((q) => nearestOnSeg(s, ...q).d < .01).sort((a, b) => dist([s[0], s[1]], a) - dist([s[0], s[1]], b)), l: Pt[] = [[s[0], s[1]], ...on, [s[2], s[3]]]; return l.slice(1).map((q, i): Seg => [...l[i]!, ...q]); });
  });
  for (const s of legs.flat()) join(spot([s[0], s[1]]), spot([s[2], s[3]]));
  for (const r of roads) for (const e of ends(r)) for (const o of roads) if (o !== r && lineDistance(o, ...e) < tie) join(spot(e), spot(nearest(o, e)));
  const door = new Map(sites.map((k) => [k.n, spots.map((q, i) => ({ i, d: dist(q, k.at) })).filter((x) => x.d < near).sort((a, b) => a.d - b.d).map((x) => x.i)])), whose = new Map([...door].flatMap(([c, l]) => l.map((i) => [i, c] as const))), out: { a: string; b: string; line: Pt[] }[] = [];
  for (const k of sites) {
    const d = new Map<number, number>(), from = new Map<number, number>(), open = new Set(door.get(k.n)!); for (const i of open) d.set(i, 0);
    while (open.size) { const i = [...open].reduce((a, b) => (d.get(b)! < d.get(a)! ? b : a)); open.delete(i); if (whose.has(i) && whose.get(i) !== k.n) continue; for (const j of joins[i]!.values()) if (d.get(i)! + j.d < (d.get(j.to) ?? Infinity)) { d.set(j.to, d.get(i)! + j.d); from.set(j.to, i); open.add(j.to); } }
    for (const q of sites.slice(sites.indexOf(k) + 1)) {
      const end = door.get(q.n)!.filter((i) => d.has(i)).sort((a, b) => d.get(a)! - d.get(b)!)[0]; if (end === undefined) continue;
      const line: Pt[] = [spots[end]!]; for (let i = end; from.has(i);) { i = from.get(i)!; line.unshift(spots[i]!); } if (line.length > 1) out.push({ a: k.n, b: q.n, line });
    }
  }
  // As many ways round as there are joins beyond those it takes to reach every point.
  const at = spots.map((_, i) => i), root = (i: number): number => (at[i] === i ? i : (at[i] = root(at[i]!))); let loops = 0; joins.forEach((j, i) => { for (const { to } of j.values()) if (to > i) { const [p, q] = [root(i), root(to)]; if (p === q) loops++; else at[p] = q; } });
  return { ways: out, loops };
}
