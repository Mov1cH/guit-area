/** Tonalité (port de guitarea/analysis/key.py) : Krumhansl-Schmuckler + indices de la grille d'accords. */
import { Matrix } from '../dsp/matrix';
import type { ChordSegment } from './chords';
import { TONIC_NAMES } from './common';

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
type Mode = 'major' | 'minor';
const DIATONIC: Record<Mode, Record<number, string[]>> = {
  major: { 0: ['maj'], 2: ['min'], 4: ['min'], 5: ['maj'], 7: ['maj'], 9: ['min'] },
  minor: { 0: ['min'], 3: ['maj'], 5: ['min'], 7: ['min', 'maj'], 8: ['maj'], 10: ['maj'] },
};
const W_PROFILE = 0.3;
const W_DIATONIC = 1.0;
const W_TONIC = 0.5;
const W_FIRST = 0.2;
const W_CADENCE = 0.15;
const MODES: Mode[] = ['major', 'minor'];

export interface KeyEstimate {
  tonicPc: number;
  mode: Mode;
  confidence: number;
  tonic: string;
}

const family = (q: string) => (q.startsWith('m') && !q.startsWith('maj') ? 'min' : 'maj');

function corrcoef(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = a.length;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < n; i++) {
    sab += (a[i] - ma) * (b[i] - mb);
    saa += (a[i] - ma) ** 2;
    sbb += (b[i] - mb) ** 2;
  }
  const r = sab / Math.sqrt(saa * sbb);
  return Number.isFinite(r) ? r : 0;
}

function profileScores(chroma: Matrix): Map<string, number> {
  const profile = new Float64Array(12);
  for (let c = 0; c < 12; c++) {
    let s = 0;
    const row = chroma.row(c);
    for (let t = 0; t < row.length; t++) s += row[t];
    profile[c] = chroma.cols ? s / chroma.cols : 0;
  }
  const out = new Map<string, number>();
  const any = profile.some((v) => v > 0);
  for (const mode of MODES) {
    const ref = mode === 'major' ? MAJOR : MINOR;
    for (let pc = 0; pc < 12; pc++) {
      const rolled = Array.from({ length: 12 }, (_, i) => ref[(i - pc + 12) % 12]);
      out.set(`${pc}|${mode}`, any ? corrcoef(profile, rolled) : 0);
    }
  }
  return out;
}

function chordScores(chords: ChordSegment[]): Map<string, number> {
  const played = chords.filter((c) => c.root >= 0 && c.duration > 0);
  const total = played.reduce((s, c) => s + c.duration, 0);
  const out = new Map<string, number>();
  for (const mode of MODES) for (let pc = 0; pc < 12; pc++) out.set(`${pc}|${mode}`, 0);
  if (total <= 0) return out;
  const first = played[0];
  const cadences = played.slice(1).filter((b, i) => played[i].quality === '7' && (played[i].root + 5) % 12 === b.root);
  for (const mode of MODES) {
    const tonicFamily = mode === 'major' ? 'maj' : 'min';
    for (let pc = 0; pc < 12; pc++) {
      const isTonic = (c: ChordSegment) => c.root === pc && family(c.quality) === tonicFamily;
      let diatonic = 0;
      let tonic = 0;
      for (const c of played) {
        if ((DIATONIC[mode][(c.root - pc + 12) % 12] ?? []).includes(family(c.quality))) diatonic += c.duration;
        if (isTonic(c)) tonic += c.duration;
      }
      const cadence = cadences.filter(isTonic).length / Math.max(played.length - 1, 1);
      out.set(
        `${pc}|${mode}`,
        (W_DIATONIC * diatonic) / total + (W_TONIC * tonic) / total + W_FIRST * (isTonic(first) ? 1 : 0) + W_CADENCE * Math.min(1, 4 * cadence),
      );
    }
  }
  return out;
}

export function estimateKey(chroma: Matrix, chords: ChordSegment[] = []): KeyEstimate {
  const prof = profileScores(chroma);
  const harm = chordScores(chords);
  const hasChords = [...harm.values()].some((v) => v !== 0);
  if (!hasChords && ![...prof.values()].some((v) => v !== 0)) return { tonicPc: 0, mode: 'major', confidence: 0, tonic: 'C' };
  const bestPossible = hasChords ? W_PROFILE + W_DIATONIC + W_TONIC + W_FIRST + W_CADENCE : 1;
  const weight = hasChords ? W_PROFILE : 1;
  const ranked: { score: number; pc: number; mode: Mode }[] = [];
  for (const mode of MODES)
    for (let pc = 0; pc < 12; pc++) {
      const k = `${pc}|${mode}`;
      ranked.push({ score: (weight * (prof.get(k) ?? 0) + (harm.get(k) ?? 0)) / bestPossible, pc, mode });
    }
  // tri décroissant sur (score, pc, mode) comme le tri de tuples Python
  ranked.sort((a, b) => b.score - a.score || b.pc - a.pc || (b.mode > a.mode ? 1 : b.mode < a.mode ? -1 : 0));
  const [best, second] = ranked;
  const conf = Math.min(Math.max(best.score, 0), 1) * Math.min(Math.max(0.5 + (best.score - second.score) / 0.1, 0), 1);
  return { tonicPc: best.pc, mode: best.mode, confidence: Math.round(conf * 1000) / 1000, tonic: TONIC_NAMES[best.pc] };
}
