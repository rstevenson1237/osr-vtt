/** A module's levers and assets, read from its KDL. A lever that is missing or of the wrong kind is an error that names the file and the lever. */
import { parseKdl, type Node, type Value } from './kdl.ts';
import { source } from './source.ts';

const camel = (name: string): string => name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

export class Levers {
  private readonly where: string;
  private readonly node: Node;
  constructor(where: string, node: Node) { this.where = where; this.node = node; }

  private no(what: string): never { throw new Error(`${this.where}: ${what}`); }
  private read(v: Value | undefined, what: string, kind: 'number' | 'string'): Value {
    return typeof v === kind ? v! : this.no(`${what} is ${v === undefined ? 'missing' : `not ${kind === 'number' ? 'a number' : 'text'}`}`);
  }

  /** Every child of a name, or the one. */
  all(name: string): Levers[] { return this.node.children.filter(n => n.name === name).map(n => new Levers(`${this.where}, ${[name, ...n.args.slice(0, 1)].join(' ')}`, n)); }
  one(name: string): Levers { return this.all(name)[0] ?? this.no(`${name} is missing`); }
  /** The node's own value, or a property's. */
  text(prop?: string): string { return this.read(prop === undefined ? this.node.args[0] : this.node.props[prop], prop ?? 'its value', 'string') as string; }
  number(prop?: string): number { return this.read(prop === undefined ? this.node.args[0] : this.node.props[prop], prop ?? 'its value', 'number') as number; }
  /** Every value on the node, in order. */
  values(): Value[] { return this.node.args; }
  /** Every property, by its name in camel case. */
  numbers(): Record<string, number> { return Object.fromEntries(Object.keys(this.node.props).map(k => [camel(k), this.number(k)])); }
  texts(): Record<string, string> { return Object.fromEntries(Object.entries(this.node.props).map(([k, v]) => [camel(k), String(v)])); }
  /** The properties, one for each of `kinds`. */
  numberOf<K extends string>(kinds: readonly K[]): Record<K, number> { return Object.fromEntries(kinds.map(k => [k, this.number(k)])) as Record<K, number>; }
  textOf<K extends string>(kinds: readonly K[]): Record<K, string> { return Object.fromEntries(kinds.map(k => [k, this.text(k)])) as Record<K, string>; }
  /** The children `name "kind" …`, one for each of `kinds`. */
  by<K extends string, T>(name: string, kinds: readonly K[], read: (l: Levers) => T): Record<K, T> {
    const held = new Map(this.all(name).map(l => [String(l.node.args[0]), l]));
    return Object.fromEntries(kinds.map(k => [k, read(held.get(k) ?? this.no(`${name} "${k}" is missing`))])) as Record<K, T>;
  }
}

/** The levers of a file, named from the atlas's own folder. */
export function levers(file: string): Levers {
  try { return new Levers(file, { name: file, args: [], props: {}, children: parseKdl(source(file)), line: 0 }); } catch (e) { throw new Error(`${file}, ${(e as Error).message}`); }
}
/** An SVG asset as it is drawn: written in the KDL with ' for its quotes. */
export const svg = (asset: string): string => asset.replaceAll("'", '"');
