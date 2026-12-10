import { defineConfig } from "vite";

// Node CLI, not a browser bundle. `build.ssr` selects the Node platform so
// node: built-ins stay as imports. sharp stays external (native addon).
// gifenc is pure JS and is bundled into dist/slice.js.
export default defineConfig({
  publicDir: false,
  ssr: {
    noExternal: ['gifenc'],
  },
  build: {
    ssr: 'src/slice.ts',
    outDir: 'dist',
    emptyOutDir: true,
    copyPublicDir: false,
    minify: false,
    sourcemap: true,
    target: 'node20',
    rolldownOptions: {
      external: [/^node:/, 'sharp'],
      output: {
        banner: '#!/usr/bin/env node',
        entryFileNames: 'slice.js',
      },
    },
  },
});
