table.level('A megadungeon level');
const box = (code, x, y, w, h, o = {}) => table.room(code, { at: [x, y], size: [w, h], ...o });
const each = (rows) => rows.forEach((r) => box(...r));
// the cleft: a canyon the level is broken by, wide enough to walk, crossed wherever two halves meet
const run = [[2, -1.5], [7, 5.5], [11, 9.3], [17, 11.9], [23, 12.4], [28.6, 14.5], [30.2, 19], [30, 25], [32.5, 29.5], [37, 31.8], [41.5, 33]];
const side = (s) => run.map((p, i) => { const a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]), w = (i % 2 ? .75 : 1.1) * s; return [p[0] - ((b[1] - a[1]) / d) * w, p[1] + ((b[0] - a[0]) / d) * w]; });
table.room('M.71', { shape: 'cave', points: [...side(1), ...side(-1).reverse()], key: [22.5, 12.5], name: 'The Cleft' });
// north: the gate hall and its cells, the court, the vaults behind the apsed hall
each([['M.1', 12, 5, 8, 1], ['M.2', 12, 3, 2, 2], ['M.3', 15, 2, 2, 3], ['M.4', 14, 6, 2, 2], ['M.5', 17, 6, 2, 2],
  ['M.6', 24, 4, 4, 4, { shape: 'diamond' }], ['M.7', 25, 1, 2, 2], ['M.8', 29, 5, 2, 2], ['M.9', 21, 5, 2, 2], ['M.10', 25, 9, 2, 2],
  ['M.11', 33, 1, 3, 3], ['M.12', 36, 1, 2, 2], ['M.13', 38, 1, 2, 3], ['M.14', 36, 3, 2, 3], ['M.15', 33, 4, 3, 2], ['M.16', 38, 4, 2, 2], ['M.17', 33, 6, 6, 4, { shape: 'apse', turn: 180 }], ['M.44', 37, 12, 3, 3, { shape: 'octagon' }]]);
// west: a cloister round its garth, the chapter house, the crypts
each([['M.18', 0, 10, 3, 2], ['M.19', 3, 10, 3, 2], ['M.20', 6, 10, 3, 2], ['M.21', 7, 12, 2, 3], ['M.22', 7, 15, 2, 2], ['M.23', 6, 17, 3, 2], ['M.24', 3, 17, 3, 2], ['M.24a', 0, 17, 3, 2], ['M.18b', 0, 15, 2, 2], ['M.18c', 0, 12, 2, 3], ['M.18a', 2, 12, 5, 5],
  ['M.25', -1, 21, 5, 5, { shape: 'octagon' }], ['M.26', -1, 27, 4, 3, { shape: 'round' }], ['M.27', -1, 31, 3, 3, { shape: 'round' }], ['M.28', -1, 35, 3, 3, { shape: 'round' }], ['M.38', 5, 20, 6, 6], ['M.69', 6, 26, 3, 2]]);
table.more('M.69', { at: [6, 28], size: [1, 1] });
// the crossing and its eight
each([['M.29', 17, 20, 6, 6, { shape: 'octagon' }], ['M.30', 18, 16, 4, 2], ['M.31', 25, 21, 2, 4], ['M.32', 18, 28, 4, 2], ['M.33', 13, 21, 2, 4], ['M.34', 24, 16, 3, 3, { shape: 'diamond' }], ['M.35', 24, 27, 3, 3, { shape: 'diamond' }], ['M.36', 13, 27, 3, 3, { shape: 'diamond' }], ['M.37', 13, 16, 3, 3, { shape: 'diamond' }]]);
// east: the great cave and the caves off it
table.room('M.39', { shape: 'cave', points: [[33, 18], [35.5, 16.8], [38, 17.2], [40, 19], [39.6, 22], [37, 23.4], [34, 23], [32.6, 20.6]] });
each([['M.40', 32.5, 24.8, 3, 2, { shape: 'cave' }], ['M.41', 39, 25, 2, 3, { shape: 'cave' }], ['M.42', 35.8, 26, 3, 3, { shape: 'cave' }], ['M.43', 33, 13, 2, 2, { shape: 'cave' }]]);
table.rock({ shape: 'cave', at: [36, 19.2], size: [1.4, 1.2] });
// south: two warrens, the gallery, the shrines
each([['M.45', 3, 33, 3, 3], ['M.46', 6, 33, 2, 2], ['M.47', 8, 33, 2, 2], ['M.48', 10, 33, 2, 3], ['M.49', 3, 36, 3, 2], ['M.50', 6, 35, 2, 3], ['M.51', 8, 35, 2, 3], ['M.52', 10, 36, 2, 2],
  ['M.59', 14, 33, 2, 3], ['M.60', 16, 33, 3, 2], ['M.61', 19, 33, 2, 4, { shape: 'apse', turn: 180 }], ['M.62', 21, 33, 4, 3], ['M.63', 25, 33, 2, 2], ['M.64', 27, 33, 3, 3],
  ['M.53', 32, 35, 2, 2], ['M.54', 34, 35, 3, 2], ['M.55', 37, 35, 2, 3], ['M.56', 32, 37, 2, 2], ['M.57', 34, 37, 3, 2], ['M.58', 37, 38, 2, 3], ['M.56a', 32, 39, 2, 2], ['M.57a', 34, 39, 2, 2], ['M.57b', 36, 39, 1, 2], ['M.70', 36, 43, 2, 2],
  ['M.65', 13, 38, 1, 6], ['M.67', 20, 43, 3, 2, { shape: 'round' }], ['M.68', 19, 39, 3, 1]]);
