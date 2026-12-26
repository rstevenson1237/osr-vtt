/**
 * A dungeon's file: one level of rooms, the corridors between them, the doors in the walls they share, and what stands in
 * them. A corridor's course is stated, never found: its two ends and its bends.
 *
 * Coordinates are cells (x right, y down), `scale.perCell` units each.
 */
import { above, colour, flag, held, id, list, num, oneOf, pairs, point, record, text, twice, whole, type Issue, type Shape } from '../shared/shape.ts';

/** `cave` is a rough round one, the same for the same `seed`; `poly` follows its `points`. */
export const ROOM_SHAPES = ['rect', 'circle', 'octagon', 'hexagon', 'cave', 'poly'] as const;
export const SIDES = ['n', 'e', 's', 'w'] as const;
export type Side = (typeof SIDES)[number];
export const DOOR_KINDS = ['door', 'secret', 'locked', 'portcullis', 'arch', 'double'] as const;
export type DoorKind = (typeof DOOR_KINDS)[number];
export const EXIT_KINDS = ['stairs-up', 'stairs-down', 'shaft-up', 'shaft-down', 'arrow'] as const;
export const SYMBOL_KINDS = ['altar', 'statue', 'fountain', 'throne', 'coffin', 'pit', 'pool', 'fire', 'rubble', 'trap', 'barrel', 'crate', 'bones', 'chest'] as const;
export type MarkKind = (typeof EXIT_KINDS)[number] | (typeof SYMBOL_KINDS)[number];
/** Hatching round the rooms, over the whole sheet, or nowhere. */
export const HATCHES = ['band', 'full', 'none'] as const;
export const ROCKS = ['hatch', 'solid', 'none', 'water'] as const;
export const DOOR_GLYPHS = ['bar', 'square'] as const;
export const PRESETS = ['dark', 'blueprint'] as const;
export const COLOURS = ['rock', 'floor', 'ink', 'grid', 'wall'] as const;

/** A way out of the level inside a room, by its `side` wall or `at` a point, turned `angle` degrees there, and a note of where it goes. */
export interface RoomExit { kind: (typeof EXIT_KINDS)[number]; side?: Side; at?: [number, number]; angle?: number; text?: string }
export interface Room {
  id: string; shape: (typeof ROOM_SHAPES)[number];
  /** The box it fills. */
  x: number; y: number; w: number; h: number;
  points?: number[]; seed?: number;
  /** An octagon's corners, as a share of its shorter side. */
  cut?: number;
  label?: string;
  /** Under the sky. */
  fill?: 'open';
  flooded?: boolean;
  exits?: RoomExit[];
}
/** Where a corridor ends: at a room's wall, on another corridor, or at a point where it leaves the level. */
export type End = { room: string; port: [number, number] } | { corridor: string; near: [number, number] } | { at: [number, number]; exit: { text: string } };
/** A corridor from end to end by its bends, `width` cells across; a `natural` one has rough walls. A door stands where it leaves each end. */
export interface Corridor { id: string; from: End; to: End; via: number[]; width: number; doors: [DoorKind | null, DoorKind | null]; style?: 'natural' }
/** A door or an opening in the wall two rooms share. */
export interface Connection { a: string; b: string; at: [number, number]; kind: DoorKind | 'open' }
/** Rooms whose squares are turned `angle` degrees, crossing at `at`. */
export interface TurnedGrid { rooms: string[]; angle: number; at: [number, number] }

export interface Style {
  preset?: (typeof PRESETS)[number];
  hatch?: (typeof HATCHES)[number]; rock?: (typeof ROCKS)[number]; doors?: (typeof DOOR_GLYPHS)[number];
  /** The walls' thickness, as a factor. */
  wall?: number;
  palette?: Partial<Record<(typeof COLOURS)[number], string>>;
}

export interface DungeonSpec {
  id: string;
  cols: number;
  rows: number;
  /** Squares of `size` cells, over the floors or the whole sheet. */
  grid: { size: number; clip: 'floor' | 'all' };
  scale: { perCell: number; unit: string };
  style: Style;
  legend?: boolean | null;
  rooms: Room[];
  corridors: Corridor[];
  connections: Connection[];
  overlay: { symbols: { kind: (typeof SYMBOL_KINDS)[number]; x: number; y: number }[] };
  /** The line the level stays inside. */
  bounds?: number[];
  /** Rock no floor may cross. */
  areas?: { points: number[] }[];
  grids?: TurnedGrid[];
  /** The ship the rooms stand in, by the way its bow points. */
  hulls?: { bow: Side }[];
}

