/** Sections (port de guitarea/analysis/sections.py) : nouveauté en damier + étiquetage. */
import { Matrix } from '../dsp/matrix';
import { round } from './common';

export const MIN_BARS = 4;
export const KERNEL_HALF = 4;
export const ENERGY_DB_SCALE = 3.0;
export const W_ENERGY_SSM = 0.5;
export const SAME_GROUP_DB = 3.0;
export const PEAK_STD = 0.5;
export const SAME_GROUP_SIM = 0.95;
const W_REPEAT = 1.0;
const W_ENERGY = 1.0;

export type SectionLabel = 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro' | 'section';
export interface SectionSpan {
  label: SectionLabel;
  start: number;
  end: number;
}

export function toDb(energy: ArrayLike<number>): Float64Array {
  return Float64Array.from(energy, (e) => 20 * Math.log10(Math.max(e, 1e-6)));
}

function unitColumns(features: Matrix): Float64Array[] {
  const cols: Float64Array[] = [];
  for (let c = 0; c < features.cols; c++) {
    const v = Float64Array.from(features.column(c));
    let n = 0;
    for (const x of v) n += x * x;
    n = Math.sqrt(n) + 1e-9;
    for (let i = 0; i < v.length; i++) v[i] /= n;
    cols.push(v);
  }
  return cols;
}

function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export function similarity(features: Matrix, energyDb?: Float64Array): Float64Array[] {
  const f = unitColumns(features);
  const n = f.length;
  return f.map((fi, i) => {
    const row = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      let s = dot(fi, f[j]);
      if (energyDb) s = (1 - W_ENERGY_SSM) * s + W_ENERGY_SSM * Math.exp(-Math.abs(energyDb[i] - energyDb[j]) / ENERGY_DB_SCALE);
      row[j] = s;
    }
    return row;
  });
}

export function novelty(features: Matrix, energyDb?: Float64Array, half = KERNEL_HALF): Float64Array {
  const ssm = similarity(features, energyDb);
  const n = ssm.length;
  const out = new Float64Array(n);
  for (let i = half; i < n - half + 1; i++) {
    let s = 0;
    for (let a = -half; a < half; a++) {
      for (let b = -half; b < half; b++) {
        const sign = (a < 0 ? -1 : 1) * (b < 0 ? -1 : 1);
        s += sign * ssm[i + a][i + b];
      }
    }
    out[i] = s;
  }
  return out;
}

export function boundaries(features: Matrix, energyDb?: Float64Array, minBars = MIN_BARS): number[] {
  const n = features.cols;
  const nov = novelty(features, energyDb, Math.min(KERNEL_HALF, Math.max(1, Math.floor(n / 4))));
  if (n < 2 * minBars) return [0];
  const inner = Array.from(nov.subarray(minBars, n - minBars + 1));
  if (inner.length === 0) return [0];
  const mu = inner.reduce((a, b) => a + b, 0) / inner.length;
  const sd = Math.sqrt(inner.reduce((a, b) => a + (b - mu) ** 2, 0) / inner.length);
  const threshold = mu + PEAK_STD * sd;
  const candidates: number[] = [];
  for (let i = minBars; i < n - minBars + 1; i++) {
    if (nov[i] > threshold && nov[i] >= nov[Math.max(i - 1, 0)] && nov[i] >= nov[Math.min(i + 1, n - 1)]) candidates.push(i);
  }
  // tri stable par nouveauté décroissante, comme sorted(key=-nov) en Python
  const order = candidates.map((i, k) => [i, k]).sort((x, y) => nov[y[0]] - nov[x[0]] || x[1] - y[1]).map(([i]) => i);
  const chosen: number[] = [];
  for (const i of order) if (chosen.every((j) => Math.abs(i - j) >= minBars)) chosen.push(i);
  return [0, ...chosen.sort((a, b) => a - b)];
}

function spanMean(v: ArrayLike<number>, a: number, b: number): number {
  let s = 0;
  for (let i = a; i < b; i++) s += v[i];
  return s / (b - a);
}

