/** Rythmique (port de guitarea/analysis/rhythm.py) : attaques, quantification, motif. */
import { HOP, melDb, onsetDetect, onsetStrength, powerSpectrogram, spectralFlatness } from '../dsp/features';
import { mean, median } from '../dsp/matrix';
import { SR } from './common';

export const STEPS_PER_BEAT = 4;
export const TOLERANCE = 0.4;
export const ACCENT_RATIO = 1.2;
export const MUTED_FLATNESS = 0.35;

export interface Onsets {
  times: number[];
  strengths: number[];
  muted: boolean[];
}

export interface RhythmEntry {
  sectionIndex: number;
  subdivision: number;
  pattern: string;
  accents: number[];
}

type Hits = Map<number, [number, boolean]>;

/** Arrondi « au pair le plus proche », comme round() en Python. */
export function roundHalfEven(x: number): number {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

export function detectOnsets(y: Float32Array, sr = SR): Onsets {
  const power = powerSpectrogram(y);
  const env = onsetStrength(melDb(power, sr), 'mean');
  const frames = onsetDetect(env);
  if (frames.length === 0) return { times: [], strengths: [], muted: [] };
  const flat = spectralFlatness(power);
  return {
    times: frames.map((f) => (f * HOP) / sr),
    strengths: frames.map((f) => env[f]),
    muted: frames.map((f) => flat[Math.min(Math.max(f + 1, 0), flat.length - 1)] > MUTED_FLATNESS),
  };
}

function barGrid(beats: number[], startIdx: number, beatsPerBar: number): number[] | null {
  if (startIdx + 1 >= beats.length) return null;
  const diffs = beats.slice(1).map((b, i) => b - beats[i]);
  const period = beats.length > 1 ? median(diffs) : 0.5;
  const known = beats.slice(startIdx, startIdx + beatsPerBar + 1);
  const grid = [...known];
  for (let k = 1; grid.length < beatsPerBar + 1; k++) grid.push(known[known.length - 1] + period * k);
  return grid;
}

export function quantizeBar(onsets: Onsets, grid: number[]): Hits {
  const nSteps = (grid.length - 1) * STEPS_PER_BEAT;
  const half = (grid[1] - grid[0]) / STEPS_PER_BEAT / 2;
  const hits: Hits = new Map();
  for (let i = 0; i < onsets.times.length; i++) {
    const t = onsets.times[i];
    if (!(t >= grid[0] - half && t < grid[grid.length - 1] - half)) continue;
    let right = 0; // searchsorted(side='right')
    while (right < grid.length && grid[right] <= t) right++;
    const beat = Math.min(Math.max(right - 1, 0), grid.length - 2);
    const pos = (beat + (t - grid[beat]) / (grid[beat + 1] - grid[beat])) * STEPS_PER_BEAT;
    const step = roundHalfEven(pos);
    const ok = Math.abs(pos - step) <= TOLERANCE && step >= 0 && step < nSteps;
    const s = onsets.strengths[i];
    const prev = hits.get(step);
    if (ok && (prev === undefined || s > prev[0])) hits.set(step, [s, onsets.muted[i]]);
  }
  return hits;
}

/** Part minimale des mesures où une case doit être jouée pour entrer dans le motif. */
export const CONSENSUS = 0.5;

/**
 * Motif d'une section : consensus case par case sur ses mesures (une case est gardée si elle est
 * jouée dans au moins CONSENSUS des mesures non vides). Plus robuste qu'un motif exact le plus
 * fréquent, qui sur un vrai morceau (attaques bruitées) tombait souvent sur une mesure isolée.
 */
export function patternFromBars(bars: Hits[], nSteps: number): Omit<RhythmEntry, 'sectionIndex'> | null {
  const played = bars.filter((b) => b.size > 0);
  if (played.length === 0) return null;
  const count = new Array<number>(nSteps).fill(0);
  for (const b of played) for (const s of b.keys()) if (s >= 0 && s < nSteps) count[s]++;
  const need = Math.max(1, Math.ceil(CONSENSUS * played.length - 1e-9));
  let best = count.flatMap((c, s) => (c >= need ? [s] : []));
  if (best.length === 0) {
    // aucune case majoritaire : on garde les cases les plus fréquentes
    const top = Math.max(...count);
    best = count.flatMap((c, s) => (c === top ? [s] : []));
  }
  const hitsAt = (s: number) => played.flatMap((b) => (b.has(s) ? [b.get(s)!] : []));
  const strength = new Map(best.map((s) => [s, mean(hitsAt(s).map((h) => h[0]))]));
  const muted = new Map(best.map((s) => [s, mean(hitsAt(s).map((h) => (h[1] ? 1 : 0))) > 0.5]));
  const factor = best.some((s) => s % 2 !== 0) ? 1 : 2;
  const subdivision = Math.floor(nSteps / factor);
  const chars = new Array<string>(subdivision).fill('-');
  for (const s of best) {
    const i = Math.floor(s / factor);
    chars[i] = muted.get(s) ? 'x' : i % 2 === 0 ? 'D' : 'U';
  }
  const med = median([...strength.values()]);
  const accents = best.filter((s) => strength.get(s)! >= ACCENT_RATIO * med).map((s) => Math.floor(s / factor));
  accents.sort((a, b) => a - b);
  return { subdivision, pattern: chars.join(''), accents };
}

export function extractRhythm(
  onsets: Onsets,
  beats: number[],
  downbeats: number[],
  sections: { start: number; end: number }[],
  beatsPerBar = 4,
): RhythmEntry[] {
  const key = (b: number) => Math.round(b * 1e4);
  const beatIndex = new Map(beats.map((b, i) => [key(b), i] as const));
  const bars: [number, Hits][] = [];
  for (const d of downbeats) {
    const idx = beatIndex.get(key(d));
    if (idx === undefined) continue;
    const grid = barGrid(beats, idx, beatsPerBar);
    if (grid) bars.push([d, quantizeBar(onsets, grid)]);
  }
  const out: RhythmEntry[] = [];
  sections.forEach((sec, i) => {
    const inSec = bars.filter(([t]) => sec.start - 1e-3 <= t && t < sec.end).map(([, h]) => h);
    const pat = patternFromBars(inSec, beatsPerBar * STEPS_PER_BEAT);
    if (pat) out.push({ sectionIndex: i, ...pat });
  });
  return out;
}