const END: Shape = (v, at, faults) => {
  const e = (v ?? {}) as Record<string, unknown>;
  record('room' in e ? { room: text, port: point } : 'corridor' in e ? { corridor: text, near: point } : { at: point, exit: record({ text }) })(v, at, faults);
};
const EXIT: Shape = (v, at, faults) => {
  record({ kind: oneOf(EXIT_KINDS), ...((v as RoomExit)?.at ? {} : { side: oneOf(SIDES) }) }, { at: point, angle: num(), text })(v, at, faults);
};
const SHAPE: Shape = record({
  id, cols: whole(4, 160), rows: whole(4, 160), grid: record({ size: whole(1, 160), clip: oneOf(['floor', 'all']) }), scale: record({ perCell: above(0), unit: text }),
  style: record({}, { preset: oneOf(PRESETS), hatch: oneOf(HATCHES), rock: oneOf(ROCKS), doors: oneOf(DOOR_GLYPHS), wall: above(0), palette: record({}, Object.fromEntries(COLOURS.map(c => [c, colour]))) }),
  rooms: list((v, at, faults) => record({ id, shape: oneOf(ROOM_SHAPES), x: num(), y: num(), w: above(0), h: above(0), ...((v as Room)?.shape === 'poly' && { points: pairs(3) }) },
    { cut: num(0.05, 0.5), seed: num(), label: text, fill: oneOf(['open']), flooded: flag, exits: list(EXIT) })(v, at, faults)),
  corridors: list(record({ id, from: END, to: END, via: pairs(1), width: above(0), doors: list(oneOf([null, ...DOOR_KINDS])) }, { style: oneOf(['natural']) })),
  connections: list(record({ a: text, b: text, at: point, kind: oneOf(['open', ...DOOR_KINDS]) })),
  overlay: record({ symbols: list(record({ kind: oneOf(SYMBOL_KINDS), x: num(), y: num() })) }),
}, {
  legend: oneOf([true, false, null]), bounds: pairs(3), areas: list(record({ points: pairs(3) })),
  grids: list(record({ rooms: list(text), angle: num(), at: point })), hulls: list(record({ bow: oneOf(SIDES) })),
});

/** The corridors a corridor's ends join. */
const joins = (c: Corridor): string[] => [c.from, c.to].flatMap(e => ('corridor' in e ? [e.corridor] : []));

/** What is wrong with a dungeon's file, each fault with its path; none when it holds. */
export function dungeonFaults(raw: unknown): Issue[] {
  const faults: Issue[] = [];
  SHAPE(raw, '', faults);
  if (faults.length) return faults;
  const m = raw as DungeonSpec, rooms = new Set(m.rooms.map(r => r.id)), corridors = new Map(m.corridors.map(c => [c.id, c]));
  const known = (room: string, path: string) => { if (!rooms.has(room)) faults.push({ path, message: `no room ${room}` }); };
  faults.push(...twice(m.rooms, 'rooms'), ...twice(m.corridors, 'corridors'));
  m.corridors.forEach((c, i) => (['from', 'to'] as const).forEach(side => {
    const e = c[side], at = `corridors[${i}].${side}`;
    if ('room' in e) known(e.room, `${at}.room`);
    if ('corridor' in e && !corridors.has(e.corridor)) faults.push({ path: `${at}.corridor`, message: `no corridor ${e.corridor}` });
  }));
  m.connections.forEach((c, i) => { known(c.a, `connections[${i}].a`); known(c.b, `connections[${i}].b`); });
  m.grids?.forEach((g, i) => g.rooms.forEach(r => known(r, `grids[${i}].rooms`)));
  const reaches = (c: Corridor, seen: string[]): boolean => joins(c).some(j => seen.includes(j) || !!corridors.get(j) && reaches(corridors.get(j)!, [...seen, j]));
  if (m.corridors.some(c => reaches(c, [c.id]))) faults.push({ path: 'corridors', message: 'corridors join each other in a ring; one must end at a room or a point' });
  return faults;
}

export const parseDungeon = (raw: unknown): DungeonSpec => held('dungeon', raw as DungeonSpec, dungeonFaults(raw));
