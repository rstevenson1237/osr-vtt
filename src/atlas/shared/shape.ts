/** What a map file must hold, stated as shapes. A fault names the path it is at; a field no shape names is left alone. */

export interface Issue { path: string; message: string; id?: string }
export type Shape = (v: unknown, at: string, faults: Issue[]) => void;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const allNums = (v: unknown): v is number[] => Array.isArray(v) && v.every(isNum);
const when = (ok: (v: unknown) => boolean, message: string): Shape => (v, path, faults) => { if (!ok(v)) faults.push({ path, message }); };

export const text = when(v => typeof v === 'string', 'text');
export const flag = when(v => typeof v === 'boolean', 'true or false');
export const id = when(v => typeof v === 'string' && /^[\w.-]+$/.test(v), 'letters, digits, ., - and _ only');
export const colour = when(v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v), 'a colour #rrggbb');
export const num = (lo = -Infinity, hi = Infinity): Shape =>
  when(v => isNum(v) && v >= lo && v <= hi, lo === -Infinity ? 'a number' : hi === Infinity ? `a number from ${lo}` : `a number from ${lo} to ${hi}`);
export const above = (lo: number): Shape => when(v => isNum(v) && v > lo, `a number above ${lo}`);
export const whole = (lo: number, hi: number): Shape => when(v => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi, `a whole number from ${lo} to ${hi}`);
export const oneOf = (kinds: readonly unknown[]): Shape => when(v => kinds.includes(v), `one of ${kinds.map(k => String(k)).join(', ')}`);
export const point = when(v => allNums(v) && v.length === 2, '[x, y]');
/** A flat list of x,y pairs. */
export const pairs = (least: number): Shape => when(v => allNums(v) && v.length % 2 === 0 && v.length >= least * 2, `at least ${least} x,y pairs`);
export const list = (each: Shape): Shape => (v, at, faults) => { if (Array.isArray(v)) v.forEach((x, i) => each(x, `${at}[${i}]`, faults)); else faults.push({ path: at, message: 'a list' }); };
/** An object: the fields it must have, and those it may. */
export const record = (must: Record<string, Shape>, may: Record<string, Shape> = {}): Shape => (v, at, faults) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) { faults.push({ path: at, message: `{${[...Object.keys(must), ...Object.keys(may).map(k => `${k}?`)].join(', ')}}` }); return; }
  const o = v as Record<string, unknown>, under = at && `${at}.`;
  for (const [k, shape] of Object.entries(must)) shape(o[k], under + k, faults);
  for (const [k, shape] of Object.entries(may)) if (o[k] !== undefined) shape(o[k], under + k, faults);
};

/** The faults of a list whose entries share an id. */
export function twice(entries: { id?: unknown }[] | undefined, at: string): Issue[] {
  const seen = new Set<unknown>();
  return (Array.isArray(entries) ? entries : []).flatMap((x, i) => {
    if (x?.id === undefined) return [];
    if (seen.has(x.id)) return [{ path: `${at}[${i}].id`, message: `${x.id} is used twice` }];
    seen.add(x.id);
    return [];
  });
}

/** A file held to its shape, or an error that names every fault. */
export function held<T>(what: string, file: T, faults: Issue[]): T {
  if (faults.length) throw new Error(`invalid ${what}:\n  ${faults.map(f => `${f.path}: ${f.message}`).join('\n  ')}`);
  return file;
}
