import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';
import { kdl } from './vite.config';

/** The commit it is built from, marked where the tree holds more than that commit does. */
const commit = execSync('git describe --always --dirty --abbrev=12 --exclude=*').toString().trim();

/** The map's display and reader as one file for Node: osr-map.mjs, which setting_builder pins. */
export default defineConfig({
  plugins: [kdl()],
  define: { __COMMIT__: JSON.stringify(commit) },
  build: { target: 'node22', outDir: 'dist-map', ssr: 'src/map/cli.ts', minify: process.env.PLAIN ? false : true, rollupOptions: { output: { entryFileNames: 'osr-map.mjs' } } },
  ssr: { noExternal: true },
});
