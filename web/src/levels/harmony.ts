/**
 * Adaptation de la grille d'accords à un niveau. Port fidèle de engine/guitarea/levels/harmony.py :
 * réduction -> capodastre -> substitution -> fusion -> choix des formes -> écart harmonique.
 */
import type { LevelKey } from '@/lib/analysis';
import { bisectRight, cmpTuple, mod, pyRound } from './pyround';
import { indexKey, shapeIndex, slashVariant, transitionCost, type ShapeEntry } from './shapes';
import { allows, LEVELS, QUALITY_CHAIN, type LevelSpec } from './spec';
import { Chord, chordTones, Key, popcount } from './theory';

export const SUBST_PENALTY = 4.0;
export const CHAIN_PENALTY = 1.0;
export const TRANSITION_WEIGHT = 0.5;
export const TRANSPOSE_PENALTY = 4.0;
export const WRONG_SIMILARITY = 0.5;
export const VERY_SIMPLIFIED_RATIO = 0.2;

export interface Resolution {
  /** Accord joué (relatif au capodastre). */
  played: Chord;
  shapes: readonly ShapeEntry[];
  substituted: boolean;
  cost: number;
}

const VOCAB = new Map<LevelKey, Map<string, ShapeEntry[]>>();

export function vocabulary(level: LevelKey): Map<string, ShapeEntry[]> {
  let out = VOCAB.get(level);
  if (!out) {
    const spec = LEVELS[level];
    out = new Map();
    for (const [key, shapes] of shapeIndex()) {
      const ok = shapes.filter((s) => allows(spec, s));
      if (ok.length) out.set(key, ok);
    }
    VOCAB.set(level, out);
  }
  return out;
}

function minDiff(shapes: readonly ShapeEntry[]): number {
  return Math.min(...shapes.map((s) => s.difficulty));
}

const RESOLVE_CACHE = new Map<string, Resolution>();

/** Vide les caches (tests de performance à froid). */
export function clearCaches(): void {
  RESOLVE_CACHE.clear();
  VOCAB.clear();
  VOCAB_ENTRIES.clear();
}

/** Réduit puis, si besoin, substitue un accord (déjà exprimé relativement au capodastre). */
export function resolve(level: LevelKey, root: number, quality: string, bass: number | null, keyMajor: number): Resolution {
  const ck = `${level}|${root}|${quality}|${bass}|${keyMajor}`;
  const hit = RESOLVE_CACHE.get(ck);
  if (hit) return hit;
  const res = resolveUncached(level, root, quality, bass, keyMajor);
  RESOLVE_CACHE.set(ck, res);
  return res;
}

function resolveUncached(level: LevelKey, root: number, quality: string, bass: number | null, keyMajor: number): Resolution {
  const spec = LEVELS[level];
  const vocab = vocabulary(level);
  let forced = true;
  for (const q of QUALITY_CHAIN[quality]) {
    if (spec.qualities !== null && !spec.qualities.has(q)) continue;
    const shapes = vocab.get(indexKey(root, q));
    if (shapes && shapes.length) {
      const penalty = forced ? 0.0 : CHAIN_PENALTY;
      if (spec.keepBass && bass !== null && bass !== root) {
        const slash: ShapeEntry[] = [];
        for (const s of shapes) {
          const v = slashVariant(s, bass);
          if (v !== null && allows(spec, v)) slash.push(v);
        }
        if (slash.length) return { played: new Chord(root, q, [], bass), shapes: slash, substituted: false, cost: minDiff(slash) + penalty };
      }
      return { played: new Chord(root, q), shapes, substituted: false, cost: minDiff(shapes) + penalty };
    }
    forced = false;
  }
  return substitute(spec, root, quality, new Key(keyMajor));
}

interface VocabEntry {
  cand: Chord;
  tones: number;
  diff: number;
  shapes: ShapeEntry[];
}

const VOCAB_ENTRIES = new Map<LevelKey, VocabEntry[]>();

function vocabEntries(level: LevelKey): VocabEntry[] {
  let out = VOCAB_ENTRIES.get(level);
  if (!out) {
    const items = [...vocabulary(level)].map(([k, shapes]) => {
      const cut = k.indexOf('|');
      return { r: Number(k.slice(0, cut)), q: k.slice(cut + 1), shapes };
    });
    items.sort((a, b) => cmpTuple([a.r, a.q], [b.r, b.q]));
    out = items.map(({ r, q, shapes }) => {
      const cand = new Chord(r, q);
      return { cand, tones: chordTones(cand), diff: minDiff(shapes), shapes };
    });
    VOCAB_ENTRIES.set(level, out);
  }
  return out;
}

