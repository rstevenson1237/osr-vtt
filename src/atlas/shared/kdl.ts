/** The KDL the levers and assets are kept in: the subset tools/kdl.py reads (nodes, text and number values, properties, children, // comments). */

export type Value = string | number;
export interface Node { name: string; args: Value[]; props: Record<string, Value>; children: Node[]; line: number }

const TOKEN = /[ \t\r]+|\/\/[^\n]*|(?<end>[\n;])|(?<open>\{)|(?<close>\})|(?<eq>=)|"(?<quoted>(?:[^"\\\n]|\\.)*)"|(?<bare>[^\s\\/(){};[\]"#=]+)/y;
const NUMBER = /^-?\d+(\.\d+)?$/;

export function parseKdl(text: string): Node[] {
  const root: Node[] = [], held: Node[][] = [];
  let level = root, node: Node | null = null, key = '', line = 1;
  const wrong = (what: string): never => { throw new Error(`line ${line}: ${what}`); };
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const t = TOKEN.exec(text)?.groups ?? wrong('a character KDL does not take here');
    const { bare, quoted } = t, value = bare === undefined ? quoted?.replace(/\\(.)/g, '$1') : NUMBER.test(bare) ? +bare : bare;
    if (key && value === undefined && (t.end || t.open || t.close || t.eq)) wrong(`${key} has no value`);
    if (t.end) { node = null; if (t.end === '\n') line++; }
    else if (t.open) { if (!node) wrong('{ with no node'); held.push(level); level = node!.children; node = null; }
    else if (t.close) { level = held.pop() ?? wrong('} with no {'); node = null; }
    else if (t.eq) { const name = node?.args.pop(); if (typeof name !== 'string') wrong('= with no name'); key = name as string; }
    else if (value === undefined) continue;
    else if (!node) level.push(node = { name: String(value), args: [], props: {}, children: [], line });
    else if (key) { node.props[key] = value; key = ''; }
    else node.args.push(value);
  }
  if (held.length) wrong('a { is not closed');
  return root;
}
