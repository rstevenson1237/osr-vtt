// The KDL content files as typed catalogs. Labels, colours, hints and shortcuts all come from content/.
import toolsKdl from '../../content/tools.kdl';
import sitesKdl from '../../content/sites.kdl';
import terrainKdl from '../../content/terrain.kdl';
import tablesKdl from '../../content/tables.kdl';
import rulesKdl from '../../content/rules.kdl';
import type { Field } from './model';
import { MARK_GROUPS, MARK_LINE, type Mark } from '../map/catalog';
import { SYMBOLS as MAP_ART } from 'artgen-mapgen/map/symbols.js';

export type MapKind = 'square' | 'hex';
export type ToolId =
  | 'select' | 'room' | 'corridor' | 'cave' | 'wall' | 'erase' | 'door' | 'symbol' | 'key' | 'text' | 'pen'
  | 'measure' | 'fog' | 'terrain' | 'road' | 'river' | 'site';
export interface Tool { id: ToolId; label: string; key: string; on: string[]; hint: string; hintHex?: string }

export const TOOL_GROUPS: Tool[][] = toolsKdl.map((g) => g.children.map((t) => ({
  id: t.args[0], label: t.props.label, key: t.props.key, on: t.props.on.split(' '), hint: t.props.hint, hintHex: t.props['hint-hex'],
})));
export const TOOLS = TOOL_GROUPS.flat();
export const toolsFor = (kind: MapKind) => TOOL_GROUPS.map((g) => g.filter((t) => t.on.includes(kind))).filter((g) => g.length);

export { DOORS, doorKind, LOOKS, OFTEN, type DoorKind, type Look, type MapColours } from '../map/catalog';

export interface Art { id: string; label: string; svg: string }
const markSvg = (m: Mark) => m.parts.map(({ how, d }) => `<path d="${d}" fill="${how === 'solid' ? '{ink}' : how === 'line' ? 'none' : '{fill}'}"${how === 'line' || how === 'blank' ? ` stroke="{ink}" stroke-width="${MARK_LINE}" stroke-linejoin="round" stroke-linecap="round"` : ''}/>`).join('');
export const SYMBOL_GROUPS = MARK_GROUPS.map((g) => ({ label: g.label, items: g.items.map((s): Art => ({ id: s.id, label: s.label, svg: markSvg(s) })) }));
export const SYMBOLS = SYMBOL_GROUPS.flatMap((g) => g.items);
export const SITES: Art[] = sitesKdl.map((s) => ({ id: s.args[0], label: s.props.label, svg: (MAP_ART as Record<string, { svg: string }>)[s.props.art]!.svg }));

export interface Terrain { id: string; label: string; color: string; ink: string; glyphs: string[] }
export const TERRAIN_FAMILIES = terrainKdl.map((f) => ({
  label: f.args[0] as string,
  items: f.children.map((t): Terrain => ({ id: t.args[0], label: t.props.label, color: t.props.color, ink: t.props.ink, glyphs: t.props.glyphs.split(' ') })),
}));
export const TERRAIN = new Map(TERRAIN_FAMILIES.flatMap((f) => f.items).map((t) => [t.id, t]));

export interface Table { id: string; name: string; rows: { text: string; weight: number }[] }
export const STARTER_TABLES: Table[] = tablesKdl.map((t, i) => ({
  id: `starter-${i}`, name: t.args[0], rows: t.children.map((r) => ({ text: r.args[0], weight: r.props.weight ?? 1 })),
}));

export interface Ruleset { id: string; label: string; hint: string; fields: Field[] }
export const RULES: Ruleset[] = rulesKdl.map((r) => ({
  id: r.args[0], label: r.props.label, hint: r.props.hint,
  fields: r.children.map((f): Field => ({ id: f.args[0], label: f.props.label, type: f.props.type, start: f.props.start, ...(f.props.on ? { on: f.props.on } : {}) })),
}));
