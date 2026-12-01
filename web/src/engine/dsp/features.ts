/** Caractéristiques spectrales au comportement de librosa (mel, MFCC, RMS, planéité, attaques). */
import { Matrix, median } from './matrix';
import { magnitude, stft } from './stft';

export const N_FFT = 2048;
export const HOP = 512;

function hzToMel(f: number): number {
  const fSp = 200 / 3;
  const minLogHz = 1000;
  const minLogMel = minLogHz / fSp;
  const logstep = Math.log(6.4) / 27;
  return f >= minLogHz ? minLogMel + Math.log(f / minLogHz) / logstep : f / fSp;
}

function melToHz(m: number): number {
  const fSp = 200 / 3;
  const minLogHz = 1000;
  const minLogMel = minLogHz / fSp;
  const logstep = Math.log(6.4) / 27;
  return m >= minLogMel ? minLogHz * Math.exp(logstep * (m - minLogMel)) : fSp * m;
}

const melCache = new Map<string, Matrix>();

/** Banc de filtres mel (Slaney, normalisation 'slaney'), (nMels, nFft/2+1). */
export function melFilterbank(sr: number, nFft: number, nMels = 128, fmin = 0, fmax = sr / 2): Matrix {
  const key = `${sr}/${nFft}/${nMels}/${fmin}/${fmax}`;
  const hit = melCache.get(key);
  if (hit) return hit;
  const bins = nFft / 2 + 1;
  const fft = Float64Array.from({ length: bins }, (_, i) => (i * sr) / nFft);
  const mMin = hzToMel(fmin);
  const mMax = hzToMel(fmax);
  const melF = Float64Array.from({ length: nMels + 2 }, (_, i) => melToHz(mMin + ((mMax - mMin) * i) / (nMels + 1)));
  const w = new Matrix(nMels, bins);
  for (let m = 0; m < nMels; m++) {
    const d0 = melF[m + 1] - melF[m];
    const d1 = melF[m + 2] - melF[m + 1];
    const enorm = 2 / (melF[m + 2] - melF[m]);
    for (let k = 0; k < bins; k++) {
      const lower = (fft[k] - melF[m]) / d0;
      const upper = (melF[m + 2] - fft[k]) / d1;
      w.data[m * bins + k] = Math.max(0, Math.min(lower, upper)) * enorm;
    }
  }
  melCache.set(key, w);
  return w;
}

/** Produit creux banc mel × spectre de puissance (bins, frames). */
export function applyFilterbank(fb: Matrix, power: Matrix): Matrix {
  const out = new Matrix(fb.rows, power.cols);
  const frames = power.cols;
  for (let m = 0; m < fb.rows; m++) {
    const row = fb.row(m);
    const o = out.data.subarray(m * frames, (m + 1) * frames);
    for (let k = 0; k < row.length; k++) {
      const wk = row[k];
      if (wk === 0) continue;
      const p = power.data.subarray(k * frames, (k + 1) * frames);
      for (let t = 0; t < frames; t++) o[t] += wk * p[t];
    }
  }
  return out;
}

/** librosa.power_to_db(S, ref=1.0, amin=1e-10, top_db=80). */
export function powerToDb(s: Matrix, topDb = 80): Matrix {
  const out = new Matrix(s.rows, s.cols);
  let max = -Infinity;
  for (let i = 0; i < s.data.length; i++) {
    const v = 10 * Math.log10(Math.max(1e-10, s.data[i]));
    out.data[i] = v;
    if (v > max) max = v;
  }
  const floor = max - topDb;
  for (let i = 0; i < out.data.length; i++) if (out.data[i] < floor) out.data[i] = floor;
  return out;
}

/** Spectre de puissance |STFT|² (fenêtre de Hann, nFft 2048, hop 512). */
export function powerSpectrogram(y: Float32Array): Matrix {
  return magnitude(stft(y, N_FFT, HOP, 'hann'), 2);
}

export function melDb(power: Matrix, sr: number): Matrix {
  return powerToDb(applyFilterbank(melFilterbank(sr, N_FFT), power));
}

/** MFCC (DCT-II orthonormée de la mel-dB), n coefficients. */
export function mfcc(melDbM: Matrix, n = 13): Matrix {
  const N = melDbM.rows;
  const frames = melDbM.cols;
  const out = new Matrix(n, frames);
  for (let k = 0; k < n; k++) {
    const scale = k === 0 ? Math.sqrt(1 / N) : Math.sqrt(2 / N);
    const cos = Float64Array.from({ length: N }, (_, i) => Math.cos((Math.PI * k * (2 * i + 1)) / (2 * N)) * scale);
    const o = out.row(k);
    for (let i = 0; i < N; i++) {
      const c = cos[i];
      const row = melDbM.row(i);
      for (let t = 0; t < frames; t++) o[t] += c * row[t];
    }
  }
  return out;
}

