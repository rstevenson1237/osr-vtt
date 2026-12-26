// Heights of open country. A map holds lines of equal height, and any point's height is read from the lines round it. Commands
// that raise and lower the ground work on a grid of heights, which is turned back into lines.
import { inRing } from '../lib/geo';
import type { Contour, GameMap, Pt } from '../lib/model';
import { those } from './paint';

export interface Grid { by: number; cols: number; rows: number; v: Float32Array }
/** Every quarter square, or wider on a very large map. */
export const gridFor = ([w, h]: Pt): Grid => { const by = Math.max(.25, Math.ceil(Math.max(w, h) / 60) / 4), cols = Math.round(w / by) + 1, rows = Math.round(h / by) + 1; return { by, cols, rows, v: new Float32Array(cols * rows) }; };
export function heightAt({ by, cols, rows, v }: Grid, x: number, y: number): number {
  const gx = Math.min(cols - 1.001, Math.max(0, x / by)), gy = Math.min(rows - 1.001, Math.max(0, y / by)), i = Math.floor(gx), j = Math.floor(gy), a = gx - i, b = gy - j, n = j * cols + i;
  return v[n]! * (1 - a) * (1 - b) + v[n + 1]! * a * (1 - b) + v[n + cols]! * (1 - a) * b + v[n + cols + 1]! * a * b;
}
const kept = new WeakMap<object, Grid>();
/** The heights a map's lines give: between two lines, by how near each is. */
export function reliefOf(map: GameMap): Grid {
  const had = kept.get(map.items); if (had) return had;
  const g = gridFor(map.land?.size ?? [1, 1]), lines = those(map.items, 'contour'), { cols, rows, by, v } = g; kept.set(map.items, g);
  if (!lines.length) return g;
  // The ground between two lines is at the height of the innermost line round it, or under it.
  const step = stepOf(lines), area = (r: Pt[]) => Math.abs(r.reduce((n, p, i) => { const q = r[(i + 1) % r.length]!; return n + p[0] * q[1] - q[0] * p[1]; }, 0));
  const least = Math.min(...lines.map((l) => (l.down ? l.high - step : l.high))) - step, level = new Float32Array(cols * rows).fill(Math.min(0, least));
  for (const l of [...lines].sort((a, b) => area(b.pts) - area(a.pts))) {
    const say = l.down ? l.high - step : l.high;
    for (let j = 0; j < rows; j++) for (const [x0, x1] of spans(l.pts, j * by)) for (let i = Math.max(0, Math.ceil(x0 / by)); i <= Math.min(cols - 1, Math.floor(x1 / by)); i++) level[j * cols + i] = say;
  }
  const all = [...new Set(level)].sort((a, b) => a - b), far = 1e6;
  for (const [n, l] of all.entries()) {
    const lower = away(level, cols, rows, (h) => h < l), higher = n + 1 < all.length ? away(level, cols, rows, (h) => h > l) : null, up = n + 1 < all.length ? all[n + 1]! - l : step;
    for (let i = 0; i < v.length; i++) if (level[i] === l) { const a = lower[i]!, b = higher ? higher[i]! : far; v[i] = b >= far ? l + up * .5 * Math.min(1, (a * by) / 2) : a >= far ? l : l + (up * a) / (a + b); }
  }
  return g;
}
const stepOf = (lines: Contour[]) => { const h = [...new Set(lines.map((l) => l.high))].sort((a, b) => a - b); return h.length > 1 ? Math.min(...h.slice(1).map((x, i) => x - h[i]!)) : Math.abs(h[0]!) || 1; };
/** Where a level line crosses an outline, in and out. */
function spans(r: Pt[], y: number): [number, number][] {
  const xs: number[] = []; for (let i = 0; i < r.length; i++) { const [ax, ay] = r[i]!, [bx, by] = r[(i + 1) % r.length]!; if (ay > y !== by > y) xs.push(ax + ((bx - ax) * (y - ay)) / (by - ay)); }
  xs.sort((a, b) => a - b); return Array.from({ length: xs.length >> 1 }, (_, i) => [xs[i * 2]!, xs[i * 2 + 1]!]);
}
/** How many steps of the grid each point is from the nearest that will do. */
function away(level: Float32Array, cols: number, rows: number, will: (h: number) => boolean): Float32Array {
  const d = new Float32Array(level.length), D = Math.SQRT2; for (let i = 0; i < d.length; i++) d[i] = will(level[i]!) ? 0 : 1e6;
  const pull = (i: number, j: number, di: number, dj: number, c: number) => { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < cols && b < rows) { const n = j * cols + i, w = d[b * cols + a]! + c; if (w < d[n]!) d[n] = w; } };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { pull(i, j, -1, 0, 1); pull(i, j, 0, -1, 1); pull(i, j, -1, -1, D); pull(i, j, 1, -1, D); }
  for (let j = rows - 1; j >= 0; j--) for (let i = cols - 1; i >= 0; i--) { pull(i, j, 1, 0, 1); pull(i, j, 0, 1, 1); pull(i, j, 1, 1, D); pull(i, j, -1, 1, D); }
  return d;
}

