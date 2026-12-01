import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { StemName } from '../../lib/analysis';
import { analyzeWithStems } from '../analyze';
import { resample } from '../dsp/resample';
import { createOrtRunner, detectIo } from './ort';
import { MODEL_SR, SEGMENT, separateStereo, triangleWeight, type SegmentRunner } from './htdemucs';
import { separatorFromRunner, cachedModelSeparator } from './index';
import { reflectPad, specCac, ispecCac, torchIstft, torchStft } from './spectro';

// vitest est lancé depuis web/
const STEMS: StemName[] = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'];
const FAKE = resolve('src/engine/separation/fixtures/fake-htdemucs.onnx');
const ORT_DIST = pathToFileURL(resolve('node_modules/onnxruntime-web/dist')).href + '/';

function noise(n: number, seed = 1): Float32Array {
  let s = seed;
  return Float32Array.from({ length: n }, () => {
    s = (s * 16807) % 2147483647;
    return (s / 2147483647 - 0.5) * 0.5;
  });
}

/** Écart max hors des `edge` premiers et derniers échantillons. */
function maxErr(a: Float32Array, b: Float32Array, edge = 0): number {
  let m = 0;
  for (let i = edge; i < a.length - edge; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
}

/** Faux modèle en JS : même contrat que fake-htdemucs.onnx (S pistes, moitié temps / moitié spectre). */
const fakeRunner = (S: number): SegmentRunner => async (mix, spec) => {
  const time = new Float32Array(S * mix.length);
  const sp = new Float32Array(S * spec.length);
  for (let s = 0; s < S; s++) {
    for (let i = 0; i < mix.length; i++) time[s * mix.length + i] = mix[i] / (2 * S);
    for (let i = 0; i < spec.length; i++) sp[s * spec.length + i] = spec[i] / (2 * S);
  }
  return { time, spec: sp };
};

describe('spectro (torch.stft / istft)', () => {
  it('reflect pad numpy', () => {
    expect(Array.from(reflectPad(Float32Array.from([1, 2, 3]), 2, 2))).toEqual([3, 2, 1, 2, 3, 2, 1]);
  });

  it('istft(stft(x)) reconstruit x', () => {
    const x = noise(20000);
    const z = torchStft(x);
    expect(z.frames).toBe(1 + Math.floor(20000 / 1024));
    expect(maxErr(torchIstft(z.re, z.im, x.length), x)).toBeLessThan(1e-5);
  });

  it('normalized=True : énergie de Parseval par trame', () => {
    const x = Float32Array.from({ length: 8192 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 44100));
    const z = torchStft(x);
    let peak = 0;
    for (let k = 0; k < z.re.length; k++) peak = Math.max(peak, Math.hypot(z.re[k][4], z.im[k][4]));
    // pic d'une sinusoïde d'amplitude 1 avec Hann : N/4, normalisé par √N → √N/4 = 16
    expect(peak).toBeGreaterThan(14);
    expect(peak).toBeLessThan(16.5);
  });

  it('_spec puis _ispec : identité sur un segment', () => {
    const x = [noise(SEGMENT, 3), noise(SEGMENT, 4)];
    const { data, frames } = specCac(x);
    expect(frames).toBe(336);
    expect(data.length).toBe(4 * 2048 * 336);
    const back = ispecCac(data, 0, 2, frames, SEGMENT);
    // Comme dans demucs, les 2 trames retirées puis remises à zéro de chaque côté comptent dans
    // l'enveloppe de fenêtre de torch.istft : les 1 536 premiers et derniers échantillons sont
    // atténués. Ailleurs, seule la case de Nyquist (retirée) manque.
    expect(maxErr(back[0], x[0], 1536)).toBeLessThan(0.05);
    const smooth = Float32Array.from({ length: SEGMENT }, (_, i) => 0.3 * Math.sin(i * 0.05) + 0.2 * Math.sin(i * 0.31 + 1));
    const r = specCac([smooth, smooth]);
    expect(maxErr(ispecCac(r.data, 0, 2, r.frames, SEGMENT)[1], smooth, 1536)).toBeLessThan(1e-4);
  });
});

describe('htdemucs : segments et recouvrement', () => {
  it('poids triangulaire', () => {
    const w = triangleWeight(6);
    [1 / 3, 2 / 3, 1, 1, 2 / 3, 1 / 3].forEach((v, i) => expect(w[i]).toBeCloseTo(v, 6));
  });

  it('somme des pistes = mélange (faux modèle JS, 3 segments)', async () => {
    const n = Math.round(MODEL_SR * 18);
    const tone = (f: number) => Float32Array.from({ length: n }, (_, i) => 0.3 * Math.sin((2 * Math.PI * f * i) / MODEL_SR));
    const stereo: [Float32Array, Float32Array] = [tone(220), tone(331)];
    const progress: number[] = [];
    const out = await separateStereo(stereo, 6, fakeRunner(6), (f) => progress.push(f));
    expect(progress.at(-1)).toBe(1);
    expect(progress.length).toBe(Math.ceil(n / Math.floor(0.75 * SEGMENT)));
    for (let c = 0; c < 2; c++) {
      const sum = new Float32Array(n);
      for (const stem of out) for (let i = 0; i < n; i++) sum[i] += stem[c][i];
      expect(maxErr(sum, stereo[c], 1536)).toBeLessThan(1e-3);
    }
  }, 60000);

  it('annulation par AbortSignal', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(separateStereo([noise(1000), noise(1000)], 6, fakeRunner(6), () => {}, ctrl.signal)).rejects.toThrow(/annul/);
  });
});

