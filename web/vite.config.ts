/// <reference types="vitest" />
import { defineConfig, type Connect, type Plugin } from 'vite';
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

/**
 * Pages qui intègrent le lecteur YouTube officiel : sans COEP (sinon l'iframe est bloquée) et avec
 * un référent d'origine (exigé par le lecteur intégré). Même règle que vercel.json.
 */
export const EMBED_PATH = /^\/(youtube\/|learn\/youtube-)/;

function isolation(): Plugin {
  const mw: Connect.NextHandleFunction = (req, res, next) => {
    if (EMBED_PATH.test(req.url ?? '')) res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    else for (const [k, v] of Object.entries(isolationHeaders)) res.setHeader(k, v);
    next();
  };
  return {
    name: 'guitarea-isolation',
    configureServer: (server) => void server.middlewares.use(mw),
    configurePreviewServer: (server) => void server.middlewares.use(mw),
  };
}

export default defineConfig({
  plugins: [react(), isolation()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:8000', changeOrigin: true } },
  },
  preview: { port: 4173 },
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