table.room('M.66', { points: [[15, 41], [17, 41], [17, 42], [18, 42], [18, 44], [16, 44], [16, 45], [15, 45]] });
table.more('M.68', { at: [19, 40], size: [1, 2] });

const ways = (list) => list.forEach(([a, b, o]) => table.way(a, b, typeof o === 'object' ? o : { door: o ?? 'door' }));
// north
ways([['M.1', 'M.2'], ['M.1', 'M.3'], ['M.1', 'M.4'], ['M.1', 'M.5'], ['M.4', 'M.5', 'secret'], ['M.1', 'M.9', { from: 'e', to: 'w' }], ['M.6', 'M.9', { doors: [null, 'arch'], from: 'w', to: 'e' }], ['M.6', 'M.8', { doors: [null, 'arch'], from: 'e', to: 'w' }], ['M.6', 'M.7', { doors: [null, 'door'], from: 'n', to: 's' }], ['M.6', 'M.10', { doors: [null, 'arch'], from: 's', to: 'n' }],
  ['M.8', 'M.15', { from: 'e', to: 'w', door: 'double' }], ['M.11', 'M.15'], ['M.11', 'M.12'], ['M.12', 'M.13'], ['M.13', 'M.16'], ['M.14', 'M.16', 'locked'], ['M.14', 'M.15', 'secret'], ['M.14', 'M.17', 'double'], ['M.17', 'M.44', { line: [[38.5, 6.5], [40.5, 6.5], [40.5, 10.5], [38.5, 10.5], [38.5, 12.5]], door: 'door' }]]);
// the cleft's crossings
ways([['M.1', 'M.71', { from: 's', doors: ['portcullis', null], rough: true }], ['M.20', 'M.71', { from: 'n', doors: ['door', null], rough: true }], ['M.10', 'M.71', { from: 's', doors: ['door', null] }], ['M.30', 'M.71', { from: 'n', doors: ['door', null] }],
  ['M.17', 'M.71', { line: [[35.5, 9.5], [35.5, 11.5], [28.5, 11.5], [28.5, 14.5]], doors: ['door', null] }], ['M.34', 'M.71', { from: 'e', rough: true }], ['M.31', 'M.71', { from: 'e', doors: ['arch', null] }], ['M.39', 'M.71', { from: 'w', rough: true }], ['M.35', 'M.71', { from: 'e', rough: true }], ['M.40', 'M.71', { from: 'w', rough: true }]]);
// west
ways([['M.18', 'M.19'], ['M.19', 'M.20'], ['M.20', 'M.21'], ['M.21', 'M.22'], ['M.22', 'M.23'], ['M.23', 'M.24'], ['M.24', 'M.24a'], ['M.24a', 'M.18b'], ['M.18b', 'M.18c'], ['M.18c', 'M.18'], ['M.19', 'M.18a', 'arch'], ['M.24', 'M.18a', 'arch'],
  ['M.24a', 'M.25', { from: 's', to: 'n', door: 'door' }], ['M.25', 'M.26', { from: 's', to: 'n', door: 'locked' }], ['M.26', 'M.27', { from: 's', to: 'n' }], ['M.27', 'M.28', { from: 's', to: 'n' }], ['M.28', 'M.49', { from: 'e', to: 'w', door: 'door' }],
  ['M.25', 'M.38', { from: 'e', to: 'w', door: 'door' }], ['M.38', 'M.33', { from: 'e', to: 'w', door: 'arch' }], ['M.38', 'M.69', 'secret'], ['M.38', 'M.37', { from: 'n', to: 'w', doors: ['door', null] }]]);
