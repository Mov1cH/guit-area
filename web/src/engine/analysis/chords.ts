/**
 * Accords (port de guitarea/analysis/chords.py) : CQT log-compressée, chroma aigu (≥ Do3) et
 * grave (Do1–Si3), 60 gabarits (maj, m, 7, m7, maj7) + `N`, lissage HMM (Viterbi) sur les temps.
 */
import { C1, cqt, cqToChroma } from '../dsp/cqt';
import { HOP } from '../dsp/features';
import { Matrix, percentile } from '../dsp/matrix';
import { SR, type NoteNames, round } from './common';

export const QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
};
const SEVENTH_WEIGHT = 0.8;
const PENALTY: Record<string, number> = { '7': 0.03, m7: 0.03, maj7: 0.08 };
const BASS_BONUS = 0.3;
const LOG_GAIN = 100;
const BETA = 25;
export const SELF_PROB = 0.85;
const SILENCE_RATIO = 0.08;
export const BINS_PER_OCTAVE = 36;
export const TREBLE_OCTAVE = 2;
export { LOG_GAIN };

export interface ChordLabel {
  root: number;
  quality: string;
}

export const LABELS: ChordLabel[] = [];
const TEMPLATES: Float64Array[] = [];
for (const [quality, intervals] of Object.entries(QUALITIES)) {
  for (let root = 0; root < 12; root++) {
    const t = new Float64Array(12);
    intervals.forEach((iv, k) => (t[(root + iv) % 12] = k === 3 ? SEVENTH_WEIGHT : 1));
    const n = Math.hypot(...t);
    for (let i = 0; i < 12; i++) t[i] /= n;
    TEMPLATES.push(t);
    LABELS.push({ root, quality });
  }
}

export interface ChordSegment {
  start: number;
  end: number;
  root: number; // -1 = N
  quality: string;
  confidence: number;
  duration: number;
}

/** |CQT| log-compressée → (chroma aigu, chroma grave). */
export function chordFeatures(y: Float32Array, sr = SR): { treble: Matrix; bass: Matrix; logCqt: Matrix } {
  const C = cqt(y, sr, { hop: HOP, fmin: C1, nBins: 7 * BINS_PER_OCTAVE, binsPerOctave: BINS_PER_OCTAVE, tuning: 0 });
  const max = C.max();
  for (let i = 0; i < C.data.length; i++) C.data[i] = Math.log1p((LOG_GAIN * C.data[i]) / (max + 1e-9));
  const split = TREBLE_OCTAVE * BINS_PER_OCTAVE;
  const treble = cqToChroma(C.sliceRows(split, C.rows), BINS_PER_OCTAVE, C1 * 2 ** TREBLE_OCTAVE);
  const bass = cqToChroma(C.sliceRows(0, split + BINS_PER_OCTAVE), BINS_PER_OCTAVE, C1);
  return { treble, bass, logCqt: C };
}

/** (61, n) probabilités par temps ; dernière ligne = N. Rangées par état. */
export function chordProbabilities(treble: Matrix, energy: Float64Array, bass?: Matrix): Float64Array[] {
  const n = treble.cols;
  const S = LABELS.length;
  const scores: Float64Array[] = Array.from({ length: S + 1 }, () => new Float64Array(n));
  let globalMax = -Infinity;
  for (let t = 0; t < n; t++) {
    let norm = 0;
    for (let c = 0; c < 12; c++) norm += treble.data[c * n + t] ** 2;
    norm = Math.sqrt(norm) + 1e-9;
    let bmax = 0;
    if (bass) for (let c = 0; c < 12; c++) bmax = Math.max(bmax, bass.data[c * n + t]);
    for (let s = 0; s < S; s++) {
      const tpl = TEMPLATES[s];
      let dot = 0;
      for (let c = 0; c < 12; c++) dot += tpl[c] * (treble.data[c * n + t] / norm);
      let v = dot - (PENALTY[LABELS[s].quality] ?? 0);
      if (bass) v += (BASS_BONUS * bass.data[LABELS[s].root * n + t]) / (bmax + 1e-9);
      scores[s][t] = v;
      if (v > globalMax) globalMax = v;
    }
  }
  const p90 = energy.length ? percentile(energy, 90) : 0;
  for (let t = 0; t < n; t++) scores[S][t] = energy[t] / (p90 + 1e-9) < SILENCE_RATIO ? globalMax + 1 : 0;
  for (let t = 0; t < n; t++) {
    let m = -Infinity;
    for (let s = 0; s <= S; s++) m = Math.max(m, scores[s][t]);
    let z = 0;
    for (let s = 0; s <= S; s++) {
      const e = Math.exp(BETA * (scores[s][t] - m));
      scores[s][t] = e;
      z += e;
    }
    for (let s = 0; s <= S; s++) scores[s][t] /= z;
  }
  return scores;
}

