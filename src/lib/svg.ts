// A drawing surface that writes SVG. paint() draws on it as on a canvas, so that a book's map and the screen's come of the same strokes.
type Ctx = CanvasRenderingContext2D;
const n = (v: number) => String(Math.round(v * 1000) / 1000), esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
type State = { m: DOMMatrix; fillStyle: string; strokeStyle: string; lineWidth: number; lineCap: string; lineJoin: string; globalAlpha: number; font: string; textAlign: string; dash: number[]; clip: string };

export class SvgSurface {
  m = new DOMMatrix(); fillStyle = '#000'; strokeStyle = '#000'; lineWidth = 1; lineCap = 'butt'; lineJoin = 'miter'; globalAlpha = 1; font = '10px sans-serif'; textAlign = 'start'; textBaseline = 'alphabetic'; globalCompositeOperation = 'source-over';
  #dash: number[] = []; #clip = ''; #stack: State[] = []; #d = ''; #out: string[] = []; #defs: string[] = []; #ruler = document.createElement('canvas').getContext('2d')!;
  constructor(readonly w: number, readonly h: number) {}
  /** The surface as the canvas paint() asks for. It has every call paint() makes and no other. */
  get ctx() { return this as unknown as Ctx; }
  getTransform() { return this.m; }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number) { this.m = new DOMMatrix([a, b, c, d, e, f]); }
  translate(x: number, y: number) { this.m = this.m.translate(x, y); }
  rotate(r: number) { this.m = this.m.rotate((r * 180) / Math.PI); }
  scale(x: number, y: number) { this.m = this.m.scale(x, y); }
  save() { const { m, fillStyle, strokeStyle, lineWidth, lineCap, lineJoin, globalAlpha, font, textAlign } = this; this.#stack.push({ m, fillStyle, strokeStyle, lineWidth, lineCap, lineJoin, globalAlpha, font, textAlign, dash: this.#dash, clip: this.#clip }); }
  restore() { const { dash, clip, ...s } = this.#stack.pop()!; Object.assign(this, s); this.#dash = dash; this.#clip = clip; }
  setLineDash(d: number[]) { this.#dash = d; }
  beginPath() { this.#d = ''; }
  moveTo(x: number, y: number) { this.#d += `M${n(x)} ${n(y)}`; }
  lineTo(x: number, y: number) { this.#d += `L${n(x)} ${n(y)}`; }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) { this.#d += `C${[a, b, c, d, x, y].map(n).join(' ')}`; }
  closePath() { this.#d += 'Z'; }
  rect(x: number, y: number, w: number, h: number) { this.#d += `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`; }
  roundRect(x: number, y: number, w: number, h: number, r: number) { const a = `a${n(r)} ${n(r)} 0 0 1`; this.#d += `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}${a} ${n(r)} ${n(r)}v${n(h - 2 * r)}${a} ${n(-r)} ${n(r)}h${n(2 * r - w)}${a} ${n(-r)} ${n(-r)}v${n(2 * r - h)}${a} ${n(r)} ${n(-r)}Z`; }
  /** Whole circles only, which is all paint() draws. */
  arc(x: number, y: number, r: number) { this.#d += `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`; }
  #put(body: string) {
    const { a, b, c, d, e, f } = this.m, alpha = this.globalAlpha < 1 ? ` opacity="${n(this.globalAlpha)}"` : '';
    const g = `<g transform="matrix(${[a, b, c, d, e, f].map(n).join(' ')})"${alpha}>${body}</g>`;
    this.#out.push(this.#clip ? `<g clip-path="url(#${this.#clip})">${g}</g>` : g);
  }
  #line() { return `stroke="${this.strokeStyle}" stroke-width="${n(this.lineWidth)}" stroke-linecap="${this.lineCap}" stroke-linejoin="${this.lineJoin}"${this.#dash.length ? ` stroke-dasharray="${this.#dash.map(n).join(' ')}"` : ''}`; }
  fill(rule?: CanvasFillRule) { if (this.#d) this.#put(`<path d="${this.#d}" fill="${this.fillStyle}"${rule === 'evenodd' ? ' fill-rule="evenodd"' : ''}/>`); }
  stroke() { if (this.#d) this.#put(`<path d="${this.#d}" fill="none" ${this.#line()}/>`); }
  fillRect(x: number, y: number, w: number, h: number) { this.#put(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${this.fillStyle}"/>`); }
  strokeRect(x: number, y: number, w: number, h: number) { this.#put(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="none" ${this.#line()}/>`); }
  clip(rule?: CanvasFillRule) { const { a, b, c, d, e, f } = this.m, id = `clip${this.#defs.length}`; this.#defs.push(`<clipPath id="${id}"${this.#clip ? ` clip-path="url(#${this.#clip})"` : ''}><path d="${this.#d}" transform="matrix(${[a, b, c, d, e, f].map(n).join(' ')})"${rule === 'evenodd' ? ' clip-rule="evenodd"' : ''}/></clipPath>`); this.#clip = id; }
  measureText(s: string) { this.#ruler.font = this.font; return this.#ruler.measureText(s); }
  #text(s: string, x: number, y: number, how: string) {
    const [, weight, size, family] = /^(?:(\d+) )?([\d.]+)px (.*)$/.exec(this.font) ?? [, '', '10', 'sans-serif'];
    this.#put(`<text x="${n(x)}" y="${n(y + +size! * .35)}" font-family="${esc(family!)}" font-size="${size}"${weight ? ` font-weight="${weight}"` : ''} text-anchor="${this.textAlign === 'center' ? 'middle' : 'start'}" ${how}>${esc(s)}</text>`);
  }
  fillText(s: string, x: number, y: number) { this.#text(s, x, y, `fill="${this.fillStyle}"`); }
  strokeText(s: string, x: number, y: number) { this.#text(s, x, y, `fill="none" ${this.#line()}`); }
  drawImage(img: HTMLImageElement, x: number, y: number, w: number, h: number) { this.#put(`<image href="${esc(img.src)}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"/>`); }
  /** A tile `cells` across that repeats, drawn by `marks` on a square `size` wide. */
  tile(size: number, cells: number, marks: (g: Ctx) => void): string {
    const t = new SvgSurface(size, size), id = `tile${this.#defs.length}`; marks(t.ctx);
    this.#defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="${cells}" height="${cells}" viewBox="0 0 ${size} ${size}">${t.#out.join('')}</pattern>`);
    return `url(#${id})`;
  }
  toString() { return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.w} ${this.h}" width="${this.w}" height="${this.h}"><defs>${this.#defs.join('')}</defs>${this.#out.join('')}</svg>`; }
}
