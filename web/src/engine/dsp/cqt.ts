/**
 * Transformée à Q constant au comportement de librosa.cqt (filtres de Hann normalisés L1,
 * réponse par STFT à fenêtre rectangulaire, une octave à la fois avec division par 2 de la
 * fréquence d'échantillonnage, normalisation finale par √longueur) et estimation de l'accordage.
 */
import FFT from 'fft.js';
import { RealFFT, nextPow2 } from './fft';
import { Matrix, median } from './matrix';
import { resample } from './resample';
import { magnitude, stft } from './stft';
import { hann } from './window';

export const C1 = 32.70319566257483; // librosa.note_to_hz('C1')
const HANN_BANDWIDTH = 1.50018310546875;

export interface CqtOptions {
  hop: number;
  fmin: number;
  nBins: number;
  binsPerOctave: number;
  /** Accordage en fractions de case ; `undefined` = estimé comme librosa. */
  tuning?: number;
  /** Spectre |STFT| (2048 / 512) du même signal, pour estimer l'accordage sans recalcul. */
  stftMagnitude?: Matrix;
}

interface SparseFilter {
  idx: Int32Array;
  re: Float64Array;
  im: Float64Array;
}

const basisCache = new Map<string, { filters: SparseFilter[]; nFft: number }>();

export function filterBasis(sr: number, freqs: number[], Q: number, scale: number): { filters: SparseFilter[]; nFft: number } {
  const key = `${sr}|${freqs[0]}|${freqs.length}|${Q}|${scale}`;
  const hit = basisCache.get(key);
  if (hit) return hit;
  const lengths = freqs.map((f) => (Q * sr) / f);
  const nFft = nextPow2(Math.max(...lengths));
  const fft = new FFT(nFft);
  const filters: SparseFilter[] = [];
  freqs.forEach((f, i) => {
    const ilen = lengths[i];
    const a = Math.floor(-ilen / 2);
    const b = Math.floor(ilen / 2);
    const len = b - a;
    const win = hann(len);
    const sigRe = new Float64Array(len);
    const sigIm = new Float64Array(len);
    let l1 = 0;
    for (let n = 0; n < len; n++) {
      const ph = ((a + n) * 2 * Math.PI * f) / sr;
      sigRe[n] = Math.cos(ph) * win[n];
      sigIm[n] = Math.sin(ph) * win[n];
      l1 += Math.hypot(sigRe[n], sigIm[n]);
    }
    const buf = new Float64Array(2 * nFft);
    const off = Math.floor((nFft - len) / 2);
    const g = ilen / nFft / l1;
    for (let n = 0; n < len; n++) {
      buf[2 * (off + n)] = sigRe[n] * g;
      buf[2 * (off + n) + 1] = sigIm[n] * g;
    }
    const spec = new Float64Array(2 * nFft);
    fft.transform(spec, buf);
    const bins = nFft / 2 + 1;
    const mags = new Float64Array(bins);
    let norm = 0;
    for (let k = 0; k < bins; k++) {
      mags[k] = Math.hypot(spec[2 * k], spec[2 * k + 1]);
      norm += mags[k];
    }
    // sparsify_rows(quantile=0.01)
    const sorted = Float64Array.from(mags).sort();
    let cum = 0;
    let thr = sorted[0];
    for (let j = 0; j < bins; j++) {
      cum += sorted[j] / norm;
      if (!(cum < 0.01)) {
        thr = sorted[j];
        break;
      }
    }
    const idx: number[] = [];
    for (let k = 0; k < bins; k++) if (mags[k] >= thr) idx.push(k);
    filters.push({
      idx: Int32Array.from(idx),
      re: Float64Array.from(idx, (k) => spec[2 * k] * scale),
      im: Float64Array.from(idx, (k) => spec[2 * k + 1] * scale),
    });
  });
  const out = { filters, nFft };
  basisCache.set(key, out);
  return out;
}

