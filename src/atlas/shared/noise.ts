/** Noise that repeats over a `w × h` field, `cells` lattice cells across it at the first octave and `cellsY` down it. */
import * as exact from './exact.ts';

export interface NoiseOptions { w: number; h: number; cells: number; cellsY?: number; octaves: number; /** How much of an octave the next has. */ gain?: number; seed: number }

const hash = (i: number, j: number, seed: number): number => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const mod = (a: number, b: number) => ((a % b) + b) % b;
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Gradient (Perlin) noise summed over its octaves, 0 to 1. */
export function noise(x: number, y: number, { w, h, cells, cellsY = cells, octaves, gain = 0.5, seed }: NoiseOptions): number {
  let sum = 0, amp = 1, norm = 0, cx = cells, cy = cellsY;
  for (let k = 0; k < octaves; k++) {
    const fx = (x / w) * cx, fy = (y / h) * cy, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, u = smooth(tx), v = smooth(ty);
    const grad = (a: number, b: number, dx: number, dy: number) => { const t = hash(mod(a, cx), mod(b, cy), seed + k * 7919) * Math.PI * 2; return exact.cos(t) * dx + exact.sin(t) * dy; };
    const n00 = grad(i, j, tx, ty), n10 = grad(i + 1, j, tx - 1, ty), n01 = grad(i, j + 1, tx, ty - 1), n11 = grad(i + 1, j + 1, tx - 1, ty - 1);
    const nx0 = n00 + (n10 - n00) * u, nx1 = n01 + (n11 - n01) * u;
    sum += amp * (nx0 + (nx1 - nx0) * v);
    norm += amp; amp *= gain; cx *= 2; cy *= 2;
  }
  return Math.max(0, Math.min(1, 0.5 + (sum / norm) * 0.75));
}
