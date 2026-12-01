/** Exécution du modèle avec onnxruntime-web (WebGPU, puis WASM) ; E/S reconnues par leur rang. */
import type { InferenceSession, Tensor } from 'onnxruntime-web';
import type { ModelOutput, SegmentRunner } from './htdemucs';

export type OrtBackend = 'webgpu' | 'wasm';

export interface OrtIo {
  /** Signal [1, 2, T] (rang 3). */
  mix: string;
  /** Spectre CaC [1, 4, 2048, F] (rang 4). */
  spec: string;
  /** Branche temporelle [1, S, 2, T] (rang 4). */
  timeOut: string;
  /** Branche spectrale [1, S, 4, 2048, F] (rang 5). */
  specOut: string;
}

type Meta = { name: string; isTensor?: boolean; shape?: readonly (number | string)[] };

/** Associe entrées et sorties par rang (3/4 en entrée, 4/5 en sortie), sinon par ordre. */
export function detectIo(inputs: readonly Meta[], outputs: readonly Meta[]): OrtIo {
  const byRank = (list: readonly Meta[], rank: number) => list.find((m) => m.shape?.length === rank)?.name;
  const io = {
    mix: byRank(inputs, 3) ?? inputs[0]?.name,
    spec: byRank(inputs, 4) ?? inputs[1]?.name,
    timeOut: byRank(outputs, 4) ?? outputs[0]?.name,
    specOut: byRank(outputs, 5) ?? outputs[1]?.name,
  };
  if (!io.mix || !io.spec || !io.timeOut || !io.specOut || inputs.length !== 2 || outputs.length !== 2) {
    throw new Error('Modèle de séparation inattendu : 2 entrées (signal, spectre) et 2 sorties attendues');
  }
  return io as OrtIo;
}

export interface OrtRunner {
  run: SegmentRunner;
  backend: OrtBackend;
  sources: number | null;
  release: () => Promise<void>;
}

export async function createOrtRunner(model: ArrayBuffer | Uint8Array, opts: { wasmPath?: string | null; preferGpu?: boolean; threads?: number } = {}): Promise<OrtRunner> {
  const ort = await import('onnxruntime-web/webgpu');
  if (opts.wasmPath) ort.env.wasm.wasmPaths = opts.wasmPath;
  if (opts.threads) ort.env.wasm.numThreads = opts.threads;
  const gpu = (opts.preferGpu ?? true) && typeof navigator !== 'undefined' && 'gpu' in navigator;
  const bytes = model instanceof Uint8Array ? model : new Uint8Array(model);
  let session: InferenceSession;
  let backend: OrtBackend = 'wasm';
  try {
    if (!gpu) throw new Error('pas de WebGPU');
    session = await ort.InferenceSession.create(bytes, { executionProviders: ['webgpu'] });
    backend = 'webgpu';
  } catch {
    session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  }
  const io = detectIo(session.inputMetadata as readonly Meta[], session.outputMetadata as readonly Meta[]);
  const outShape = (session.outputMetadata as readonly Meta[]).find((m) => m.name === io.timeOut)?.shape;
  const sources = typeof outShape?.[1] === 'number' ? outShape[1] : null;
  const run: SegmentRunner = async (mix, spec, frames) => {
    const T = mix.length / 2;
    const feeds: Record<string, Tensor> = {
      [io.mix]: new ort.Tensor('float32', mix, [1, 2, T]),
      [io.spec]: new ort.Tensor('float32', spec, [1, 4, 2048, frames]),
    };
    const res = await session.run(feeds);
    const out: ModelOutput = {
      time: (await res[io.timeOut].getData()) as Float32Array,
      spec: (await res[io.specOut].getData()) as Float32Array,
    };
    for (const t of Object.values(res)) t.dispose();
    return out;
  };
  return { run, backend, sources, release: () => session.release() };
}