function response(y: Float32Array, hop: number, basis: { filters: SparseFilter[]; nFft: number }): Matrix {
  const { filters, nFft } = basis;
  const fft = RealFFT.get(nFft);
  const nFrames = 1 + Math.floor(y.length / hop);
  const out = new Matrix(filters.length, nFrames);
  const buf = new Float64Array(nFft);
  const pad = nFft / 2;
  for (let t = 0; t < nFrames; t++) {
    const start = t * hop - pad;
    for (let i = 0; i < nFft; i++) {
      const j = start + i;
      buf[i] = j >= 0 && j < y.length ? y[j] : 0;
    }
    const D = fft.forward(buf);
    for (let f = 0; f < filters.length; f++) {
      const { idx, re, im } = filters[f];
      let accRe = 0;
      let accIm = 0;
      for (let j = 0; j < idx.length; j++) {
        const k = idx[j];
        const dr = D[2 * k];
        const di = D[2 * k + 1];
        accRe += re[j] * dr - im[j] * di;
        accIm += re[j] * di + im[j] * dr;
      }
      out.data[f * nFrames + t] = Math.hypot(accRe, accIm);
    }
  }
  return out;
}

/** |CQT| (nBins, frames). */
export function cqt(y: Float32Array, sr: number, opts: CqtOptions): Matrix {
  const { binsPerOctave: bpo, nBins } = opts;
  const tuning = opts.tuning ?? estimateTuning(opts.stftMagnitude, y, sr, bpo);
  const fmin = opts.fmin * 2 ** (tuning / bpo);
  const freqs = Array.from({ length: nBins }, (_, k) => fmin * 2 ** (k / bpo));
  const alpha = (2 ** (2 / bpo) - 1) / (2 ** (2 / bpo) + 1);
  const Q = 1 / alpha;
  const nOctaves = Math.ceil(nBins / bpo);
  const nFilters = Math.min(bpo, nBins);
  const cutoff = Math.max(...freqs.map((f) => f * (1 + (0.5 * HANN_BANDWIDTH) / Q)));
  // Sous-échantillonnage précoce (même règle que librosa).
  let hop = opts.hop;
  let curSr = sr;
  let sig = y;
  const count1 = Math.max(0, Math.ceil(Math.log2(sr / 2 / cutoff)) - 1 - 1);
  let twos = 0;
  for (let h = hop; h > 0 && h % 2 === 0; h /= 2) twos++;
  const early = Math.min(count1, Math.max(0, twos - nOctaves + 1));
  if (early > 0) {
    const factor = 2 ** early;
    hop /= factor;
    sig = resample(sig, curSr, curSr / factor);
    const s = Math.sqrt(factor); // resample(scale=True) : / √(1/facteur)
    for (let i = 0; i < sig.length; i++) sig[i] *= s;
    curSr /= factor;
  }
  const baseSr = curSr;
  const responses: Matrix[] = [];
  for (let o = 0; o < nOctaves; o++) {
    const hi = nBins - nFilters * o;
    const lo = Math.max(0, hi - nFilters);
    const basis = filterBasis(curSr, freqs.slice(lo, hi), Q, Math.sqrt(baseSr / curSr));
    responses.push(response(sig, hop, basis));
    if (hop % 2 === 0) {
      hop /= 2;
      curSr /= 2;
      sig = resample(sig, 2, 1);
      const s = Math.SQRT2; // resample(scale=True) : / √(1/2)
      for (let i = 0; i < sig.length; i++) sig[i] *= s;
    }
  }
  const frames = Math.min(...responses.map((r) => r.cols));
  const out = new Matrix(nBins, frames);
  let end = nBins;
  for (const r of responses) {
    const take = Math.min(r.rows, end);
    for (let i = 0; i < take; i++) {
      const src = r.data.subarray((r.rows - take + i) * r.cols, (r.rows - take + i) * r.cols + frames);
      out.row(end - take + i).set(src);
    }
    end -= take;
  }
  for (let b = 0; b < nBins; b++) {
    const len = (Q * sr) / freqs[b];
    const s = 1 / Math.sqrt(len);
    const row = out.row(b);
    for (let t = 0; t < frames; t++) row[t] *= s;
  }
  return out;
}

