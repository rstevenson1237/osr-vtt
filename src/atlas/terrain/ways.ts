/** Rivers and roads: the courses rivers take downhill, the ways roads find between their points, and a river's ribbon from source to mouth. */
import * as exact from '../shared/exact.ts';
import { Heap } from '../shared/heap.ts';
import { rng } from '../shared/rng.ts';
import { chaikin, simplifyLine } from '../shared/trace.ts';
import type { Samples } from './areas.ts';
import { RIVER, ROAD_COST } from './levers.ts';

/** A river as a ribbon: its middle line, and the ring round both banks. */
export interface Ribbon { pts: number[]; outline: number[]; /** It opens into water. */ mouth: boolean }

/** The ground with its hollows filled to the brim, so that from every sample the way runs down to water or off the sheet. */
function brimful(height: Float32Array, { w, h }: Samples, water: Uint8Array): Float32Array {
  const out = Float32Array.from(height), seen = new Uint8Array(height.length), next = new Heap(out);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const n = j * w + i;
    if (water[n] || i === 0 || j === 0 || i === w - 1 || j === h - 1) { seen[n] = 1; next.push(n); }
  }
  while (next.size) {
    const n = next.pop();
    around(n, w, h, m => {
      if (seen[m]) return;
      seen[m] = 1;
      if (out[m] <= out[n]) out[m] = out[n] + 1e-6;
      next.push(m);
    });
  }
  return out;
}

/** Each of the up to eight neighbours of cell `n` in a grid `w × h`, row by row. */
export function around(n: number, w: number, h: number, visit: (m: number, x: number, y: number) => void): void {
  const i = n % w, j = (n - i) / w;
  for (let y = j - 1; y <= j + 1; y++) for (let x = i - 1; x <= i + 1; x++) if ((x !== i || y !== j) && x >= 0 && y >= 0 && x < w && y < h) visit(y * w + x, x, y);
}

/**
 * The courses of `count` rivers, from high ground well apart, each the steepest way down until it meets water, another river or the sheet's
 * edge. None enters `barred` ground. Marks in `wet` the samples they run through.
 */
export function riverCourses(count: number, seed: number, f: Samples, ground: { raw: Float32Array; height: Float32Array; below: Uint8Array; water: Uint8Array; barred: Uint8Array | null; wet: Uint8Array }): { pts: number[]; mouth: boolean }[] {
  if (!count) return [];
  const { w, h, res } = f, { height, water, barred, wet } = ground, down = brimful(ground.raw, f, ground.below), random = rng(seed * 31 + 7);
  const high = Array.from(height.keys()).filter(n => !water[n] && !barred?.[n] && height[n] > 0.4 && height[n] < 0.85).sort((a, b) => height[b] - height[a]);
  const apart = (Math.max(w, h) / res / (count + 1)) * res, sources: number[] = [];
  for (let tries = 0; tries < 400 && sources.length < count && high.length; tries++) {
    const n = high[Math.floor(exact.pow(random(), 2) * high.length)], x = n % w, y = (n - x) / w;
    if (sources.every(s => exact.hypot((s % w) - x, Math.floor(s / w) - y) > apart)) sources.push(n);
  }
  return sources.flatMap(source => {
    const path: number[] = [];
    let mouth = false;
    for (let n = source; n >= 0;) {
      path.push((n % w + 0.5) / res, (Math.floor(n / w) + 0.5) / res);
      if (water[n]) { mouth = true; break; }
      if (wet[n]) break;
      wet[n] = 1;
      let best = -1, low = down[n];
      around(n, w, h, m => { if (!barred?.[m] && down[m] < low) { low = down[m]; best = m; } });
      n = best;
    }
    return path.length / 2 < res * 3 ? [] : [{ pts: smoothed(path, res), mouth }];
  });
}

