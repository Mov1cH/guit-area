/**
 * Application d'un HTDemucs exporté en ONNX, d'après demucs/apply.py et demucs/htdemucs.py :
 * - normalisation du mélange par la moyenne / l'écart-type de sa version mono (apply.py) ;
 * - découpage en segments de 7,8 s (343 980 échantillons à 44,1 kHz), recouvrement 0,25,
 *   pondération triangulaire et addition-recouvrement (apply_model, TensorChunk.padded) ;
 * - STFT/iSTFT hors du graphe (torch.stft n'est pas exportable) : le modèle reçoit le signal
 *   [1, 2, T] et le spectre CaC [1, 4, 2048, 336] et rend les deux branches
 *   temps [1, S, 2, T] et spectre [1, S, 4, 2048, 336] ; piste = iSTFT(spectre) + temps.
 * Les « shifts » aléatoires de demucs (moyenne de décalages) ne sont pas appliqués (shifts = 0).
 */
import { ispecCac, specCac } from './spectro';

export const MODEL_SR = 44100;
export const SEGMENT = Math.round(7.8 * MODEL_SR); // 343 980
export const OVERLAP = 0.25;

/** Sorties brutes du modèle pour un segment (tableaux aplatis, ordre C). */
export interface ModelOutput {
  /** [S, 2, SEGMENT] */
  time: Float32Array;
  /** [S, 4, 2048, frames] */
  spec: Float32Array;
}

/** Exécute le réseau sur un segment : `mix` [2, SEGMENT], `spec` [4, 2048, frames]. */
export type SegmentRunner = (mix: Float32Array, spec: Float32Array, frames: number) => Promise<ModelOutput>;

function meanStd(x: Float32Array): [number, number] {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i];
  const m = s / x.length;
  let v = 0;
  for (let i = 0; i < x.length; i++) v += (x[i] - m) ** 2;
  return [m, Math.sqrt(v / Math.max(x.length - 1, 1))]; // torch.std : non biaisé
}

/** Poids triangulaire de demucs (transition_power = 1), normalisé à 1. */
export function triangleWeight(n: number): Float32Array {
  const h = Math.floor(n / 2);
  const w = new Float32Array(n);
  for (let i = 0; i < h; i++) w[i] = i + 1;
  for (let i = h; i < n; i++) w[i] = n - i;
  const max = Math.max(h, n - h);
  for (let i = 0; i < n; i++) w[i] /= max;
  return w;
}

/**
 * Sépare un mélange stéréo à 44,1 kHz. Renvoie S pistes stéréo de même longueur.
 * `onProgress` reçoit la fraction de segments traités.
 */
export async function separateStereo(
  stereo: [Float32Array, Float32Array],
  sources: number,
  run: SegmentRunner,
  onProgress: (fraction: number) => void = () => {},
  signal?: AbortSignal,
  segment = SEGMENT,
): Promise<Float32Array[][]> {
  const length = stereo[0].length;
  const mono = new Float32Array(length);
  for (let i = 0; i < length; i++) mono[i] = (stereo[0][i] + stereo[1][i]) / 2;
  const [mean, std] = meanStd(mono);
  const scale = 1 / (std + 1e-8);
  const mix = stereo.map((ch) => ch.map((v) => (v - mean) * scale));

  const out = Array.from({ length: sources }, () => [new Float32Array(length), new Float32Array(length)]);
  const sumW = new Float32Array(length);
  const weight = triangleWeight(segment);
  const stride = Math.floor((1 - OVERLAP) * segment);
  const offsets: number[] = [];
  for (let o = 0; o < length; o += stride) offsets.push(o);

  for (let k = 0; k < offsets.length; k++) {
    if (signal?.aborted) throw new DOMException('Séparation annulée', 'AbortError');
    const offset = offsets[k];
    const chunkLen = Math.min(segment, length - offset);
    // TensorChunk.padded : centré, complété par le signal voisin puis par des zéros
    const start = offset - Math.floor((segment - chunkLen) / 2);
    const input = new Float32Array(2 * segment);
    for (let c = 0; c < 2; c++) {
      for (let i = 0; i < segment; i++) {
        const j = start + i;
        if (j >= 0 && j < length) input[c * segment + i] = mix[c][j];
      }
    }
    const { data: spec, frames } = specCac([input.subarray(0, segment), input.subarray(segment)]);
    const res = await run(input, spec, frames);
    const specPerSource = 4 * 2048 * frames;
    // center_trim : on garde la partie du segment qui correspond au morceau réel
    const trim = offset - start;
    for (let s = 0; s < sources; s++) {
      const fromSpec = ispecCac(res.spec, s * specPerSource, 2, frames, segment);
      for (let c = 0; c < 2; c++) {
        const t = res.time.subarray((s * 2 + c) * segment, (s * 2 + c + 1) * segment);
        const dst = out[s][c];
        for (let i = 0; i < chunkLen; i++) dst[offset + i] += weight[i] * (t[trim + i] + fromSpec[c][trim + i]);
      }
    }
    for (let i = 0; i < chunkLen; i++) sumW[offset + i] += weight[i];
    onProgress((k + 1) / offsets.length);
    await new Promise<void>((r) => setTimeout(r, 0));
  }

  for (const stem of out) {
    for (const ch of stem) {
      for (let i = 0; i < length; i++) ch[i] = (ch[i] / (sumW[i] || 1)) * (std + 1e-8) + mean;
    }
  }
  return out;
}