// the crossing: four straight ways and four on the slant
ways([['M.29', 'M.30', { from: 'n', door: 'door' }], ['M.29', 'M.31', { from: 'e', door: 'door' }], ['M.29', 'M.32', { from: 's', door: 'door' }], ['M.29', 'M.33', { from: 'w', door: 'door' }],
  ['M.29', 'M.34', { line: [[21.5, 21.5], [25.5, 17.5]], doors: ['door', null] }], ['M.29', 'M.35', { line: [[21.5, 24.5], [25.5, 28.5]], doors: ['door', null] }], ['M.29', 'M.36', { line: [[18.5, 24.5], [14.5, 28.5]], doors: ['door', null] }], ['M.29', 'M.37', { line: [[18.5, 21.5], [14.5, 17.5]], doors: ['door', null] }]]);
// east
ways([['M.44', 'M.39', { from: 's', to: 'n', doors: ['door', null], rough: true }], ['M.39', 'M.43', { from: 'n', to: 's', rough: true }], ['M.39', 'M.40', { rough: true, to: 'n' }], ['M.39', 'M.42', { rough: true, to: 'n' }], ['M.39', 'M.41', { rough: true, to: 'n' }], ['M.41', 'M.42', { rough: true }]]);
// south
ways([['M.45', 'M.46'], ['M.46', 'M.47'], ['M.47', 'M.48'], ['M.45', 'M.49'], ['M.49', 'M.50'], ['M.50', 'M.51'], ['M.51', 'M.52'], ['M.48', 'M.52'], ['M.46', 'M.50', 'secret'],
  ['M.59', 'M.60'], ['M.60', 'M.61', 'arch'], ['M.61', 'M.62', 'arch'], ['M.62', 'M.63'], ['M.63', 'M.64'],
  ['M.53', 'M.54'], ['M.54', 'M.55'], ['M.53', 'M.56'], ['M.54', 'M.57'], ['M.55', 'M.58'], ['M.56', 'M.56a'], ['M.56a', 'M.57a'], ['M.57a', 'M.57b', 'secret'], ['M.57b', 'M.58', 'secret'],
  ['M.32', 'M.61', { from: 's', to: 'n', door: 'arch' }], ['M.36', 'M.48', { from: 's', to: 'n', doors: [null, 'door'] }], ['M.36', 'M.59', { from: 's', to: 'n', doors: [null, 'door'], join: true }], ['M.64', 'M.53', { from: 'e', to: 'w', door: 'arch' }],
  ['M.59', 'M.65', { from: 's', to: 'n', door: 'door' }], ['M.65', 'M.66', { door: 'door', from: 'e', to: 'w' }], ['M.66', 'M.67', { door: 'door', from: 'e', to: 'w' }], ['M.66', 'M.68', { door: 'door', from: 'n', to: 'w' }], ['M.61', 'M.68', { from: 's', to: 'n', doors: ['secret', 'door'] }], ['M.58', 'M.70', { from: 's', to: 'n', door: 'locked' }], ['M.67', 'M.70', { from: 'e', to: 'w', door: 'door' }]]);
// off the map
table.way('M.1', [19.5, -1.5], { from: 'n' }); table.way('M.44', [42.5, 13.5], { from: 'e' });
table.exit('M.7', 'the level above', 'stairs-up', [25.5, 1.6]); table.exit('M.70', 'the level below', 'stairs-down', [37.4, 44.4]);
// what stands in them
for (const [x, y] of [[3, 13], [6, 13], [3, 16], [6, 16]]) table.mark('pillar', [x, y], { size: .7 });
table.mark('fountain', [4.5, 15.5]); table.mark('statue', [20, 21.4]); for (const [x, y] of [[18.8, 22], [21.2, 22], [18.8, 24.6], [21.2, 24.6]]) table.mark('pillar', [x, y], { size: .6 });
for (const [x, y] of [[6.5, 21.5], [9.5, 21.5], [6.5, 24.5], [9.5, 24.5]]) table.mark('pillar', [x, y], { size: .7 });
table.mark('altar', [36, 8.8]); table.mark('altar', [20, 36.2]); table.mark('pool-filled', [38, 21.2], { size: 1.6 });
for (const y of [31.6, 35.6]) table.mark('coffin', [.5, y + .3]); table.mark('chest', [8.4, 27.4]); table.mark('coffin', [2, 28]);