/** Accord du vocabulaire le plus proche : notes communes, même fondamentale, relatif, même fonction,
 *  diatonique, puis forme la plus facile. */
function substitute(spec: LevelSpec, root: number, quality: string, key: Key): Resolution {
  const target = new Chord(root, quality);
  const tt = chordTones(target, false);
  const tFunc = key.function(target);
  const scale = key.scale();
  let best: VocabEntry | null = null;
  let bestScore: (number | boolean | string)[] | null = null;
  for (const e of vocabEntries(spec.name)) {
    const r = e.cand.root;
    const relative =
      (target.isMinor && !e.cand.isMinor && r === mod(root + 3, 12)) ||
      (!target.isMinor && e.cand.isMinor && r === mod(root + 9, 12));
    const score = [
      popcount(tt & e.tones),
      r === root,
      relative,
      tFunc !== null && key.function(e.cand) === tFunc,
      (e.tones & ~scale) === 0,
      -e.diff,
      -r,
      e.cand.quality,
    ];
    if (bestScore === null || cmpTuple(score, bestScore) > 0) {
      best = e;
      bestScore = score;
    }
  }
  const b = best!;
  return { played: b.cand, shapes: b.shapes, substituted: true, cost: minDiff(b.shapes) + SUBST_PENALTY };
}

/** [capo, transposition, coût] minimisant la somme des difficultés des formes nécessaires. */
export function chooseCapo(spec: LevelSpec, sounding: Chord[], key: Key, transposes: readonly number[] = [0]): [number, number, number] {
  const seen = new Map<string, [number, string, number | null]>();
  for (const c of sounding) seen.set(`${c.root}|${c.quality}|${c.bass}`, [c.root, c.quality, c.bass]);
  const distinct = [...seen.values()].sort((a, b) => cmpTuple([a[0], a[1], a[2] ?? -1], [b[0], b[1], b[2] ?? -1]));
  let best: [number, number, number, number] | null = null;
  for (const t of transposes) {
    const tpen = t === 0 ? 0.0 : TRANSPOSE_PENALTY + Math.abs(t);
    for (const capo of spec.capoPositions) {
      const shift = t - capo;
      let cost = tpen + spec.capoPenalty * capo;
      for (const [r, q, b] of distinct) {
        cost += resolve(spec.name, mod(r + shift, 12), q, b === null ? null : mod(b + shift, 12), mod(key.majorTonic + shift, 12)).cost;
      }
      const cand: [number, number, number, number] = [pyRound(cost, 6), capo, Math.abs(t), t];
      if (best === null || cmpTuple(cand, best) < 0) best = cand;
    }
  }
  if (best === null) return [0, 0, 0.0];
  return [best[1], best[3], best[0]];
}

// --- Fusion ------------------------------------------------------------------

export interface Segment {
  start: number;
  end: number;
  /** Identifiant de l'accord joué (« N » si pas d'accord). */
  key: string;
  /** Index de l'accord détecté. */
  source: number;
}

export type Merged = [number, number, string, number];

function argmaxFirst<K>(m: Map<K, number>, better: (a: K, b: K) => boolean): K {
  let best: K | undefined;
  for (const k of m.keys()) if (best === undefined || better(k, best)) best = k;
  return best as K;
}