/**
 * librosa.estimate_tuning(y, sr, bins_per_octave) : piptrack (n_fft 2048, 150–4000 Hz, seuil 0,1 × max),
 * médiane des magnitudes, histogramme des écarts au tempérament (résolution 0,01 case).
 */
export function estimateTuning(mag: Matrix | undefined, y: Float32Array, sr: number, bpo: number): number {
  const S = mag ?? stftMagnitude2048(y);
  const nFft = (S.rows - 1) * 2;
  const frames = S.cols;
  const bins = S.rows;
  const pitches: number[] = [];
  const mags: number[] = [];
  const kMin = Math.ceil((150 * nFft) / sr);
  const fmax = Math.min(4000, sr / 2);
  for (let t = 0; t < frames; t++) {
    let ref = 0;
    for (let k = 0; k < bins; k++) ref = Math.max(ref, S.data[k * frames + t]);
    ref *= 0.1;
    const v = (k: number) => {
      const s = S.data[k * frames + t];
      return s > ref ? s : 0;
    };
    for (let k = Math.max(1, kMin); k < bins - 1; k++) {
      if ((k * sr) / nFft >= fmax) break;
      const x = v(k);
      if (!(x > v(k - 1) && x >= v(k + 1))) continue;
      const s0 = S.data[(k - 1) * frames + t];
      const s1 = S.data[k * frames + t];
      const s2 = S.data[(k + 1) * frames + t];
      const a = s2 + s0 - 2 * s1;
      const b = (s2 - s0) / 2;
      const shift = Math.abs(b) >= Math.abs(a) ? 0 : -b / a;
      const grad = (s2 - s0) / 2;
      pitches.push(((k + shift) * sr) / nFft);
      mags.push(s1 + 0.5 * grad * shift);
    }
  }
  if (!pitches.length) return 0;
  const thr = median(mags);
  const counts = new Int32Array(100);
  const edges = Array.from({ length: 101 }, (_, i) => -0.5 + i / 100);
  let any = false;
  for (let i = 0; i < pitches.length; i++) {
    if (mags[i] < thr || !(pitches[i] > 0)) continue;
    const octs = Math.log2(pitches[i] / (440 / 16));
    let r = (bpo * octs) % 1;
    if (r < 0) r += 1;
    if (r >= 0.5) r -= 1;
    let bin = Math.floor((r + 0.5) * 100);
    if (bin >= 100) bin = 99;
    if (bin < 0) bin = 0;
    counts[bin]++;
    any = true;
  }
  if (!any) return 0;
  let best = 0;
  for (let i = 1; i < 100; i++) if (counts[i] > counts[best]) best = i;
  return edges[best];
}

function stftMagnitude2048(y: Float32Array): Matrix {
  return magnitude(stft(y, 2048, 512, 'hann'));
}

/**
 * Repli CQ → chroma (librosa.filters.cq_to_chroma, base Do) : chaque demi-ton regroupe ses
 * `bpo/12` cases centrées. `normInf` : normalisation par le max de chaque trame (chroma_cqt).
 */
export function cqToChroma(C: Matrix, bpo: number, fmin: number, normInf = true): Matrix {
  const merge = bpo / 12;
  const midi0 = ((12 * Math.log2(fmin / 440) + 69) % 12 + 12) % 12;
  const roll = Math.round(midi0);
  const frames = C.cols;
  const out = new Matrix(12, frames);
  for (let b = 0; b < C.rows; b++) {
    const pc = (((Math.floor((b + Math.floor(merge / 2)) / merge) % 12) + roll) % 12 + 12) % 12;
    const src = C.row(b);
    const dst = out.row(pc);
    for (let t = 0; t < frames; t++) dst[t] += src[t];
  }
  if (normInf) {
    for (let t = 0; t < frames; t++) {
      let m = 0;
      for (let c = 0; c < 12; c++) m = Math.max(m, Math.abs(out.data[c * frames + t]));
      if (m > 1e-30) for (let c = 0; c < 12; c++) out.data[c * frames + t] /= m;
    }
  }
  return out;
}
