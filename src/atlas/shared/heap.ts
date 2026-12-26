/** Indices taken in the order of their keys, the least first. A key is read when its index goes in and as others pass it. */
export class Heap {
  private readonly held: number[] = [];
  private readonly key: ArrayLike<number>;
  constructor(key: ArrayLike<number>) { this.key = key; }

  get size(): number { return this.held.length; }

  push(n: number): void {
    const { held, key } = this;
    held.push(n);
    for (let c = held.length - 1; c;) {
      const up = (c - 1) >> 1;
      if (!(key[held[c]] < key[held[up]])) break;
      [held[c], held[up]] = [held[up], held[c]]; c = up;
    }
  }

  pop(): number {
    const { held, key } = this, top = held[0], last = held.pop()!;
    if (!held.length) return top;
    held[0] = last;
    for (let c = 0; ;) {
      const l = c * 2 + 1, r = l + 1;
      let least = c;
      if (l < held.length && key[held[l]] < key[held[least]]) least = l;
      if (r < held.length && key[held[r]] < key[held[least]]) least = r;
      if (least === c) return top;
      [held[c], held[least]] = [held[least], held[c]]; c = least;
    }
  }
}