/** Accord dominant par case de grille, puis fusion des cases identiques (points = null : pas de grille). */
export function mergeSegments(segments: Segment[], points: number[] | null): Merged[] {
  if (!segments.length) return [];
  const t0 = segments[0].start;
  const tEnd = Math.max(...segments.map((s) => s.end));
  let cells: [number, number][];
  if (points === null) {
    cells = segments.map((s) => [s.start, s.end]);
  } else {
    const bounds = [t0, ...points.filter((p) => t0 + 1e-6 < p && p < tEnd - 1e-6), tEnd];
    cells = [];
    for (let i = 0; i + 1 < bounds.length; i++) cells.push([bounds[i], bounds[i + 1]]);
  }
  const srcKey = new Map(segments.map((s) => [s.source, s.key]));
  const out: { a: number; b: number; key: string; src: Map<number, number> }[] = [];
  let j = 0;
  for (const [a, b] of cells) {
    while (j < segments.length && segments[j].end <= a + 1e-9) j++;
    const perKey = new Map<string, number>();
    const perSrc = new Map<number, number>();
    for (let k = j; k < segments.length && segments[k].start < b - 1e-9; k++) {
      const s = segments[k];
      const ov = Math.min(b, s.end) - Math.max(a, s.start);
      if (ov > 0) {
        perKey.set(s.key, (perKey.get(s.key) ?? 0.0) + ov);
        perSrc.set(s.source, (perSrc.get(s.source) ?? 0.0) + ov);
      }
    }
    if (!perKey.size) continue;
    const key = argmaxFirst(perKey, (x, y) => perKey.get(x)! > perKey.get(y)!);
    const srcs = new Map([...perSrc].filter(([i]) => srcKey.get(i) === key));
    const last = out[out.length - 1];
    if (last && last.key === key && Math.abs(last.b - a) < 1e-6) {
      last.b = b;
      for (const [i, v] of srcs) last.src.set(i, (last.src.get(i) ?? 0.0) + v);
    } else {
      out.push({ a, b, key, src: srcs });
    }
  }
  return out.map(({ a, b, key, src }) => [
    a, b, key,
    argmaxFirst(src, (x, y) => cmpTuple([src.get(x)!, -x], [src.get(y)!, -y]) > 0),
  ]);
}

// --- Choix des formes ----------------------------------------------------------

/** Viterbi : minimise Σ difficulté + TRANSITION_WEIGHT × doigts à déplacer. */
export function selectShapes(options: (readonly ShapeEntry[] | null)[]): (ShapeEntry | null)[] {
  const result: (ShapeEntry | null)[] = options.map(() => null);
  const idx = options.flatMap((o, i) => (o && o.length ? [i] : []));
  if (!idx.length) return result;
  let prevCosts = options[idx[0]]!.map((s) => s.difficulty);
  const back: number[][] = [];
  for (let n = 0; n + 1 < idx.length; n++) {
    const prev = options[idx[n]]!;
    const cur = options[idx[n + 1]]!;
    const costs: number[] = [];
    const ptr: number[] = [];
    for (const s of cur) {
      const cands = prev.map((p, j) => prevCosts[j] + TRANSITION_WEIGHT * transitionCost(p, s));
      let bestJ = 0;
      for (let j = 1; j < cands.length; j++) if (cands[j] < cands[bestJ]) bestJ = j;
      costs.push(cands[bestJ] + s.difficulty);
      ptr.push(bestJ);
    }
    prevCosts = costs;
    back.push(ptr);
  }
  let j = 0;
  for (let x = 1; x < prevCosts.length; x++) if (prevCosts[x] < prevCosts[j]) j = x;
  for (let step = idx.length - 1; step >= 0; step--) {
    result[idx[step]] = options[idx[step]]![j];
    if (step > 0) j = back[step - 1][j];
  }
  return result;
}

// --- Écart harmonique -----------------------------------------------------------

/** Cosinus entre deux gabarits de chroma binaires (masques). */
export function similarity(a: number, b: number): number {
  if (!a || !b) return 0.0;
  return popcount(a & b) / Math.sqrt(popcount(a) * popcount(b));
}

export type Span = [number, number, number | null];

/** Part des instants (temps) où l'accord du niveau s'écarte de l'original. */
export function wrongRatio(samples: number[], original: Span[], level: Span[]): number {
  const at = (spans: Span[], starts: number[], t: number): number | null => {
    const i = bisectRight(starts, t) - 1;
    if (i >= 0 && spans[i][0] <= t && t < spans[i][1]) return spans[i][2];
    return null;
  };
  const oStarts = original.map((s) => s[0]);
  const lStarts = level.map((s) => s[0]);
  let total = 0;
  let wrong = 0;
  for (const t of samples) {
    const o = at(original, oStarts, t + 1e-3);
    if (!o) continue;
    total += 1;
    const lv = at(level, lStarts, t + 1e-3);
    if (!lv || similarity(o, lv) < WRONG_SIMILARITY) wrong += 1;
  }
  return total ? wrong / total : 0.0;
}