/** A line thinned to a point every half square or so and rounded: a course found sample by sample zigzags. */
export function smoothed(pts: number[], res: number): number[] {
  const thin = [pts[0], pts[1]];
  for (let i = 2; i < pts.length - 2; i += 2) if (exact.hypot(pts[i] - thin[thin.length - 2], pts[i + 1] - thin[thin.length - 1]) >= 0.5) thin.push(pts[i], pts[i + 1]);
  thin.push(...pts.slice(-2));
  return simplifyLine(chaikin({ pts: thin, closed: false }, 3), 0.15 / res).pts;
}

/** A curve through each of a line's points (a Catmull-Rom spline), a point about every half square. */
export function curved(p: number[]): number[] {
  const n = p.length / 2, out = [p[0], p[1]], at = (i: number) => { const k = Math.max(0, Math.min(n - 1, i)); return [p[k * 2], p[k * 2 + 1]]; };
  for (let i = 0; i < n - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)], k = Math.max(2, Math.ceil(exact.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.5));
    for (let s = 1; s <= k; s++) {
      const t = s / k, t2 = t * t, t3 = t2 * t;
      out.push(...[0, 1].map(a => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t3)));
    }
  }
  return out;
}

/** A road by way of `points`, over the gentler and drier ground between them: the cheapest path in steps of half a square. */
export function roadCourse(points: number[], f: Samples, height: Float32Array, water: Uint8Array): number[] {
  const step = Math.max(1, Math.round(f.res / 2)), w = Math.ceil(f.w / step), h = Math.ceil(f.h / step), unit = step / f.res;
  const sample = (x: number, y: number) => Math.min(f.h - 1, y * step + (step >> 1)) * f.w + Math.min(f.w - 1, x * step + (step >> 1));
  const cell = (x: number, y: number): [number, number] => [Math.max(0, Math.min(w - 1, Math.floor((x * f.res) / step))), Math.max(0, Math.min(h - 1, Math.floor((y * f.res) / step)))];
  const out = [points[0], points[1]];
  for (let p = 2; p < points.length; p += 2) {
    const [si, sj] = cell(points[p - 2], points[p - 1]), [ti, tj] = cell(points[p], points[p + 1]), start = sj * w + si, goal = tj * w + ti;
    const cost = new Float32Array(w * h).fill(Infinity), from = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h), whole = new Float32Array(w * h), next = new Heap(whole);
    const left = (x: number, y: number) => exact.hypot(x - ti, y - tj) * unit;
    cost[start] = 0; whole[start] = left(si, sj); next.push(start);
    while (next.size) {
      const n = next.pop();
      if (done[n]) continue;
      done[n] = 1;
      if (n === goal) break;
      const i = n % w, j = (n - i) / w, here = height[sample(i, j)];
      around(n, w, h, (m, x, y) => {
        if (done[m]) return;
        const to = sample(x, y), length = exact.hypot(x - i, y - j) * unit, climb = Math.abs(height[to] - here);
        const c = cost[n] + length + climb * ROAD_COST.climb + (water[to] ? length * ROAD_COST.water : 0);
        if (c < cost[m]) { cost[m] = c; from[m] = n; whole[m] = c + left(x, y); next.push(m); }
      });
    }
    const path: number[] = [];
    for (let n = goal; n >= 0 && n !== start; n = from[n]) { const i = n % w; path.push(i, (n - i) / w); }
    for (let k = path.length - 2; k >= 0; k -= 2) out.push(((path[k] + 0.5) * step) / f.res, ((path[k + 1] + 0.5) * step) / f.res);
    out.push(points[p], points[p + 1]);
  }
  return out;
}

/** A course ended at the shore as drawn: cut just past its first point in water, or carried on the way it runs to water within reach. Null where there is none. */
export function toShore(pts: number[], water: (x: number, y: number) => boolean): number[] | null {
  const n = pts.length / 2, [ex, ey] = pts.slice(-2);
  for (let i = 2; i < n; i++) if (water(pts[i * 2], pts[i * 2 + 1])) return pts.slice(0, (i + 1) * 2);
  let k = n - 2;
  while (k > 0 && exact.hypot(ex - pts[k * 2], ey - pts[k * 2 + 1]) < 0.5) k--;
  const dx = ex - pts[k * 2], dy = ey - pts[k * 2 + 1], length = exact.hypot(dx, dy);
  if (length) for (let d = 0.1; d <= RIVER.reach; d += 0.1) if (water(ex + (dx / length) * d, ey + (dy / length) * d)) return [...pts, ex + (dx / length) * (d + 0.15), ey + (dy / length) * (d + 0.15)];
  return null;
}

