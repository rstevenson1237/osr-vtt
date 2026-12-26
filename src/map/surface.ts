// What a map is painted on. A browser paints on a canvas; a book, or anything without a browser, has the same strokes written as SVG.
import type { Pt } from '../lib/model';

export type Ctx = CanvasRenderingContext2D;
export interface Surface {
  c: Ctx;
  /** An SVG path, drawn where the origin stands: filled, stroked with the line as it is set, or both. */
  path(d: string, fill: string | null, stroke: string | null): void;
  /** A paint that repeats every `size` units, made by `marks` drawing one tile of it. */
  tile(id: string, size: number, marks: (c: Ctx) => void): string | CanvasPattern;
}

/** How wide each printable character is in a plain sans, in hundredths of its size, from the space on. */
const WIDE = [28, 28, 36, 56, 56, 89, 67, 19, 33, 33, 39, 58, 28, 33, 28, 28, 56, 56, 56, 56, 56, 56, 56, 56, 56, 56, 28, 28, 58, 58, 58, 56, 102, 67, 67, 72, 72, 67, 61, 78, 72, 28, 50, 67, 56, 83, 72, 78, 67, 78, 72, 67, 61, 72, 67, 94, 67, 67, 61, 28, 28, 28, 47, 56, 33, 56, 56, 50, 56, 56, 28, 56, 56, 22, 22, 50, 22, 83, 56, 56, 56, 56, 33, 50, 28, 56, 50, 72, 50, 50, 50, 33, 26, 33, 58];
/** The room a line of text needs. It is the same on every machine, whatever fonts it has. */
export const textWidth = (s: string, size: number, bold = false) => [...s].reduce((n, ch) => n + (WIDE[ch.charCodeAt(0) - 32] ?? 60), 0) * .01 * size * (bold ? 1.07 : 1);

