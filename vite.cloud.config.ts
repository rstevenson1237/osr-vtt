import { defineConfig } from 'vite';
import { kdl } from './vite.config';

/** Rooms and the characters in them as one file for a browser: osr-cloud.mjs, which setting_builder keeps a copy of. */
export default defineConfig({
  plugins: [kdl()], publicDir: false,
  build: { target: 'es2022', outDir: 'dist-cloud', rollupOptions: { input: 'src/lib/cloud.ts', preserveEntrySignatures: 'strict', output: { entryFileNames: 'osr-cloud.mjs' } }, chunkSizeWarningLimit: 1000 },
});