const smoothstep = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

/** Points every `step` along a line, both ends kept. */
function resample(p: number[], step: number): number[] {
  const out = [p[0], p[1]], [ex, ey] = p.slice(-2);
  let carry = 0;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], ay = p[i - 1], length = exact.hypot(p[i] - ax, p[i + 1] - ay);
    let d = step - carry;
    for (; d <= length; d += step) out.push(ax + ((p[i] - ax) * d) / length, ay + ((p[i + 1] - ay) * d) / length);
    carry = length - (d - step);
  }
  const n = out.length;
  if (exact.hypot(out[n - 2] - ex, out[n - 1] - ey) > step * 0.3) out.push(ex, ey);
  else { out[n - 2] = ex; out[n - 1] = ey; }
  return out;
}

/** How far a river that opens into water runs on past the shore, and how far short of it it starts to flare, in its own widths. */
const PAST = 1.5, SHORT = 3;

/** The ribbon of a river `width` wide at its mouth: it widens from its source, fast at first, and flares where it opens into water. */
export function ribbon(line: number[], width: number, mouth: boolean): Ribbon {
  let p = line;
  if (mouth) {
    const n = p.length / 2, [ex, ey] = p.slice(-2);
    let k = n - 2;
    while (k > 0 && exact.hypot(ex - p[k * 2], ey - p[k * 2 + 1]) < width * 2) k--;
    const dx = ex - p[k * 2], dy = ey - p[k * 2 + 1], length = exact.hypot(dx, dy) || 1;
    p = [...p, ex + (dx / length) * width * PAST, ey + (dy / length) * width * PAST];
  }
  const c = resample(p, Math.min(0.1, width * 0.4)), n = c.length / 2, along = [0];
  for (let i = 1; i < n; i++) along.push(along[i - 1] + exact.hypot(c[i * 2] - c[i * 2 - 2], c[i * 2 + 1] - c[i * 2 - 1]));
  const length = along[n - 1] || 1, shore = mouth ? Math.max(length * 0.5, length - width * PAST) : length;
  const half = along.map(d => {
    const base = width * (RIVER.source + (1 - RIVER.source) * exact.pow(Math.min(d, shore) / shore, 0.6));
    return (mouth ? base * (1 + RIVER.flare * smoothstep((d - (shore - width * SHORT)) / (width * (SHORT + PAST)))) : base) / 2;
  });
  // the way across at each point, from the run of the five round it, so the banks stay smooth through bends
  const nx: number[] = [], ny: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), tx = c[b * 2] - c[a * 2], ty = c[b * 2 + 1] - c[a * 2 + 1], tl = exact.hypot(tx, ty) || 1;
    nx.push(-ty / tl); ny.push(tx / tl);
  }
  const bank = (i: number, side: 1 | -1) => [c[i * 2] + nx[i] * side * half[i], c[i * 2 + 1] + ny[i] * side * half[i]];
  /** A round end, from one bank to the other: `way` is 1 where the river ends and -1 where it begins. */
  const end = (i: number, way: 1 | -1) => {
    const out: number[] = [], tx = ny[i] * way, ty = -nx[i] * way;
    for (let k = 1; k < 8; k++) {
      const a = (k / 8) * Math.PI, cos = exact.cos(a) * way, sin = exact.sin(a);
      out.push(c[i * 2] + half[i] * (nx[i] * cos + tx * sin), c[i * 2 + 1] + half[i] * (ny[i] * cos + ty * sin));
    }
    return out;
  };
  const all = Array.from({ length: n }, (_, i) => i);
  return { pts: c, mouth, outline: [...all.flatMap(i => bank(i, 1)), ...(mouth ? [] : end(n - 1, 1)), ...[...all].reverse().flatMap(i => bank(i, -1)), ...end(0, -1)] };
}