describe('onnxruntime-web avec un faux modèle ONNX', () => {
  it('détecte les E/S par rang', () => {
    const io = detectIo(
      [{ name: 'b', shape: [1, 4, 2048, 'F'] }, { name: 'a', shape: [1, 2, 'T'] }],
      [{ name: 'y', shape: [1, 6, 4, 2048, 'F'] }, { name: 'x', shape: [1, 6, 2, 'T'] }],
    );
    expect(io).toEqual({ mix: 'a', spec: 'b', timeOut: 'x', specOut: 'y' });
    expect(() => detectIo([{ name: 'a' }], [{ name: 'x' }])).toThrow();
  });

  it('séparation de bout en bout (WASM) : pistes cohérentes et analyse avec stems', async () => {
    const runner = await createOrtRunner(readFileSync(FAKE), { preferGpu: false, threads: 1, wasmPath: ORT_DIST });
    expect(runner.backend).toBe('wasm');
    expect(runner.sources).toBe(6);
    const n = Math.round(22050 * 9);
    const mono = noise(n, 7);
    const sep = separatorFromRunner(runner.run, STEMS, 'htdemucs-onnx', runner.backend);
    const res = await sep({ channels: [mono], sampleRate: 22050 }, () => {});
    expect(res?.sampleRate).toBe(44100);
    const ref = resample(mono, 22050, 44100);
    const sum = new Float32Array(ref.length);
    for (const name of STEMS) {
      expect(res!.stems[name]).toHaveLength(2);
      res!.stems[name]![0].forEach((v, i) => (sum[i] += v));
    }
    expect(maxErr(sum, ref, 2048)).toBeLessThan(3e-3); // amplitude 0,25 : erreur float32 relative ≈ 0,5 %
    const { doc, stems } = await analyzeWithStems({ channels: [mono], sampleRate: 22050, title: 't', fileHash: 'h' }, () => {}, undefined, sep);
    expect(doc.meta.backends.separation).toBe('htdemucs-onnx');
    expect(doc.meta.backends.device).toBe('wasm');
    expect(doc.stems.map((st) => st.name)).toEqual(['vocals', 'drums', 'bass', 'guitar', 'piano', 'other']);
    expect(Object.keys(stems)).toHaveLength(6);
    await runner.release();
  }, 120000);

  it('sans modèle en cache : repli « pas de séparation »', async () => {
    const sep = cachedModelSeparator({ modelUrl: 'https://exemple.invalid/m.onnx', modelSizeMb: 1, sources: [], wasmPath: null });
    expect(await sep({ channels: [noise(100)], sampleRate: 22050 }, () => {})).toBeNull();
    const { doc } = await analyzeWithStems({ channels: [noise(22050 * 3)], sampleRate: 22050, title: 't', fileHash: 'h' }, () => {}, undefined, sep);
    expect(doc.meta.backends.separation).toBe('none');
    expect(doc.stems.map((s) => s.name)).toEqual(['other']);
  }, 60000);
});