export function groupSpans(features: Matrix, spans: [number, number][], energyDb?: Float64Array, sim = SAME_GROUP_SIM): number[] {
  const means = spans.map(([a, b]) => {
    const m = new Float64Array(features.rows);
    for (let r = 0; r < features.rows; r++) m[r] = spanMean(features.row(r), a, b);
    const n = Math.sqrt(dot(m, m)) + 1e-9;
    return m.map((x) => x / n);
  });
  const levels = spans.map(([a, b]) => (energyDb ? spanMean(energyDb, a, b) : 0));
  const groups = new Array<number>(spans.length).fill(-1);
  for (let i = 0; i < spans.length; i++) {
    if (groups[i] >= 0) continue;
    groups[i] = i;
    for (let j = i + 1; j < spans.length; j++) {
      if (groups[j] < 0 && dot(means[i], means[j]) >= sim && Math.abs(levels[i] - levels[j]) <= SAME_GROUP_DB) groups[j] = i;
    }
  }
  return groups;
}

export function labelSpans(groups: number[], energies: number[]): SectionLabel[] {
  const n = groups.length;
  if (n === 1) return ['section'];
  const counts = new Map<number, number>();
  for (const g of groups) counts.set(g, (counts.get(g) ?? 0) + 1);
  const eMin = Math.min(...energies);
  const ptp = Math.max(...energies) - eMin;
  const eNorm = energies.map((e) => (e - eMin) / (ptp + 1e-9));
  const groupEnergy = new Map<number, number>();
  for (const g of counts.keys()) {
    const vals = eNorm.filter((_, i) => groups[i] === g);
    groupEnergy.set(g, vals.reduce((a, b) => a + b, 0) / vals.length);
  }
  const repeated = [...counts.keys()].filter((g) => counts.get(g)! > 1);
  const names = new Map<number, SectionLabel>();
  if (repeated.length > 0) {
    const top = Math.max(...repeated.map((g) => counts.get(g)!));
    const score = (g: number) => W_REPEAT * (counts.get(g)! / top) + W_ENERGY * groupEnergy.get(g)!;
    let chorus = repeated[0];
    for (const g of repeated.slice(1)) {
      const d = score(g) - score(chorus);
      if (d > 0 || (d === 0 && -g > -chorus)) chorus = g;
    }
    names.set(chorus, 'chorus');
    const others = repeated.filter((g) => g !== chorus);
    if (others.length > 0) {
      let verse = others[0];
      for (const g of others) if (groups.indexOf(g) < groups.indexOf(verse)) verse = g;
      names.set(verse, 'verse');
    }
  }
  let firstChorus = groups.findIndex((g) => names.get(g) === 'chorus');
  if (firstChorus < 0) firstChorus = n;
  return groups.map((g, i) => {
    const name = names.get(g);
    if (name) return name;
    if (counts.get(g)! > 1) return 'section';
    if (i === 0 && n > 2) return 'intro';
    if (i === n - 1 && n > 2) return 'outro';
    if (i > firstChorus) return 'bridge';
    return 'section';
  });
}

/** `features` (d × mesures), `barBounds` (secondes, mesures + 1), `energy` (une valeur par mesure). */
export function segment(features: Matrix, barBounds: ArrayLike<number>, energy: ArrayLike<number>, duration: number): SectionSpan[] {
  const nBars = features.cols;
  if (nBars < 2 * MIN_BARS) return [{ label: 'section', start: 0, end: round(duration, 3) }];
  const db = toDb(energy);
  const starts = boundaries(features, db);
  const spans = starts.map((a, i) => [a, i + 1 < starts.length ? starts[i + 1] : nBars] as [number, number]);
  const groups = groupSpans(features, spans, db);
  const merged: [number, number][] = [];
  const mergedGroups: number[] = [];
  spans.forEach((span, k) => {
    const g = groups[k];
    if (mergedGroups.length > 0 && mergedGroups[mergedGroups.length - 1] === g) merged[merged.length - 1] = [merged[merged.length - 1][0], span[1]];
    else {
      merged.push([...span]);
      mergedGroups.push(g);
    }
  });
  const labels = labelSpans(mergedGroups, merged.map(([a, b]) => spanMean(energy, a, b)));
  return merged.map(([a, b], i) => ({
    label: labels[i],
    start: round(a === 0 ? 0 : barBounds[a], 3),
    end: round(b === nBars ? duration : barBounds[b], 3),
  }));
}
