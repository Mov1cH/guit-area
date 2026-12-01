/** Logique du Web Worker d'analyse, séparée de `self` pour être testable. */
import type { AnalysisDocument, StemName } from '../lib/analysis';
import { analyzeWithStems } from './analyze';
import { cachedModelSeparator } from './separation';
import type { Separator, StepName } from './types';
import { encodeWav16 } from './wav';

export type WorkerRequest =
  | { type: 'start'; channels: Float32Array[]; sampleRate: number; title: string; fileHash: string; separate: boolean }
  | { type: 'abort' };

export type WorkerResponse =
  | { type: 'progress'; step: StepName; fraction: number }
  | { type: 'result'; doc: AnalysisDocument; stems: Partial<Record<StemName, ArrayBuffer>>; stemsSampleRate: number }
  | { type: 'error'; name: string; message: string };

type Post = (msg: WorkerResponse, transfer?: Transferable[]) => void;

export function createWorkerHandler(post: Post, makeSeparator: () => Separator = () => cachedModelSeparator()) {
  let controller: AbortController | null = null;
  return async (msg: WorkerRequest): Promise<void> => {
    if (msg.type === 'abort') {
      controller?.abort();
      return;
    }
    controller = new AbortController();
    const { signal } = controller;
    try {
      const { doc, stems, stemsSampleRate } = await analyzeWithStems(
        { channels: msg.channels, sampleRate: msg.sampleRate, title: msg.title, fileHash: msg.fileHash },
        (step, fraction) => post({ type: 'progress', step, fraction }),
        signal,
        msg.separate ? makeSeparator() : undefined,
      );
      // Sans séparation, la piste « other » est le fichier d'origine : le client la fournit.
      const wavs: Partial<Record<StemName, ArrayBuffer>> = {};
      if (doc.meta.backends.separation !== 'none') {
        for (const [name, pcm] of Object.entries(stems) as [StemName, Float32Array[]][]) wavs[name] = encodeWav16(pcm, stemsSampleRate);
      }
      post({ type: 'result', doc, stems: wavs, stemsSampleRate }, Object.values(wavs));
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      post({ type: 'error', name: e.name, message: e.message });
    }
  };
}