const TINY = 2.2250738585072014e-308;

/** librosa.sequence.viterbi avec transition_loop(nStates, selfProb) et a priori uniforme. */
export function viterbiLoop(prob: Float64Array[], selfProb: number): Int32Array {
  const S = prob.length;
  const n = prob[0]?.length ?? 0;
  const path = new Int32Array(n);
  if (n === 0) return path;
  const logSelf = Math.log(selfProb + TINY);
  const logOther = Math.log((1 - selfProb) / (S - 1) + TINY);
  const ptr = new Int32Array(n * S);
  let value = new Float64Array(S);
  let next = new Float64Array(S);
  for (let s = 0; s < S; s++) value[s] = Math.log(prob[s][0] + TINY) + Math.log(1 / S + TINY);
  for (let t = 1; t < n; t++) {
    // meilleur et second meilleur prédécesseur (transition hors boucle uniforme)
    let b1 = 0;
    let b2 = -1;
    for (let s = 1; s < S; s++) {
      if (value[s] > value[b1]) {
        b2 = b1;
        b1 = s;
      } else if (b2 < 0 || value[s] > value[b2]) b2 = s;
    }
    for (let j = 0; j < S; j++) {
      const other = j === b1 ? b2 : b1;
      const stay = value[j] + logSelf;
      const move = value[other] + logOther;
      let from: number;
      let best: number;
      if (stay > move || (stay === move && j < other)) {
        from = j;
        best = stay;
      } else {
        from = other;
        best = move;
      }
      ptr[t * S + j] = from;
      next[j] = Math.log(prob[j][t] + TINY) + best;
    }
    [value, next] = [next, value];
  }
  let last = 0;
  for (let s = 1; s < S; s++) if (value[s] > value[last]) last = s;
  path[n - 1] = last;
  for (let t = n - 1; t > 0; t--) path[t - 1] = ptr[t * S + path[t]];
  return path;
}

export function decode(treble: Matrix, energy: Float64Array, bounds: Float64Array, bass?: Matrix): ChordSegment[] {
  const n = treble.cols;
  if (n === 0) return [];
  const prob = chordProbabilities(treble, energy, bass);
  const path = viterbiLoop(prob, SELF_PROB);
  const segments: ChordSegment[] = [];
  let start = 0;
  for (let i = 1; i <= n; i++) {
    if (i === n || path[i] !== path[start]) {
      const state = path[start];
      const label = state === LABELS.length ? { root: -1, quality: 'N' } : LABELS[state];
      let c = 0;
      for (let t = start; t < i; t++) c += prob[state][t];
      const conf = Math.min(Math.max(c / (i - start), 0), 1);
      segments.push({ start: bounds[start], end: bounds[i], root: label.root, quality: label.quality, confidence: conf, duration: bounds[i] - bounds[start] });
      start = i;
    }
  }
  return segments;
}

export function toContract(segments: ChordSegment[], names: NoteNames) {
  return segments.map((s) => ({
    start: round(s.start),
    end: round(s.end),
    symbol: s.root < 0 ? 'N' : `${names[s.root]}${s.quality}`,
    confidence: round(s.confidence),
    userEdited: false,
  }));
}
