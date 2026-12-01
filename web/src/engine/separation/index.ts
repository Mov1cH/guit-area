/**
 * Séparation des sources dans le navigateur (optionnelle). Sans modèle en cache : repli
 * « pas de séparation » (null), comme le moteur Python sans Demucs.
 */
import type { StemName } from '../../lib/analysis';
import { resample } from '../dsp/resample';
import type { Separator } from '../types';
import { loadCachedModel } from './cache';
import { separationConfig, type SeparationConfig } from './config';
import { MODEL_SR, separateStereo, type SegmentRunner } from './htdemucs';
import { createOrtRunner } from './ort';

export { deleteCachedModel, downloadModel, fetchModelSize, isModelCached, MODEL_CACHE } from './cache';
export { separationConfig } from './config';

function toStereo44k(channels: Float32Array[], sr: number): [Float32Array, Float32Array] {
  const at = (ch: Float32Array) => (sr === MODEL_SR ? ch : resample(ch, sr, MODEL_SR));
  const left = at(channels[0]);
  const right = channels.length > 1 ? at(channels[1]) : left;
  return [left, right];
}

/** Séparateur bâti sur un exécutant de segments (ONNX réel ou faux modèle de test). */
export function separatorFromRunner(run: SegmentRunner, sources: StemName[], backend: string, device?: string): Separator {
  return async (input, onProgress, signal) => {
    const stereo = toStereo44k(input.channels, input.sampleRate);
    const out = await separateStereo(stereo, sources.length, run, onProgress, signal);
    const stems: Partial<Record<StemName, Float32Array[]>> = {};
    sources.forEach((name, i) => (stems[name] = out[i]));
    return { sampleRate: MODEL_SR, stems, backend, device };
  };
}

/** Séparateur ONNX lisant le modèle en Cache Storage ; null si rien n'est en cache. */
export function cachedModelSeparator(cfg: SeparationConfig = separationConfig()): Separator {
  return async (input, onProgress, signal) => {
    if (!cfg.modelUrl) return null;
    const model = await loadCachedModel(cfg.modelUrl);
    if (!model) return null;
    const runner = await createOrtRunner(model, { wasmPath: cfg.wasmPath });
    if (runner.sources !== null && runner.sources !== cfg.sources.length) {
      await runner.release();
      throw new Error(`Le modèle rend ${runner.sources} pistes, ${cfg.sources.length} configurées (VITE_SEPARATION_SOURCES)`);
    }
    try {
      return await separatorFromRunner(runner.run, cfg.sources, 'htdemucs-onnx', runner.backend)(input, onProgress, signal);
    } finally {
      await runner.release();
    }
  };
}
