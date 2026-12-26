/** Areas and lines on a sheet's samples of ground. Sample (i, j) stands at ((i + 0.5) / res, (j + 0.5) / res). */
import * as exact from '../shared/exact.ts';
import { inPolygon, lineDistance } from '../shared/plane.ts';
import type { Area } from './spec.ts';

/** The samples: `res` to a square's side, `w` across and `h` down. */
export interface Samples { res: number; w: number; h: number }

export const inArea = (a: Area, x: number, y: number): boolean => ('circle' in a ? exact.hypot(x - a.circle[0], y - a.circle[1]) < a.circle[2] : inPolygon(a.poly, x, y));

type Box = [number, number, number, number];
/** The box round an area, or round a line and `pad` beside it. */
function boxOf(a: Area | { line: number[]; pad: number }): Box {
  if ('circle' in a) { const [x, y, r] = a.circle; return [x - r, y - r, x + r, y + r]; }
  const [p, pad] = 'poly' in a ? [a.poly, 0] : [a.line, a.pad];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}

function samplesWhere({ res: r, w, h }: Samples, [x0, y0, x1, y1]: Box, holds: (x: number, y: number) => boolean): number[] {
  const out: number[] = [];
  for (let j = Math.max(0, Math.floor(y0 * r)); j < Math.min(h, Math.ceil(y1 * r) + 1); j++)
    for (let i = Math.max(0, Math.floor(x0 * r)); i < Math.min(w, Math.ceil(x1 * r) + 1); i++) if (holds((i + 0.5) / r, (j + 0.5) / r)) out.push(j * w + i);
  return out;
}
/** The samples in an area, in reading order. */
export const samplesIn = (f: Samples, a: Area): number[] => samplesWhere(f, boxOf(a), (x, y) => inArea(a, x, y));
/** The samples nearer a line than `reach`. */
export const samplesBy = (f: Samples, line: number[], reach: number): number[] => samplesWhere(f, boxOf({ line, pad: reach }), (x, y) => lineDistance(line, x, y) < reach);

/**
 * From each sample outside an area, the distance to it, up to `reach`, and 0 within; or with `within` the other way round: from each sample
 * in it to its edge, and 0 outside. Two passes over the area's box, straight and slanting steps (a chamfer distance).
 */
export function distanceTo(f: Samples, a: Area, reach: number, within = false): Float32Array {
  const out = new Float32Array(f.w * f.h).fill(within ? 0 : reach), r = f.res, pad = Math.ceil(reach * r) + 1, [bx0, by0, bx1, by1] = boxOf(a);
  const x0 = Math.max(0, Math.floor(bx0 * r) - pad), y0 = Math.max(0, Math.floor(by0 * r) - pad), x1 = Math.min(f.w - 1, Math.ceil(bx1 * r) + pad), y1 = Math.min(f.h - 1, Math.ceil(by1 * r) + pad);
  if (x1 < x0 || y1 < y0) return out;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, d = new Float32Array(w * h).fill(1e9);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (inArea(a, (x0 + i + 0.5) / r, (y0 + j + 0.5) / r) !== within) d[j * w + i] = 0;
  /** A sample's distance by way of its neighbours one row and one column back, towards `s`. */
  const step = (i: number, j: number, s: 1 | -1) => {
    const n = j * w + i, back = s === 1 ? i > 0 : i < w - 1, on = s === 1 ? i < w - 1 : i > 0;
    let v = d[n];
    if (back) v = Math.min(v, d[n - s] + 1);
    if (s === 1 ? j > 0 : j < h - 1) {
      const row = n - s * w;
      v = Math.min(v, d[row] + 1);
      if (back) v = Math.min(v, d[row - s] + Math.SQRT2);
      if (on) v = Math.min(v, d[row + s] + Math.SQRT2);
    }
    d[n] = v;
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) step(i, j, 1);
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) step(i, j, -1);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out[(y0 + j) * f.w + x0 + i] = Math.min(reach, d[j * w + i] / r);
  return out;
}
