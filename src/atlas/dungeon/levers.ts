/** A dungeon's levers, from `levers.kdl`. */
import { levers } from '../shared/levers.ts';

const L = levers('dungeon/levers.kdl');
export const WALL = L.one('wall').number(), HATCH_BAND = L.one('hatch-band').number(), OPENING = L.one('opening').number();
export const FADE = L.one('fade').number(), EXIT_INSET = L.one('exit-inset').number();
export const CAVE = L.one('cave').numberOf(['radius', 'two', 'three', 'five', 'random']);
export const NATURAL = L.one('natural').numberOf(['least', 'long', 'middling', 'short']);
export const HULL = L.one('hull').numberOf(['timber', 'clear', 'bow', 'stern', 'transom', 'curve', 'plank']);
export const LABEL = { page: L.one('label').numberOf(['room', 'note']), offPage: L.one('label-off-page').numberOf(['room', 'note']) };
export const SYMBOL_MM = L.one('symbol').number();

/** What `check` can find. Its message may change; its id does not. */
export const FINDINGS = [
  'outline-crosses', 'no-floor', 'off-sheet', 'rooms-overlap', 'end-in-room', 'reenters-room', 'through-room', 'corridors-cross', 'passages-tangle', 'way-no-passage',
  'wall-too-short', 'connection-off-wall', 'door-off-wall', 'doors-stacked', 'outside-bounds', 'in-keep-out', 'outside-hull', 'note-off-floor', 'marks-overlap', 'label-overlap',
] as const;
export type Finding = (typeof FINDINGS)[number];
export const SEVERITY = L.by('finding', FINDINGS, l => l.values()[1] as 'error' | 'warning' | 'off');
