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
    // MathJax and its font parts (formula editor only, loaded on first use) are large chunks.
    chunkSizeWarningLimit: 1600,
  },
  optimizeDeps: {
    // Not pre-bundled in dev: MathJax's font parts (loaded on demand from node_modules) must
    // register on the same font class the renderer imports, not on a pre-bundled copy.
    exclude: [
      '@mathjax/src',
      '@mathjax/mathjax-newcm-font',
      '@mathjax/mathjax-mhchem-font-extension',
    ],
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
