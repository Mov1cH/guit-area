/** STFT / ISTFT au comportement de librosa (center=True, pad_mode='constant'). */
import { RealFFT } from './fft';
import { Matrix } from './matrix';
import { hann } from './window';

export interface Spectrum {
  re: Matrix; // (bins, frames)
  im: Matrix;
  nFft: number;
  hop: number;
}

export function frameCount(n: number, hop: number): number {
  return 1 + Math.floor(n / hop);
}

/**
 * STFT complexe. `window` : 'hann' (périodique) ou 'ones'.
 * Le signal est centré par un remplissage de zéros de nFft/2 de chaque côté.
 */
export function stft(y: Float32Array, nFft: number, hop: number, window: 'hann' | 'ones' = 'hann'): Spectrum {
  const fft = RealFFT.get(nFft);
  const win = window === 'hann' ? hann(nFft) : null;
  const nFrames = frameCount(y.length, hop);
  const bins = nFft / 2 + 1;
  const re = new Matrix(bins, nFrames);
  const im = new Matrix(bins, nFrames);
  const buf = new Float64Array(nFft);
  const pad = nFft / 2;
  for (let t = 0; t < nFrames; t++) {
    const start = t * hop - pad;
    for (let i = 0; i < nFft; i++) {
      const j = start + i;
      const v = j >= 0 && j < y.length ? y[j] : 0;
      buf[i] = win ? v * win[i] : v;
    }
    const spec = fft.forward(buf);
    for (let k = 0; k < bins; k++) {
      re.data[k * nFrames + t] = spec[2 * k];
      im.data[k * nFrames + t] = spec[2 * k + 1];
    }
  }
  return { re, im, nFft, hop };
}

export function magnitude(s: Spectrum, power = 1): Matrix {
  const out = new Matrix(s.re.rows, s.re.cols);
  const a = s.re.data;
  const b = s.im.data;
  for (let i = 0; i < a.length; i++) {
    const m2 = a[i] * a[i] + b[i] * b[i];
    out.data[i] = power === 2 ? m2 : power === 1 ? Math.sqrt(m2) : m2 ** (power / 2);
  }
  return out;
}

/** ISTFT (fenêtre de Hann, normalisation par la somme des carrés de la fenêtre). */
export function istft(s: Spectrum, length: number): Float32Array {
  const { nFft, hop } = s;
  const fft = RealFFT.get(nFft);
  const win = hann(nFft);
  const nFrames = s.re.cols;
  const bins = s.re.rows;
  const total = nFft + hop * (nFrames - 1);
  const acc = new Float64Array(total);
  const wsum = new Float64Array(total);
  const half = new Float64Array(2 * bins);
  const frame = new Float64Array(nFft);
  for (let t = 0; t < nFrames; t++) {
    for (let k = 0; k < bins; k++) {
      half[2 * k] = s.re.data[k * nFrames + t];
      half[2 * k + 1] = s.im.data[k * nFrames + t];
    }
    fft.inverse(half, frame);
    const off = t * hop;
    for (let i = 0; i < nFft; i++) {
      acc[off + i] += frame[i] * win[i];
      wsum[off + i] += win[i] * win[i];
    }
  }
  const out = new Float32Array(length);
  const start = nFft / 2;
  for (let i = 0; i < length; i++) {
    const j = start + i;
    if (j >= total) break;
    out[i] = wsum[j] > 1e-10 ? acc[j] / wsum[j] : acc[j];
  }
  return out;
}
