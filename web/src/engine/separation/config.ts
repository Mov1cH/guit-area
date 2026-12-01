/** Réglages de la séparation (variables Vite, lues à la construction). */
import type { StemName } from '../../lib/analysis';

const env: Partial<ImportMetaEnv> = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

export const HTDEMUCS_6S_SOURCES: StemName[] = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'];

export interface SeparationConfig {
  modelUrl: string | null;
  modelSizeMb: number | null;
  sources: StemName[];
  wasmPath: string | null;
}

export function separationConfig(): SeparationConfig {
  const size = Number(env.VITE_SEPARATION_MODEL_SIZE_MB);
  const sources = env.VITE_SEPARATION_SOURCES?.split(',').map((s) => s.trim()) as StemName[] | undefined;
  return {
    modelUrl: env.VITE_SEPARATION_MODEL_URL?.trim() || null,
    modelSizeMb: Number.isFinite(size) && size > 0 ? size : null,
    sources: sources?.length ? sources : HTDEMUCS_6S_SOURCES,
    wasmPath: env.VITE_ORT_WASM_PATH?.trim() || null,
  };
}
