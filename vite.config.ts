import path from 'node:path';
import { defineConfig } from 'vite';
import { taulukkokirja } from './build/vite-plugin.ts';

/** GitHub Pages project sites live under /<repo>/. Override with BASE_PATH for a custom domain. */
const base = process.env.BASE_PATH ?? '/Taulukkokirja/';

export default defineConfig({
  base,
  // No SPA fallback: the plugin serves every HTML route itself, as files exist in the build.
  appType: 'custom',
  publicDir: 'static',
  plugins: [taulukkokirja({ contentDir: path.resolve(import.meta.dirname, 'content') })],
  build: {
    target: 'es2023',
    // The formula editor chunk (MathLive, loaded when the editor opens) is about 820 kB.
    chunkSizeWarningLimit: 900,
  },
  server: {
    port: 5500,
    open: base,
  },
  preview: {
    port: 5500,
    open: base,
  },
});
