/** How a dungeon looks, from `look.kdl`: its colours and symbols, and a map's own style over them. */
import { levers, svg } from '../shared/levers.ts';
import { DOOR_KINDS, EXIT_KINDS, PRESETS, SYMBOL_KINDS, type COLOURS, type DoorKind, type MarkKind, type Style } from './spec.ts';

const LOOK = levers('dungeon/look.kdl');
type Colours = Partial<Record<(typeof COLOURS)[number], string>>;
interface Plain { hatch: NonNullable<Style['hatch']>; rock?: Style['rock']; doors: NonNullable<Style['doors']>; wall: number; innerWall?: number }

/** A line of the look as a style: its words as text, its thicknesses as numbers. */
const styleOf = (l: typeof LOOK): Partial<Plain> => {
  const { wall, innerWall, ...words } = l.texts();
  return { ...words, ...(wall && { wall: +wall }), ...(innerWall && { innerWall: +innerWall }) } as Partial<Plain>;
};
const PLAIN = styleOf(LOOK.one('plain')) as Plain;
const PRESET = LOOK.by('preset', PRESETS, l => ({ style: styleOf(l), palette: l.one('palette').texts() as Colours }));
const COLOUR = LOOK.one('palette').textOf(['rock', 'floor', 'ink', 'paper', 'water']), LIGHT_INK = LOOK.one('palette-light-ink').textOf(['paper', 'water']), OPEN = LOOK.one('open-ground').number();

export const SYMBOLS: Record<MarkKind, { name: string; svg: string }> = LOOK.by('symbol', [...EXIT_KINDS, ...SYMBOL_KINDS], l => ({ name: l.text('name'), svg: svg(String(l.values()[1])) }));
/** The doors a legend names. */
export const LEGEND_DOORS: [DoorKind, string][] = LOOK.all('door').map(l => {
  const kind = DOOR_KINDS.find(k => k === l.text());
  if (!kind) throw new Error(`dungeon/look.kdl: no door ${l.text()}`);
  return [kind, String(l.values()[1])];
});

const channels = (hex: string): number[] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
/** From 0 (black) to 1 (white). */
const lightness = (hex: string): number => { const [r, g, b] = channels(hex); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
const lighten = (hex: string, t: number): string => `#${channels(hex).map(v => Math.round(v + (255 - v) * t).toString(16).padStart(2, '0')).join('')}`;

/** A map's look in full: its style over its preset's over the plain one, and every colour it is drawn in. */
export function lookOf(style: Style) {
  const preset = style.preset && PRESET[style.preset], own = Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined));
  const s: Plain = { ...PLAIN, ...preset?.style, ...own }, p: Colours = { ...preset?.palette, ...style.palette };
  const ink = p.ink ?? COLOUR.ink, rock = p.rock ?? COLOUR.rock, floor = p.floor ?? COLOUR.floor, wall = p.wall ?? ink, light = lightness(ink) > 0.6;
  return {
    hatch: s.hatch, rock: s.rock ?? (s.hatch === 'none' ? 'none' as const : 'hatch' as const), doors: s.doors, wall: s.wall, innerWall: s.innerWall ?? s.wall,
    colour: {
      ink, rock, floor, wall,
      paper: !light ? COLOUR.paper : p.rock && lightness(p.rock) < 0.4 ? p.rock : LIGHT_INK.paper,
      water: light ? LIGHT_INK.water : COLOUR.water, open: lighten(floor, OPEN), hatch: p.rock ?? ink,
      // walls the colour of the rock are lost against it, but not where they stand between two floors
      innerWall: wall.toLowerCase() === rock.toLowerCase() ? ink : wall,
      grid: p.grid ?? ink, /** The ink is too strong for a grid, so it is drawn faint. */ gridFaint: p.grid === undefined,
    },
  };
}
export type Look = ReturnType<typeof lookOf>;
