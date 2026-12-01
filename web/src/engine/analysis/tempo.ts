/**
 * Tempo, temps et premiers temps (port de guitarea/analysis/tempo.py + librosa.beat.beat_track).
 * Tempo global : tempogramme d'autocorrélation (fenêtres de 8 s) + a priori log-normal centré sur
 * 120 BPM ; suivi de temps par programmation dynamique (Ellis, tightness 100) ; BPM affiné par
 * régression ; mesure en 4/4, phase des premiers temps par nouveauté harmonique + énergie.
 */
import { RealFFT, nextPow2 } from '../dsp/fft';
import { HOP } from '../dsp/features';
import { Matrix, median, std } from '../dsp/matrix';
import { hann } from '../dsp/window';
import { SR, syncFeatures, timeToFrame } from './common';

export interface BeatGrid {
  bpm: number;
  beats: Float64Array;
  downbeats: Float64Array;
  beatsPerBar: number;
  backend: string;
}

const START_BPM = 120;
const MAX_TEMPO = 320;
const TIGHTNESS = 100;

/** librosa.feature.tempo (agrégation moyenne). */
export function estimateTempo(env: Float64Array, sr = SR): number {
  const win = Math.floor(Math.trunc(8.0 * sr) / HOP);
  const n = env.length;
  const half = Math.floor(win / 2);
  // remplissage « linear_ramp » vers 0 aux deux bords
  const padded = new Float64Array(n + 2 * half);
  for (let i = 0; i < half; i++) {
    padded[i] = (env[0] * i) / half;
    padded[n + 2 * half - 1 - i] = (env[n - 1] * i) / half;
  }
  padded.set(env, half);
  const w = hann(win);
  const nfft = nextPow2(2 * win - 1);
  const fft = RealFFT.get(nfft);
  const buf = new Float64Array(nfft);
  const spec = new Float64Array(2 * (nfft / 2 + 1));
  const ac = new Float64Array(nfft);
  const mean = new Float64Array(win);
  for (let t = 0; t < n; t++) {
    buf.fill(0);
    for (let i = 0; i < win; i++) buf[i] = padded[t + i] * w[i];
    const X = fft.forward(buf);
    for (let k = 0; k < nfft / 2 + 1; k++) {
      spec[2 * k] = X[2 * k] ** 2 + X[2 * k + 1] ** 2;
      spec[2 * k + 1] = 0;
    }
    fft.inverse(spec, ac);
    let max = 0;
    for (let i = 0; i < win; i++) max = Math.max(max, Math.abs(ac[i]));
    if (max > 1e-30) for (let i = 0; i < win; i++) mean[i] += ac[i] / max;
  }
  for (let i = 0; i < win; i++) mean[i] /= n;
  let best = -Infinity;
  let bpmBest = START_BPM;
  for (let lag = 1; lag < win; lag++) {
    const bpm = (60 * sr) / (HOP * lag);
    if (bpm >= MAX_TEMPO) continue;
    const prior = -0.5 * ((Math.log2(bpm) - Math.log2(START_BPM)) / 1.0) ** 2;
    const score = Math.log1p(1e6 * mean[lag]) + prior;
    if (score > best) {
      best = score;
      bpmBest = bpm;
    }
  }
  return bpmBest;
}

