// The map file: one finished map as JSON, for a book and for the table. What is drawn is what counts. Its places, ways and
// plain words are made from the drawing each time a file is written, so they can never say something else.
import type { GameMap, Item } from '../lib/model';
import { item, list, manner, scale, str } from './items';
import { read, type Reading } from './read';

export const FORMAT = 'osr-map', VERSION = 1;
export interface Answer { must: string; answer: string; met: boolean }
export interface MapFile extends Pick<GameMap, 'name' | 'scale' | 'look' | 'around' | 'at' | 'land'>, Reading {
  format: typeof FORMAT; version: number; id: string; kind: 'dungeon' | 'terrain' | 'town';
  /** Brought over from before maps were designed here, so no brief stands behind it. */
  carried?: true;
  drawing: Item[];
  /** What its brief said it must have, and how it does. */
  answers: Answer[];
  /** The day it was approved, and whatever its keeper tells one drawing from another by. Drawing anything on the map clears it; its words made anew do not. */
  approved?: string;
}
export const isMapFile = (j: any): boolean => !!j && typeof j === 'object' && j.format === FORMAT;

const neat = (v: unknown): unknown => (typeof v === 'number' ? Math.round(v * 1000) / 1000 || 0 : Array.isArray(v) ? v.map(neat) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, neat(x)])) : v);

export function write(map: GameMap, id: string, more: Pick<MapFile, 'answers' | 'approved'> & { carried?: boolean } = { answers: [] }): MapFile {
  if (map.kind !== 'square') throw new Error('Only a map on squares can be written as a map file so far.');
  if (map.image) throw new Error('This map lies on a picture, which a map file does not hold.');
  // Everything is read from the numbers as they are written, so that reading the file gives the same words again.
  const drawing = map.items.map((i, n) => { const { o: _o, id: _id, ...rest } = i; return neat({ id: `i${n}`, ...rest, ...(i.t === 'key' && !i.note ? { note: undefined } : {}), ...(i.t === 'key' ? { link: undefined } : {}) }) as Item; });
  return { format: FORMAT, version: VERSION, id, kind: map.land?.town ? 'town' : map.land ? 'terrain' : 'dungeon', ...(more.approved ? { approved: more.approved } : {}), name: map.name, scale: map.scale, ...manner(map), ...(more.carried ? { carried: true as const } : {}), drawing, ...(neat(read({ ...map, items: drawing.map((i, n) => item(i, `i${n}`)!) })) as Reading), answers: more.answers };
}
/** The map in a file, to draw, to walk on, or to change. */
export function open(j: any): GameMap {
  if (!isMapFile(j)) throw new Error('That file does not hold a map.');
  if (j.version > VERSION) throw new Error('That map was made by a newer version of OSR VTT. Reload this page and try again.');
  const id = str(j.id, '', 60);
  return { id, name: str(j.name, id, 200) || 'Map', kind: 'square', scale: scale(j.scale, { per: 10, unit: 'feet' }), fog: { on: false, seen: {}, radius: 4 }, hexes: {}, ...manner(j), items: list(j.drawing).map((i, n) => item(i, `i${n}`)).filter((i): i is Item => !!i) };
}
/** A file as text, a line to each thing drawn, each place and each way, so that a change shows where it was made. */
export function text(f: MapFile): string {
  const rows = (k: string, v: unknown): string => (Array.isArray(v) && v.length && typeof v[0] === 'object' ? `${JSON.stringify(k)}: [\n${v.map((x) => `  ${JSON.stringify(x)}`).join(',\n')}\n ]` : `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  return `{\n${Object.entries(f).filter(([, v]) => v !== undefined).map(([k, v]) => ` ${rows(k, v)}`).join(',\n')}\n}\n`;
}