export type Matrix = [number, number, number, number, number, number];
const times = (m: Matrix, n: Matrix): Matrix => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const r2 = (v: number) => String(Math.round(v * 100) / 100 || 0);
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const STYLE = { fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1, font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', dash: [] as number[], clip: '' };

/** Takes the calls of a canvas and writes SVG. It has the calls the painter makes, and no others. */
export class SvgSurface implements Surface {
  #m: Matrix = [1, 0, 0, 1, 0, 0]; #held: { m: Matrix; s: typeof STYLE }[] = []; #d = ''; #out: string[] = []; #defs = new Map<string, string>();
  readonly s = { ...STYLE };
  readonly c = this.#ctx();
  /** Where a point of the drawing falls on the page. */
  at(x: number, y: number): Pt { const m = this.#m; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  get #k() { return Math.hypot(this.#m[0], this.#m[1]); }
  get #matrix() { return this.#m.map(r2).join(' '); }
  #pt(x: number, y: number) { return this.at(x, y).map(r2).join(' '); }
  #put(body: string) { this.#out.push(this.s.clip ? `<g clip-path="url(#${this.s.clip})">${body}</g>` : body); }
  #alpha() { return this.s.globalAlpha < 1 ? ` opacity="${r2(this.s.globalAlpha)}"` : ''; }
  #line(k: number) {
    const { strokeStyle, lineWidth, lineCap, lineJoin, dash } = this.s;
    return ` stroke="${strokeStyle}" stroke-width="${r2(lineWidth * k)}"${lineCap === 'butt' ? '' : ` stroke-linecap="${lineCap}"`}${lineJoin === 'miter' ? '' : ` stroke-linejoin="${lineJoin}"`}${dash.length ? ` stroke-dasharray="${dash.map((d) => r2(d * k)).join(' ')}"` : ''}`;
  }
  path(d: string, fill: string | null, stroke: string | null) {
    if (stroke) this.s.strokeStyle = stroke;
    this.#put(`<path transform="matrix(${this.#matrix})" d="${d}" fill="${fill ?? 'none'}"${stroke ? this.#line(1) : ''}${this.#alpha()}/>`);
  }
  tile(id: string, size: number, marks: (c: Ctx) => void) {
    if (!this.#defs.has(id)) {
      const t = new SvgSurface(); marks(t.c);
      this.#defs.set(id, `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${size}" height="${size}" patternTransform="matrix(${this.#matrix})">${t.#out.join('')}</pattern>`);
    }
    return `url(#${id})`;
  }
  #ctx(): Ctx {
    const self = this, s = this.s, to = (m: Matrix) => { self.#m = times(self.#m, m); };
    const text = (t: string, x: number, y: number, how: string) => {
      const [, weight, size, family] = /^(?:(?:italic )?(\d+) )?([\d.]+)px (.*)$/.exec(s.font) ?? [, '', '10', 'sans-serif'], [a, b] = self.#m, turned = Math.abs(b) > 1e-6, k = self.#k;
      const [px, py] = self.at(x, y), mid = s.textBaseline === 'middle' ? +size! * k * .35 : 0;
      self.#put(`<text ${turned ? `transform="translate(${r2(px)} ${r2(py)}) rotate(${r2((Math.atan2(b, a) * 180) / Math.PI)})" y="${r2(mid)}"` : `x="${r2(px)}" y="${r2(py + mid)}"`} font-family="${esc(family!)}" font-size="${r2(+size! * k)}"${weight ? ` font-weight="${weight}"` : ''}${s.font.startsWith('italic') ? ' font-style="italic"' : ''}${s.textAlign === 'center' ? ' text-anchor="middle"' : ''}${how}${self.#alpha()}>${esc(t)}</text>`);
    };
    const c = {
      setTransform: (...m: Matrix) => { self.#m = m; }, getTransform: () => ({ a: self.#k }),
      translate: (x: number, y: number) => to([1, 0, 0, 1, x, y]), scale: (x: number, y: number) => to([x, 0, 0, y, 0, 0]),
      rotate: (r: number) => to([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]),
      save: () => { self.#held.push({ m: self.#m, s: { ...s } }); }, restore: () => { const was = self.#held.pop()!; self.#m = was.m; Object.assign(s, was.s); },
      setLineDash: (d: number[]) => { s.dash = d; },
      beginPath: () => { self.#d = ''; }, closePath: () => { self.#d += 'Z'; },
      moveTo: (x: number, y: number) => { self.#d += `M${self.#pt(x, y)}`; }, lineTo: (x: number, y: number) => { self.#d += `L${self.#pt(x, y)}`; },
      bezierCurveTo: (...p: number[]) => { self.#d += `C${self.#pt(p[0]!, p[1]!)} ${self.#pt(p[2]!, p[3]!)} ${self.#pt(p[4]!, p[5]!)}`; },
      quadraticCurveTo: (...p: number[]) => { self.#d += `Q${self.#pt(p[0]!, p[1]!)} ${self.#pt(p[2]!, p[3]!)}`; },
      rect: (x: number, y: number, w: number, h: number) => { self.#d += `M${self.#pt(x, y)}L${self.#pt(x + w, y)}L${self.#pt(x + w, y + h)}L${self.#pt(x, y + h)}Z`; },
      roundRect: (x: number, y: number, w: number, h: number, r: number) => {
        const q = (ax: number, ay: number, bx: number, by: number) => `Q${self.#pt(ax, ay)} ${self.#pt(bx, by)}`;
        self.#d += `M${self.#pt(x + r, y)}L${self.#pt(x + w - r, y)}${q(x + w, y, x + w, y + r)}L${self.#pt(x + w, y + h - r)}${q(x + w, y + h, x + w - r, y + h)}L${self.#pt(x + r, y + h)}${q(x, y + h, x, y + h - r)}L${self.#pt(x, y + r)}${q(x, y, x + r, y)}Z`;
      },
      /** Whole circles only. */
      arc: (x: number, y: number, r: number) => { const R = r2(r * self.#k); self.#d += `M${self.#pt(x - r, y)}A${R} ${R} 0 1 1 ${self.#pt(x + r, y)}A${R} ${R} 0 1 1 ${self.#pt(x - r, y)}Z`; },
      fill: (rule?: string) => { if (self.#d) self.#put(`<path d="${self.#d}" fill="${s.fillStyle}"${rule === 'evenodd' ? ' fill-rule="evenodd"' : ''}${self.#alpha()}/>`); },
      stroke: () => { if (self.#d) self.#put(`<path d="${self.#d}" fill="none"${self.#line(self.#k)}${self.#alpha()}/>`); },
      clip: (rule?: string) => { const id = `clip-${self.#defs.size}`; self.#defs.set(id, `<clipPath id="${id}"${s.clip ? ` clip-path="url(#${s.clip})"` : ''}><path d="${self.#d}"${rule === 'evenodd' ? ' clip-rule="evenodd"' : ''}/></clipPath>`); s.clip = id; },
      fillRect: (x: number, y: number, w: number, h: number) => { c.beginPath(); c.rect(x, y, w, h); c.fill(); }, strokeRect: (x: number, y: number, w: number, h: number) => { c.beginPath(); c.rect(x, y, w, h); c.stroke(); },
      measureText: (t: string) => ({ width: textWidth(t, +(/([\d.]+)px/.exec(s.font)?.[1] ?? 10), /[6-9]00/.test(s.font)) }),
      fillText: (t: string, x: number, y: number) => text(t, x, y, ` fill="${s.fillStyle}"`), strokeText: (t: string, x: number, y: number) => text(t, x, y, ` aria-hidden="true" fill="none"${self.#line(self.#k)}`),
      drawImage: (img: { src: string }, x: number, y: number, w: number, h: number) => self.#put(`<image transform="matrix(${self.#matrix})" href="${esc(img.src)}" x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}"${self.#alpha()}/>`),
    };
    for (const k of Object.keys(STYLE) as (keyof typeof STYLE)[]) if (k !== 'dash' && k !== 'clip') Object.defineProperty(c, k, { get: () => s[k], set: (v) => { (s as any)[k] = v; } });
    return c as unknown as Ctx;
  }
  /** The drawing as a page `w` by `h`, shown at the size its `unit` says. */
  svg(w: number, h: number, size: [string, string] = [r2(w), r2(h)]) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r2(w)} ${r2(h)}" width="${size[0]}" height="${size[1]}">${this.#defs.size ? `<defs>${[...this.#defs.values()].join('')}</defs>` : ''}${this.#out.join('')}</svg>`;
  }
}
