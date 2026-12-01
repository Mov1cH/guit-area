/** Outils partagés (port de guitarea/analysis/common.py). */
import { HOP } from '../dsp/features';
import { Matrix, median } from '../dsp/matrix';

export const SR = 22050;
export const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export const TONIC_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export type NoteNames = readonly string[];

export function noteNamesForKey(tonicPc: number, mode: 'major' | 'minor'): NoteNames {
  const majorPc = mode === 'major' ? tonicPc : (tonicPc + 3) % 12;
  return [5, 10, 3, 8, 1, 6].includes(majorPc) ? FLATS : SHARPS;
}

/** librosa.time_to_frames : floor(floor(t × sr) / hop). */
export function timeToFrame(t: number, sr = SR): number {
  return Math.floor(Math.trunc(t * sr) / HOP);
}

export function frameToTime(f: number, sr = SR): number {
  return (f * HOP) / sr;
}

/** Bornes [0, temps…, fin] strictement croissantes. */
export function beatBoundaries(beats: ArrayLike<number>, duration: number): Float64Array {
  const inner = Array.from(beats).filter((b) => b > 0.05 && b < duration - 0.05);
  return Float64Array.from([...new Set([0, ...inner, duration])].sort((a, b) => a - b));
}

/** Agrège des trames (d, T) sur les segments `bounds` (secondes), médiane ou moyenne. */
export function syncFeatures(feat: Matrix, bounds: ArrayLike<number>, aggregate: 'median' | 'mean' = 'median', sr = SR): Matrix {
  const n = bounds.length - 1;
  const out = new Matrix(feat.rows, Math.max(n, 0));
  const T = feat.cols;
  const frames = Array.from(bounds, (b) => Math.min(Math.max(timeToFrame(b, sr), 0), T));
  const tmp = new Float64Array(T);
  for (let i = 0; i < n; i++) {
    const a = frames[i];
    const b = Math.min(Math.max(frames[i + 1], frames[i] + 1), T);
    if (b <= a) continue;
    for (let r = 0; r < feat.rows; r++) {
      const row = feat.data.subarray(r * T + a, r * T + b);
      let v: number;
      if (aggregate === 'mean') {
        let s = 0;
        for (let j = 0; j < row.length; j++) s += row[j];
        v = s / row.length;
      } else {
        tmp.set(row);
        v = median(tmp.subarray(0, row.length));
      }
      out.data[r * n + i] = v;
    }
  }
  return out;
}

export function syncVector(v: ArrayLike<number>, bounds: ArrayLike<number>, aggregate: 'median' | 'mean' = 'mean'): Float64Array {
  const m = new Matrix(1, v.length, Float32Array.from(v));
  return Float64Array.from(syncFeatures(m, bounds, aggregate).row(0));
}

export function round(x: number, digits = 3): number {
  const p = 10 ** digits;
  return Math.round(x * p) / p;
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Analyse annulée', 'AbortError');
}
