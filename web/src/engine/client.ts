/**
 * STUB (lot 8 « local ») — remplacé à la fusion par l'implémentation de l'agent dsp.
 * Signature du contrat (CONTRAT-AGENTS.md § Lot 8) :
 *   runAnalysis(file, onProgress, signal) → { doc (levels: {}), stems }
 * Extension proposée : 4e argument optionnel `options` (séparation consentie) et `separationSupport()`.
 *
 * Le stub ne fait aucune analyse : il calcule le SHA-256, lit la durée si le navigateur sait décoder,
 * fait défiler les étapes et renvoie la fixture du contrat adaptée (titre, durée, identifiant),
 * avec le fichier d'origine comme unique piste `other` (morceau complet, `separation: none`).
 */
import sample from '@/mocks/analysis.sample.json';
import { JOB_STEPS, type AnalysisDocument, type JobStepName, type StemName } from '@/lib/analysis';

export type ProgressFn = (step: JobStepName, fraction: number) => void;

export interface RunAnalysisOptions {
  /** Séparation des instruments (téléchargement d'un modèle, consenti par l'utilisateur). */
  separate?: boolean;
}

export interface RunAnalysisResult {
  doc: AnalysisDocument;
  stems: Partial<Record<StemName, Blob>>;
}

export interface SeparationSupport {
  available: boolean;
  backend: 'webgpu' | 'wasm' | null;
  /** Taille du modèle à télécharger une fois (Mo), si connue. */
  modelSizeMb: number | null;
}

export function separationSupport(): SeparationSupport {
  const webgpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const wasm = typeof WebAssembly === 'object';
  const backend = webgpu ? 'webgpu' : wasm ? 'wasm' : null;
  return { available: backend !== null, backend, modelSizeMb: null };
}

const abortError = () => new DOMException('Analyse annulée', 'AbortError');

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), reject(abortError())), { once: true });
  });
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function decodedDuration(buf: ArrayBuffer): Promise<number | null> {
  const Ctx = typeof window !== 'undefined' ? (window.OfflineAudioContext ?? null) : null;
  if (!Ctx) return null;
  try {
    const ctx = new Ctx(1, 1, 44100);
    const audio = await ctx.decodeAudioData(buf.slice(0));
    return audio.duration;
  } catch (e) {
    throw Object.assign(new Error('decode_failed'), { code: 'decode_failed', cause: e });
  }
}

export async function runAnalysis(file: File, onProgress: ProgressFn, signal?: AbortSignal, options: RunAnalysisOptions = {}): Promise<RunAnalysisResult> {
  onProgress('decode', 0);
  const buf = await file.arrayBuffer();
  const hex = await sha256Hex(buf);
  const duration = await decodedDuration(buf);
  onProgress('decode', 1);
  for (const step of JOB_STEPS) {
    if (step === 'decode' || step === 'levels' || step === 'encode') continue;
    if (step === 'separate' && !options.separate) continue;
    for (const f of [0, 0.5, 1]) {
      await wait(40, signal);
      onProgress(step, f);
    }
  }
  const doc = structuredClone(sample) as unknown as AnalysisDocument;
  doc.song = { id: `sha256:${hex}`, title: file.name.replace(/\.[^.]+$/, ''), durationSec: duration ?? doc.song.durationSec };
  doc.stems = [{ name: 'other', url: '' }];
  doc.levels = {};
  doc.meta = { engineVersion: 'stub-0', analysisSec: 0, backends: { separation: 'none', chords: 'stub' } };
  return { doc, stems: { other: file } };
}