/** librosa.onset.onset_strength(S=mel-dB, lag=1, max_size=1, center=True) ; agrégation moyenne ou médiane. */
export function onsetStrength(melDbM: Matrix, aggregate: 'mean' | 'median' = 'mean'): Float64Array {
  const frames = melDbM.cols;
  const bands = melDbM.rows;
  const pad = 1 + N_FFT / (2 * HOP);
  const env = new Float64Array(frames);
  const col = new Float64Array(bands);
  for (let t = 1; t < frames; t++) {
    for (let b = 0; b < bands; b++) {
      const d = melDbM.data[b * frames + t] - melDbM.data[b * frames + t - 1];
      col[b] = d > 0 ? d : 0;
    }
    let v: number;
    if (aggregate === 'mean') {
      v = 0;
      for (let b = 0; b < bands; b++) v += col[b];
      v /= bands;
    } else {
      v = median(col);
    }
    const j = t - 1 + pad;
    if (j < frames) env[j] = v;
  }
  return env;
}

/** librosa.util.peak_pick, paramètres par défaut d'onset_detect à 22 050 Hz / hop 512. */
export function peakPick(x: Float64Array, preMax = 1, postMax = 1, preAvg = 4, postAvg = 5, delta = 0.07, wait = 1): number[] {
  const n = x.length;
  const peaks: number[] = [];
  if (n === 0) return peaks;
  const maxIn = (a: number, b: number) => {
    let m = -Infinity;
    for (let i = a; i < b; i++) if (x[i] > m) m = x[i];
    return m;
  };
  const meanIn = (a: number, b: number) => {
    let s = 0;
    for (let i = a; i < b; i++) s += x[i];
    return s / (b - a);
  };
  let first = x[0] >= maxIn(0, Math.min(postMax, n)) && x[0] >= meanIn(0, Math.min(postAvg, n)) + delta;
  if (first) peaks.push(0);
  let i = first ? wait + 1 : 1;
  first = false;
  while (i < n) {
    if (x[i] !== maxIn(Math.max(0, i - preMax), Math.min(i + postMax, n))) {
      i++;
      continue;
    }
    if (x[i] < meanIn(Math.max(0, i - preAvg), Math.min(i + postAvg, n)) + delta) {
      i++;
      continue;
    }
    peaks.push(i);
    i += wait + 1;
  }
  return peaks;
}

/** librosa.onset.onset_detect(onset_envelope=…) : enveloppe normalisée puis peak_pick. */
export function onsetDetect(env: Float64Array): number[] {
  let min = Infinity;
  let max = -Infinity;
  for (const v of env) {
    if (v < min) min = v;
  }
  const norm = new Float64Array(env.length);
  for (let i = 0; i < env.length; i++) {
    norm[i] = env[i] - min;
    if (norm[i] > max) max = norm[i];
  }
  if (!(max > 0)) return [];
  for (let i = 0; i < norm.length; i++) norm[i] /= max + 1e-30;
  return peakPick(norm);
}

/** librosa.feature.rms(y, frame_length=2048, hop_length=512, center=True). */
export function rms(y: Float32Array): Float64Array {
  const frames = 1 + Math.floor(y.length / HOP);
  const out = new Float64Array(frames);
  const pad = N_FFT / 2;
  // somme glissante des carrés
  const sq = new Float64Array(y.length + 1);
  for (let i = 0; i < y.length; i++) sq[i + 1] = sq[i] + y[i] * y[i];
  for (let t = 0; t < frames; t++) {
    const a = Math.max(0, t * HOP - pad);
    const b = Math.min(y.length, t * HOP - pad + N_FFT);
    out[t] = Math.sqrt(Math.max(0, sq[b] - sq[a]) / N_FFT);
  }
  return out;
}

/** librosa.feature.spectral_flatness(S=|STFT|, power=2). */
export function spectralFlatness(power: Matrix): Float64Array {
  const frames = power.cols;
  const bins = power.rows;
  const out = new Float64Array(frames);
  for (let t = 0; t < frames; t++) {
    let logSum = 0;
    let sum = 0;
    for (let k = 0; k < bins; k++) {
      const v = Math.max(1e-10, power.data[k * frames + t]);
      logSum += Math.log(v);
      sum += v;
    }
    out[t] = Math.exp(logSum / bins) / (sum / bins);
  }
  return out;
}

export function framesToTime(frames: number, sr: number): number {
  return (frames * HOP) / sr;
}

export function timeToFrames(t: number, sr: number): number {
  return Math.floor((t * sr) / HOP);
}