/** The lines of equal height on a grid, `step` apart. */
export function contours(g: Grid, step: number): Omit<Contour, 'id'>[] {
  const { cols, rows, by, v } = g, out: Omit<Contour, 'id'>[] = []; let most = -Infinity, least = Infinity; for (const h of v) { most = Math.max(most, h); least = Math.min(least, h); }
  for (let high = Math.ceil((least + .01) / step) * step; high <= most; high += step) {
    if (high === 0) continue;
    // Off the edge counts as lower, so every line closes.
    const at = (i: number, j: number) => (i < 0 || j < 0 || i >= cols || j >= rows ? -1e-3 : v[j * cols + i]! - high || 1e-6), next = new Map<string, { p: Pt; to: string }>();
    const cross = (i: number, j: number, a: number, b: number): { p: Pt; id: string } => { const p = at(i, j), q = at(a, b), f = i < 0 || j < 0 || i >= cols || j >= rows || a < 0 || b < 0 || a >= cols || b >= rows ? .5 : p / (p - q), back = i > a || j > b; return { p: [(i + (a - i) * f) * by, (j + (b - j) * f) * by], id: back ? `${a},${b},${i},${j}` : `${i},${j},${a},${b}` }; };
    for (let j = -1; j < rows; j++) for (let i = -1; i < cols; i++) {
      const c: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], up = c.map(([a, b]) => at(a, b) > 0), link = (s: number, t: number) => { const a = cross(...c[s]!, ...c[(s + 1) % 4]!), b = cross(...c[t]!, ...c[(t + 1) % 4]!); next.set(a.id, { p: a.p, to: b.id }); };
      // Walking a line, the higher ground is always on the same hand.
      const ins = [0, 1, 2, 3].filter((s) => up[s] && !up[(s + 1) % 4]), outs = [0, 1, 2, 3].filter((s) => !up[s] && up[(s + 1) % 4]);
      for (const s of ins) { let t = (s + 3) % 4; while (!outs.includes(t)) t = (t + 3) % 4; link(s, t); }
    }
    while (next.size) {
      const start = next.keys().next().value!, ring: Pt[] = []; let id: string | undefined = start;
      while (id !== undefined && next.has(id)) { const n: { p: Pt; to: string } = next.get(id)!; next.delete(id); ring.push(n.p); id = n.to; }
      const pts = thinned(ring, by * .22); if (pts.length < 4 || around(pts) < by * 4) continue;
      const [a, b] = [pts[0]!, pts[1]!], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n: Pt = [((b[1] - a[1]) / l) * by * .3, ((a[0] - b[0]) / l) * by * .3], inside: Pt = inRing(pts, m[0] + n[0], m[1] + n[1]) ? [m[0] + n[0], m[1] + n[1]] : [m[0] - n[0], m[1] - n[1]];
      out.push({ t: 'contour', high, ...(heightAt(g, ...inside) < high ? { down: true } : {}), pts });
    }
  }
  return out;
}
const around = (r: Pt[]) => r.reduce((n, p, i) => { const q = r[(i + 1) % r.length]!; return n + Math.hypot(p[0] - q[0], p[1] - q[1]); }, 0);
/** A ring without the points that lie within `by` of the line between those kept. */
export function thinned(ring: Pt[], by: number): Pt[] {
  if (ring.length < 5) return ring;
  const far = ring.reduce((n, p, i) => (Math.hypot(p[0] - ring[0]![0], p[1] - ring[0]![1]) > Math.hypot(ring[n]![0] - ring[0]![0], ring[n]![1] - ring[0]![1]) ? i : n), 0);
  const run = (l: Pt[]): Pt[] => { if (l.length < 3) return l; const [a, b] = [l[0]!, l[l.length - 1]!], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9; let at = 0, most = by; for (let i = 1; i < l.length - 1; i++) { const o = Math.abs((l[i]![0] - a[0]) * (b[1] - a[1]) - (l[i]![1] - a[1]) * (b[0] - a[0])) / d; if (o > most) { most = o; at = i; } } return at ? [...run(l.slice(0, at + 1)).slice(0, -1), ...run(l.slice(at))] : [a, b]; };
  return [...run(ring.slice(0, far + 1)).slice(0, -1), ...run([...ring.slice(far), ring[0]!]).slice(0, -1)];
}
