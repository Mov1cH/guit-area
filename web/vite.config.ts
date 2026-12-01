/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

/**
 * Isolation cross-origin (mêmes en-têtes que vercel.json) : permet SharedArrayBuffer et les threads
 * WebAssembly du moteur d'analyse dans le navigateur. Dev et preview les servent aussi, pour tester
 * exactement ce que le site statique servira.
 */
const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  server: {
    port: 5173,
    headers: isolationHeaders,
    proxy: { '/api': { target: 'http://localhost:8000', changeOrigin: true } },
  },
  preview: { port: 4173, headers: isolationHeaders },
  build: { chunkSizeWarningLimit: 900 },
  // Worker d'analyse en module ES (type: 'module') : nécessaire au découpage (onnxruntime-web chargé à part).
  worker: { format: 'es' },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    exclude: ['node_modules', 'dist', 'e2e'],
  },
});
