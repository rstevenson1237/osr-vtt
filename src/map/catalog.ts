// What a map can hold and the looks it can be drawn in, from content/. Everything in this folder runs without a browser,
// since a book draws its maps with it too.
import doorsKdl from '../../content/doors.kdl';
import symbolsKdl from '../../content/symbols.kdl';
import looksKdl from '../../content/looks.kdl';
import terrainKdl from '../../content/terrain.kdl';
import townKdl from '../../content/town.kdl';

export interface DoorKind { id: string; label: string; sight: 'open' | 'always' }
export const DOORS: DoorKind[] = doorsKdl.map((d) => ({ id: d.args[0], label: d.props.label, sight: d.props.sight }));
export const doorKind = (id: string) => DOORS.find((d) => d.id === id) ?? DOORS[0]!;

/** A drawing in a square from -10 to 10, its parts laid down in order. */
export interface Mark { id: string; label: string; secret: boolean; parts: { how: 'line' | 'solid' | 'blank' | 'paper'; d: string }[] }
/** A drawing as content/ writes it. */
export const drawingOf = (n: { children: { name: string; args: any[] }[] }): Mark['parts'] => n.children.map((p) => ({ how: p.name as 'line', d: p.args[0] }));
export const MARK_GROUPS = symbolsKdl.filter((n) => n.name === 'group').map((g) => ({
  label: g.args[0] as string,
  items: g.children.map((s): Mark => ({ id: s.args[0], label: s.props.label, secret: !!s.props.secret, parts: drawingOf(s) })),
}));
export const MARKS = new Map(MARK_GROUPS.flatMap((g) => g.items).map((s) => [s.id, s]));
export const OFTEN: string[] = symbolsKdl.find((n) => n.name === 'often')!.args;
/** How thick a mark's lines are, on its own square of 20. */
export const MARK_LINE = 1.3;

export interface MapColours {
  paper: string; rock: string; /** Empty for none. */ hatch: string; floor: string; wall: string; grid: string; ink: string; select: string; fog: string;
  /** Hatching over all the rock, not only along the walls. */
  full?: boolean;
  /** Hatching half as large. */
  fine?: boolean;
  /** How thick the walls are, where 1 is the usual. */
  thick?: number;
  /** Squares drawn over the rock as strongly as over the floors. */
  squares?: boolean;
  /** Open country drawn as hexes, one square across each. */
  hexes?: boolean;
  water?: string; sky?: string; deck?: string;
}
export interface Look { id: string; label: string; scheme: 'light' | 'dark'; font: string; ui: Record<string, string>; map: MapColours }
export const LOOKS: Look[] = looksKdl.map((l) => ({
  id: l.args[0], label: l.props.label, scheme: l.props.scheme, font: l.props.font,
  ui: l.children.find((c) => c.name === 'ui')!.props,
  map: l.children.find((c) => c.name === 'map')!.props as unknown as MapColours,
}));

export interface Terrain { id: string; label: string; color: string; ink: string; glyphs: string[];
  /** Trees stand on it, and hide what is behind them. */
  trees?: boolean }
export const TERRAIN_FAMILIES = terrainKdl.map((f) => ({
  label: f.args[0] as string,
  items: f.children.map((t): Terrain => ({ id: t.args[0], label: t.props.label, color: t.props.color, ink: t.props.ink, glyphs: t.props.glyphs.split(' '), ...(f.args[0] === 'Woods' || f.args[0] === 'Evergreen' || f.args[0] === 'Jungle' ? { trees: true } : {}) })),
}));
export const TERRAIN = new Map(TERRAIN_FAMILIES.flatMap((f) => f.items).map((t) => [t.id, t]));
/** Ground that is water: a coast runs wherever it meets any other. */
export const WET = new Set(['water', 'deep-water', 'reefs']);

/** What a town is made of, from content/town.kdl. */
export interface Building { id: string; label: string; roof: string; form: 'gable' | 'hip' | 'flat' | 'tent' | 'ruin' | 'cut' | 'under';
  /** It sees over walls and roofs. */
  tall?: boolean }
export interface Rampart { id: string; label: string; feet: number; /** Nobody sees or steps through it. */ stops: boolean }
export interface Paving { id: string; label: string; color: string; edge: string }
export interface TownGround { id: string; label: string; color: string; marks: string; /** Laid out by people, so its edges are straight. */ built?: boolean }
const made = <T>(what: string) => new Map((townKdl as any[]).filter((n) => n.name === what).map((n) => [String(n.args[0]), { id: String(n.args[0]), ...n.props } as T]));
export const BUILDINGS = made<Building>('building'), RAMPARTS = made<Rampart>('wall'), PAVINGS = made<Paving>('paving'), TOWN_GROUNDS = made<TownGround>('ground');
export const isGround = (id: string) => TERRAIN.has(id) || TOWN_GROUNDS.has(id);
export const groundLabel = (id: string) => TERRAIN.get(id)?.label ?? TOWN_GROUNDS.get(id)?.label ?? id;
/** Rock that nothing has been cut out of. */
export const SOLID = 'solid';