/** librosa.beat.__beat_tracker (tempo statique, trim=False). Renvoie les indices de trames. */
export function trackBeats(env: Float64Array, bpm: number, sr = SR): number[] {
  const n = env.length;
  const fpb = Math.round(((sr / HOP) * 60) / bpm);
  const sd = std(env, 1);
  const onsets = Float64Array.from(env, (v) => v / (sd + 1e-30));
  const K = 2 * fpb + 1;
  const window = Float64Array.from({ length: K }, (_, i) => Math.exp(-0.5 * (((i - fpb) * 32) / fpb) ** 2));
  const local = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const k0 = Math.max(0, i + (K >> 1) - n + 1);
    const k1 = Math.min(i + (K >> 1), K);
    for (let k = k0; k < k1; k++) s += window[k] * onsets[i + (K >> 1) - k];
    local[i] = s;
  }
  let localMax = -Infinity;
  for (const v of local) localMax = Math.max(localMax, v);
  const thresh = 0.01 * localMax;
  const backlink = new Int32Array(n).fill(-1);
  const cum = new Float64Array(n);
  let first = true;
  const logFpb = Math.log(fpb);
  for (let i = 0; i < n; i++) {
    let bestScore = -Infinity;
    let loc = -1;
    for (let p = i - Math.round(fpb / 2); p > i - 2 * fpb - 1; p--) {
      if (p < 0) break;
      const score = cum[p] - TIGHTNESS * (Math.log(i - p) - logFpb) ** 2;
      if (score > bestScore) {
        bestScore = score;
        loc = p;
      }
    }
    cum[i] = loc >= 0 ? local[i] + bestScore : local[i];
    if (first && local[i] < thresh) backlink[i] = -1;
    else {
      backlink[i] = loc;
      first = false;
    }
  }
  // dernier temps : maximum local de cumscore ≥ 0,5 × médiane des maxima locaux
  const isMax = (i: number) =>
    i === 0 ? false : i === n - 1 ? cum[i] > cum[i - 1] : cum[i] > cum[i - 1] && cum[i] >= cum[i + 1];
  const maxima: number[] = [];
  for (let i = 0; i < n; i++) if (isMax(i)) maxima.push(cum[i]);
  const threshold = 0.5 * median(maxima);
  let tail = n - 1;
  for (let i = n - 1; i >= 0; i--) {
    if (isMax(i) && cum[i] >= threshold) {
      tail = i;
      break;
    }
  }
  const beats = new Uint8Array(n);
  for (let i = tail; i >= 0; i = backlink[i]) beats[i] = 1;
  // trim=False : on retire seulement les temps où le score local est nul aux extrémités
  for (let i = 0; i < n && local[i] <= 0; i++) beats[i] = 0;
  for (let i = n - 1; i >= 0 && local[i] <= 0; i--) beats[i] = 0;
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (beats[i]) out.push(i);
  return out;
}

function refineBpm(beats: Float64Array, fallback: number): number {
  const n = beats.length;
  if (n < 4) return fallback;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += i;
    sy += beats[i];
    sxx += i * i;
    sxy += i * beats[i];
  }
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  return slope > 0 ? 60 / slope : fallback;
}

function downbeatPhase(chroma: Matrix, beats: Float64Array, env: Float64Array, duration: number, bpb: number): number {
  if (beats.length < 2 * bpb) return 0;
  const bounds = Float64Array.from([...beats, duration]);
  const sync = syncFeatures(chroma, bounds);
  const n = sync.cols;
  const norms = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    let s = 0;
    for (let r = 0; r < 12; r++) s += sync.data[r * n + c] ** 2;
    norms[c] = Math.sqrt(s) + 1e-9;
  }
  const novelty = new Float64Array(n);
  for (let c = 1; c < n; c++) {
    let dot = 0;
    for (let r = 0; r < 12; r++) dot += (sync.data[r * n + c] / norms[c]) * (sync.data[r * n + c - 1] / norms[c - 1]);
    novelty[c] = 1 - dot;
  }
  const strength = Float64Array.from(beats, (b) => env[Math.min(Math.max(timeToFrame(b), 0), env.length - 1)]);
  let smax = 0;
  for (const v of strength) smax = Math.max(smax, v);
  let nmax = 0;
  for (const v of novelty) nmax = Math.max(nmax, v);
  const score = Float64Array.from(novelty, (v, i) => v / (nmax + 1e-9) + (0.5 * strength[i]) / (smax + 1e-9));
  let best = 0;
  let bestVal = -Infinity;
  for (let p = 0; p < bpb; p++) {
    let s = 0;
    let c = 0;
    for (let i = p; i < score.length; i += bpb) {
      s += score[i];
      c++;
    }
    const m = s / c;
    if (m > bestVal) {
      bestVal = m;
      best = p;
    }
  }
  return best;
}

/**
 * `env` : enveloppe d'attaques (agrégation médiane) de la batterie ou du mix ;
 * `chroma` : chroma_cqt (accordage estimé) de la partie harmonique.
 */
export function estimateBeats(env: Float64Array, chroma: Matrix, duration: number, sr = SR): BeatGrid {
  let tempo = START_BPM;
  let beats = new Float64Array(0);
  if (env.some((v) => v !== 0)) {
    tempo = estimateTempo(env, sr);
    beats = Float64Array.from(trackBeats(env, tempo, sr), (f) => (f * HOP) / sr).filter((b) => b >= 0 && b < duration);
  }
  const bpm = refineBpm(beats, tempo || 120);
  if (beats.length < 2) {
    const period = 60 / bpm;
    beats = Float64Array.from({ length: Math.ceil(duration / period) }, (_, i) => i * period).filter((b) => b < duration);
  }
  const phase = downbeatPhase(chroma, beats, env, duration, 4);
  const downbeats = beats.filter((_, i) => i >= phase && (i - phase) % 4 === 0);
  return { bpm, beats, downbeats, beatsPerBar: 4, backend: 'librosa-ts' };
}

