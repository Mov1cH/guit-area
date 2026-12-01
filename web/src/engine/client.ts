/**
 * Point d'entrée du moteur navigateur : décode le fichier, calcule son SHA-256, lance l'analyse
 * dans un Web Worker et renvoie le document et les pistes. Tout reste sur l'appareil.
 */
import type { AnalysisDocument, JobStepName, StemName } from '../lib/analysis';
import { separationConfig } from './separation/config';
import type { WorkerRequest, WorkerResponse } from './worker-core';

export interface RunOptions {
  /** Séparer les sources si le modèle est déjà en cache (consentement donné au préalable). */
  separate?: boolean;
}

export interface RunResult {
  doc: AnalysisDocument;
  /** Sans séparation, seule `other` (le fichier d'origine). */
  stems: Partial<Record<StemName, Blob>>;
}

export interface SeparationSupport {
  available: boolean;
  backend: 'webgpu' | 'wasm' | null;
  modelSizeMb: number | null;
}

/** Ce que la séparation peut faire ici (sans réseau ni lecture du cache). */
export function separationSupport(): SeparationSupport {
  const cfg = separationConfig();
  const wasm = typeof WebAssembly !== 'undefined';
  const gpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const available = Boolean(cfg.modelUrl) && wasm && typeof Worker !== 'undefined';
  return { available, backend: available ? (gpu ? 'webgpu' : 'wasm') : null, modelSizeMb: cfg.modelSizeMb };
}

export interface WorkerLike {
  postMessage(msg: WorkerRequest, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  terminate(): void;
}

export interface ClientDeps {
  decode: (data: ArrayBuffer) => Promise<{ channels: Float32Array[]; sampleRate: number }>;
  createWorker: () => WorkerLike;
}

const DECODE_SR = 44100;

async function decodeWithWebAudio(data: ArrayBuffer): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const ctx = new OfflineAudioContext(1, 1, DECODE_SR);
  const audio = await ctx.decodeAudioData(data);
  return {
    channels: Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c).slice()),
    sampleRate: audio.sampleRate,
  };
}

export const defaultDeps: ClientDeps = {
  decode: decodeWithWebAudio,
  createWorker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'guitarea-analyse' }) as unknown as WorkerLike,
};

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function abortError(): DOMException {
  return new DOMException('Analyse annulée', 'AbortError');
}

export async function runAnalysis(
  file: File,
  onProgress: (step: JobStepName, fraction: number) => void,
  signal?: AbortSignal,
  opts: RunOptions = {},
  deps: ClientDeps = defaultDeps,
): Promise<RunResult> {
  if (signal?.aborted) throw abortError();
  onProgress('decode', 0);
  const data = await file.arrayBuffer();
  const fileHash = await sha256Hex(data);
  onProgress('decode', 0.2);
  let pcm: { channels: Float32Array[]; sampleRate: number };
  try {
    pcm = await deps.decode(data.slice(0));
  } catch {
    throw new Error('Format audio non pris en charge par ce navigateur (essayez WAV, MP3, AAC ou FLAC).');
  }
  if (signal?.aborted) throw abortError();
  onProgress('decode', 0.5);

  const title = file.name.replace(/\.[^.]+$/, '') || file.name;
  const { doc, stems } = await analyzePcm(pcm, title, fileHash, onProgress, signal, opts, deps);
  if (doc.meta.backends.separation === 'none') stems.other = file;
  return { doc, stems };
}

/**
 * Analyse d'un signal déjà décodé (fichier ou écoute d'onglet). Les tampons sont transférés au
 * worker : ils ne sont plus utilisables ensuite côté page (l'audio capté n'est donc pas conservé).
 */
export async function analyzePcm(
  pcm: { channels: Float32Array[]; sampleRate: number },
  title: string,
  fileHash: string,
  onProgress: (step: JobStepName, fraction: number) => void,
  signal?: AbortSignal,
  opts: RunOptions = {},
  deps: ClientDeps = defaultDeps,
): Promise<RunResult> {
  const worker = deps.createWorker();
  try {
    const result = await new Promise<Extract<WorkerResponse, { type: 'result' }>>((resolve, reject) => {
      const onAbort = () => {
        worker.postMessage({ type: 'abort' });
        reject(abortError());
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      worker.onerror = (e) => reject(new Error(e.message || "Erreur du moteur d'analyse"));
      worker.onmessage = ({ data: msg }) => {
        if (msg.type === 'progress') {
          // l'étape « decode » du worker (mono 22 050 Hz) termine celle du client
          onProgress(msg.step, msg.step === 'decode' ? 0.5 + msg.fraction / 2 : msg.fraction);
        } else if (msg.type === 'result') {
          signal?.removeEventListener('abort', onAbort);
          resolve(msg);
        } else {
          signal?.removeEventListener('abort', onAbort);
          reject(msg.name === 'AbortError' ? abortError() : new Error(msg.message));
        }
      };
      const request: WorkerRequest = { type: 'start', ...pcm, title, fileHash, separate: Boolean(opts.separate) };
      worker.postMessage(request, pcm.channels.map((c) => c.buffer as ArrayBuffer));
    });
    const stems: Partial<Record<StemName, Blob>> = {};
    for (const [name, buf] of Object.entries(result.stems) as [StemName, ArrayBuffer][]) stems[name] = new Blob([buf], { type: 'audio/wav' });
    return { doc: result.doc, stems };
  } finally {
    worker.terminate();
  }
}
