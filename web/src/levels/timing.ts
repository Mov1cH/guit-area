/** Grille temporelle : temps, mesures, demi-mesures. Port fidèle de engine/guitarea/levels/timing.py. */
import { median } from './pyround';

export class Meter {
  constructor(
    readonly numerator = 4,
    readonly denominator = 4,
  ) {}

  get compound(): boolean {
    return this.denominator === 8 && this.numerator % 3 === 0 && this.numerator > 3;
  }

  private get simpleDen(): boolean {
    return [2, 4, 8, 16].includes(this.denominator);
  }

  /** Doubles croches par mesure. */
  get steps16(): number {
    return this.simpleDen ? this.numerator * Math.floor(16 / this.denominator) : 16;
  }

  /** Doubles croches par temps (6 en mesure composée). */
  get beatSteps16(): number {
    if (this.compound) return 6;
    return this.simpleDen ? Math.floor(16 / this.denominator) : 4;
  }

  toString(): string {
    return `${this.numerator}/${this.denominator}`;
  }
}

const INT_RE = /^\s*[+-]?\d+\s*$/;

export function parseMeter(sig: unknown): Meter {
  const parts = String(sig).split('/');
  if (parts.length === 2 && INT_RE.test(parts[0]) && INT_RE.test(parts[1])) {
    const num = Number.parseInt(parts[0], 10);
    const den = Number.parseInt(parts[1], 10);
    if (num > 0 && den > 0) return new Meter(num, den);
  }
  return new Meter();
}

export class Grid {
  constructor(
    readonly beats: number[],
    readonly downbeats: number[],
    readonly meter: Meter,
    readonly barDuration: number,
    readonly hasBeats: boolean,
  ) {}

  /** Débuts de mesure dans [start, end), extrapolés au-delà des downbeats connus. */
  barStarts(start: number, end: number): number[] {
    const eps = 1e-6;
    const dbs = this.downbeats;
    const bar = this.barDuration;
    const out = dbs.filter((t) => start - eps <= t && t < end - eps);
    let t: number;
    if (!dbs.length) t = start;
    else if (dbs[dbs.length - 1] >= start - eps) t = dbs[dbs.length - 1] + bar;
    else t = dbs[dbs.length - 1] + bar * Math.ceil((start - eps - dbs[dbs.length - 1]) / bar);
    while (t < end - eps) {
      out.push(t);
      t += bar;
    }
    return out.length ? out : [start];
  }

  barLengthAt(t: number): number {
    const d = this.downbeats;
    for (let i = 0; i + 1 < d.length; i++) if (d[i] <= t && t < d[i + 1]) return d[i + 1] - d[i];
    return this.barDuration;
  }

  /** Frontières de fusion pour une grille « bar », « half » ou « beat ». */
  points(kind: 'bar' | 'half' | 'beat'): number[] {
    if (kind === 'beat') return [...this.beats];
    if (kind === 'bar') return [...this.downbeats];
    const pts: number[] = [];
    const dbs = this.downbeats.length
      ? [...this.downbeats, this.downbeats[this.downbeats.length - 1] + this.barDuration]
      : [];
    for (let i = 0; i + 1 < dbs.length; i++) {
      const a = dbs[i];
      const b = dbs[i + 1];
      const inBar = [a, ...this.beats.filter((x) => a + 1e-6 < x && x < b - 1e-6)];
      pts.push(a);
      pts.push(inBar.length >= 2 ? inBar[Math.floor(inBar.length / 2)] : (a + b) / 2);
    }
    return pts;
  }
}

function pairDiffs(xs: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < xs.length; i++) out.push(xs[i + 1] - xs[i]);
  return out;
}

function numbers(v: unknown): number[] {
  return (Array.isArray(v) ? v : []).map((x) => Number(x)).sort((a, b) => a - b);
}

export function buildGrid(doc: { tempo?: unknown }, tEnd: number): Grid {
  const tempo = (doc.tempo ?? {}) as { timeSignature?: unknown; beats?: unknown; downbeats?: unknown; bpm?: unknown };
  const meter = parseMeter(tempo.timeSignature);
  let beats = numbers(tempo.beats);
  let downbeats = numbers(tempo.downbeats);
  const bpm = Number(tempo.bpm) || 0;
  const beatsPerBar = meter.compound ? Math.floor(meter.numerator / 3) : meter.numerator;
  const hasBeats = beats.length > 0 || bpm > 0;
  if (!beats.length && bpm > 0) {
    const period = (60.0 / bpm) * (meter.compound ? 1.5 : 1.0);
    const start = downbeats.length ? downbeats[0] : 0.0;
    const n = Math.trunc(Math.max(0.0, tEnd - start) / period) + 1;
    beats = Array.from({ length: n }, (_, k) => start + k * period);
  }
  if (!downbeats.length && beats.length) downbeats = beats.filter((_, i) => i % beatsPerBar === 0);
  let bar: number;
  if (downbeats.length >= 2) bar = median(pairDiffs(downbeats));
  else if (beats.length >= 2) bar = median(pairDiffs(beats)) * beatsPerBar;
  else bar = 2.0;
  bar = bar > 0 ? bar : 2.0;
  if (downbeats.length) {
    while (downbeats[downbeats.length - 1] + bar < tEnd - 1e-6) downbeats.push(downbeats[downbeats.length - 1] + bar);
  }
  if (beats.length >= 2) {
    const period = median(pairDiffs(beats));
    while (period > 0 && beats[beats.length - 1] + period < tEnd - 1e-6) beats.push(beats[beats.length - 1] + period);
  }
  return new Grid(beats, downbeats, meter, bar, hasBeats);
}
