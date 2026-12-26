/** How a terrain sheet looks, from `look.kdl`: its themes, patterns, symbols and lettering. */
import { levers, svg } from '../shared/levers.ts';
import { KINDS, TERRAINS } from './levers.ts';

const LOOK = levers('terrain/look.kdl');
export const THEMES = ['color', 'bw'] as const;
export type ThemeName = (typeof THEMES)[number];

export const THEME = LOOK.by('theme', THEMES, l => {
  const page = l.one('page'), line = (name: string) => ({ colour: l.one(name).text(), width: l.one(name).number('width') });
  return {
    ...page.textOf(['paper', 'ink', 'halo', 'symbol']), patternSize: page.number('pattern-size'),
    grid: l.one('grid').text(), gridOpacity: l.one('grid').number('opacity'),
    coast: line('coast'), edge: line('edge'), bank: line('river-bank'), road: l.one('road').text(),
    hexRiver: { colour: l.one('hex-river').text(), bank: l.one('hex-river').text('bank'), opacity: l.one('hex-river').number('opacity') },
    contour: { ...line('contour'), ...l.one('contour').numberOf(['opacity', 'major']) },
    label: l.one('label').textOf(['region', 'place']),
    ground: l.by('ground', TERRAINS, g => g.texts() as { fill: string; pattern?: string; ink?: string }),
  };
});
export type Theme = (typeof THEME)[ThemeName];

export const NAMES = LOOK.one('names').textOf(TERRAINS);
export const TILE = LOOK.one('tile').numberOf(['cells', 'least', 'most']);
export const PATTERNS = Object.fromEntries(LOOK.all('pattern').map(l => [l.text(), svg(String(l.values()[1]))]));
export const SYMBOLS: Record<string, { svg: string; legend?: string }> = Object.fromEntries(LOOK.all('symbol').map(l => [l.text(), { svg: svg(String(l.values()[1])), legend: l.texts().legend }]));
export const LABEL = LOOK.one('label').numberOf(['region', 'place']);
export const SYMBOL_MM = LOOK.one('symbol-size').number();
export const SMOOTH_CONTOURS = LOOK.one('contours').number('per-simplify');
export const LEAST_CONTOUR = LOOK.one('least-contour').numberOf(KINDS);
