/** Random numbers that come out the same for the same seed (mulberry32). */
export class Random {
  #at: number;
  constructor(seed: number) { this.#at = seed >>> 0; }
  /** From 0 up to, but never, 1. */
  next(): number {
    this.#at = (this.#at + 0x6d2b79f5) >>> 0;
    let n = Math.imul(this.#at ^ (this.#at >>> 15), this.#at | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 2 ** 32;
  }
  range(low: number, high: number): number { return low + this.next() * (high - low); }
  /** A whole number from low to high, both of them possible. */
  int(low: number, high: number): number { return low + Math.floor(this.next() * (high - low + 1)); }
}
