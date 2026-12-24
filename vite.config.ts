import { defineConfig } from 'vite';
import { fillPage } from './src/page.ts';

export default defineConfig({
  base: './', // works at any address, including a GitHub Pages subfolder
  build: { chunkSizeWarningLimit: 800 }, // three.js is most of the bundle
  plugins: [{ name: 'fill-page', transformIndexHtml: { order: 'pre', handler: fillPage } }],
});
