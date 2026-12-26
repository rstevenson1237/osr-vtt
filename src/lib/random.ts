// Random numbers in an order their seed fixes, for the dice and generated maps (sfc32, seeded with splitmix32).
export class Random {
  #a: number; #b: number; #c: number; #d: number;
  constructor(seed: number) {
    let s = seed | 0;
    const next = () => {
      s = (s + 0x9e3779b9) | 0;
      let z = Math.imul(s ^ (s >>> 16), 0x85ebca6b);
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
      return (z ^ (z >>> 16)) | 0;
    };
    this.#a = next(); this.#b = next(); this.#c = next(); this.#d = next();
    for (let i = 0; i < 12; i++) this.next(); // the first few are not yet well mixed
  }
  /** From 0 up to but not including 1. */
  next(): number {
    const b = this.#b, c = this.#c;
    this.#d = (this.#d + 1) | 0;
    const t = (this.#a + b + this.#d) | 0;
    this.#a = b ^ (b >>> 9);
    this.#b = (c + (c << 3)) | 0;
    this.#c = (((c << 21) | (c >>> 11)) + t) | 0;
    return (t >>> 0) / 4294967296;
  }
  /** From `min` up to but not including `max`. */
  range(min: number, max: number): number { return min + (max - min) * this.next(); }
  /** A whole number from `min` to `max`. */
  int(min: number, max: number): number { return min + Math.floor((max - min + 1) * this.next()); }
  /** One item of a list, or undefined when it is empty. */
  pick<T>(items: readonly T[]): T | undefined { return items.length ? items[Math.floor(items.length * this.next())] : undefined; }
}
