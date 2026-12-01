/** Grattage ou arpège (port de guitarea/analysis/style.py, variante polyphonie aux attaques). */
import { C1, cqt } from '../dsp/cqt';
import { HOP } from '../dsp/features';
import { median } from '../dsp/matrix';
import { BINS_PER_OCTAVE, LOG_GAIN, TREBLE_OCTAVE } from './chords';
import { SR, timeToFrame } from './common';

export const STRUM_MIN_PCS = 2.5;
export const RISE_RATIO = 0.4;
export const MIN_ONSETS = 3;
export const PRE_FRAMES = 3;
export const POST_FRAMES = 4;

export type GuitarStyle = 'strum' | 'arpeggio';

/** Énergie (12 × T) par classe de hauteur à partir de Do3 (CQT log, accord 0). */
export function pitchClassEnergy(y: Float32Array, sr = SR): Float64Array[] {
  const fmin = C1 * 2 ** TREBLE_OCTAVE * 2 ** (-1 / BINS_PER_OCTAVE);
  const nBins = (7 - TREBLE_OCTAVE) * BINS_PER_OCTAVE;
  const C = cqt(y, sr, { hop: HOP, fmin, nBins, binsPerOctave: BINS_PER_OCTAVE, tuning: 0 });
  const max = C.max() + 1e-9;
  const T = C.cols;
  const perPc = BINS_PER_OCTAVE / 12;
  const out = Array.from({ length: 12 }, () => new Float64Array(T));
  for (let b = 0; b < nBins; b++) {
    const pc = Math.floor((b % BINS_PER_OCTAVE) / perPc);
    const row = out[pc];
    for (let t = 0; t < T; t++) row[t] += Math.log1p((LOG_GAIN * C.data[b * T + t]) / max);
  }
  return out;
}

export function onsetPolyphony(energy: Float64Array[], onsetTimes: number[], sr = SR): number[] {
  const T = energy[0]?.length ?? 0;
  return onsetTimes.map((t) => {
    const f = timeToFrame(t, sr);
    if (f - PRE_FRAMES < 0 || f + POST_FRAMES >= T) return NaN;
    const rise = energy.map((row) => {
      let before = 0;
      for (let k = f - PRE_FRAMES; k < f; k++) before += row[k];
      before /= PRE_FRAMES;
      let after = -Infinity;
      for (let k = f + 1; k < f + 1 + POST_FRAMES; k++) after = Math.max(after, row[k]);
      return Math.max(after - before, 0);
    });
    const top = Math.max(...rise);
    return top <= 1e-6 ? NaN : rise.filter((r) => r >= RISE_RATIO * top).length;
  });
}

export function classify(polyphony: number[]): GuitarStyle | null {
  const values = polyphony.filter((p) => !Number.isNaN(p));
  if (values.length < MIN_ONSETS) return null;
  return median(values) >= STRUM_MIN_PCS ? 'strum' : 'arpeggio';
}

export function sectionStyles(onsetTimes: number[], polyphony: number[], sections: { start: number; end: number }[]): (GuitarStyle | null)[] {
  return sections.map((sec) => classify(polyphony.filter((_, i) => onsetTimes[i] >= sec.start && onsetTimes[i] < sec.end)));
}
