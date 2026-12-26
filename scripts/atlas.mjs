// Brings the map modules over from setting_builder, which writes them: `npm run atlas -- ../setting_builder`.
// Takes what the files named in WANTED reach, with their KDL and contracts, and says in src/atlas/copied.json where each came from.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const WANTED = ['dungeon/spec.ts', 'dungeon/layout.ts', 'terrain/spec.ts', 'terrain/generate.ts', 'terrain/hexes.ts'];
const OURS = 'shared/source.ts'; // reads the KDL, which a browser does in its own way
const repo = process.argv[2] ?? '../setting_builder', from = join(repo, 'tools/atlas'), to = new URL('../src/atlas/', import.meta.url).pathname;
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
if (git('status', '--porcelain', '--', 'tools/atlas')) throw new Error(`${from} has changes that are not committed`);

const files = new Map();
const take = (file) => {
  if (files.has(file) || file === OURS) return;
  const text = readFileSync(join(from, file), 'utf8');
  files.set(file, text);
  if (!file.endsWith('.ts')) return;
  for (const [, path] of text.matchAll(/from '(\.[^']+)'/g)) take(normalize(join(dirname(file), path)));
  for (const [, kdl] of text.matchAll(/levers\('([^']+\.kdl)'\)/g)) take(kdl);
  if (!file.startsWith('shared/')) take(`${dirname(file)}/Contract.md`);
};
WANTED.forEach(take);

const own = readFileSync(join(to, OURS), 'utf8');
rmSync(to, { recursive: true });
for (const [file, text] of [...files, [OURS, own]]) { mkdirSync(join(to, dirname(file)), { recursive: true }); writeFileSync(join(to, file), text); }
const sum = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
writeFileSync(join(to, 'copied.json'), `${JSON.stringify({
  from: 'https://github.com/rstevenson1237/setting_builder, tools/atlas', tree: git('rev-parse', 'HEAD:tools/atlas'),
  files: Object.fromEntries([...files].sort(([a], [b]) => (a < b ? -1 : 1)).map(([file, text]) => [file, sum(text)])),
}, null, 2)}\n`);
console.log(`${files.size} files`);
