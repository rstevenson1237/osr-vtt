import { defineConfig } from 'vite';
import { kdl } from './vite.config';

/** The map's display and reader as one file for Node: osr-map.mjs, which setting_builder pins. */
export default defineConfig({
  plugins: [kdl()],
  build: { target: 'node22', outDir: 'dist-map', ssr: 'src/map/cli.ts', minify: process.env.PLAIN ? false : true, rollupOptions: { output: { entryFileNames: 'osr-map.mjs' } } },
  ssr: { noExternal: true },
});
