/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_USE_FIXTURE?: string;
  /** `browser` (défaut) : analyse dans le navigateur ; `server` : moteur Python via /api. */
  readonly VITE_ANALYSIS_MODE?: 'browser' | 'server';
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
