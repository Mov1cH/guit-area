/**
 * Rythmique par niveau (F-RYT-02). Port fidèle de engine/guitarea/levels/rhythm.py.
 * Convention du balancier (contrat) : pas pair = D, impair = U ; chaque niveau émet la plus petite
 * subdivision qui représente son motif (8 sans double croche). Nom : celui de data/strum_patterns.json
 * seulement si le motif est identique (Hamming nul en doubles croches), sinon les coups réels.
 */
import type { LevelKey, LevelRhythm } from '@/lib/analysis';
import patternsData from './data/strum_patterns.json';
import { pyRound } from './pyround';
import type { Meter } from './timing';

export const DEFAULT_NAME = 'Motif détecté';

export interface StrumPattern {
  name: string;
  timeSignature: string;
  subdivision: number;
  pattern: string;
}

export function loadPatterns(): readonly StrumPattern[] {
  return (patternsData as { patterns: StrumPattern[] }).patterns;
}

function norm(c: string): string {
  if (c === 'D' || c === 'd') return 'D';
  if (c === 'U' || c === 'u') return 'U';
  if (c === 'x' || c === 'X') return 'x';
  return '-';
}

/** Projette un motif d'une mesure (n pas) sur la grille de doubles croches. */
export function quantize16(pattern: string, meter: Meter): string[] {
  const n16 = meter.steps16;
  const out: string[] = Array(n16).fill('-');
  const chars = [...pattern];
  const n = chars.length;
  if (n === 0) return out;
  chars.forEach((raw, i) => {
    const c = norm(raw);
    if (c === '-') return;
    const j = Math.min(n16 - 1, pyRound((i * n16) / n));
    if (out[j] === '-') out[j] = c;
  });
  return out;
}

function toInt(a: unknown): number | null {
  if (typeof a === 'number' && Number.isFinite(a)) return Math.trunc(a);
  if (typeof a === 'boolean') return Number(a);
  if (typeof a === 'string' && /^\s*[+-]?\d+\s*$/.test(a)) return Number.parseInt(a, 10);
  return null;
}

function mapAccents(accents: unknown, nFrom: number, nTo: number): Set<number> {
  const out = new Set<number>();
  for (const a of Array.isArray(accents) ? accents : []) {
    const v = toInt(a);
    if (v === null) continue;
    const j = pyRound((v * nTo) / nFrom);
    if (j >= 0 && j < nTo) out.add(j);
  }
  return out;
}

/** Bas/haut selon le balancier : pas pairs = D, impairs = U (x et - inchangés). */
export function balance(cells: string[]): string[] {
  return cells.map((c, i) => (c === '-' || c === 'x' ? c : i % 2 === 0 ? 'D' : 'U'));
}

/** Réécrit un motif en doubles croches selon la convention du balancier. */
function to16(pattern: string, n16: number): string {
  const chars = [...pattern];
  const n = chars.length;
  if (n === n16) return pattern;
  const out: string[] = Array(n16).fill('-');
  chars.forEach((c, i) => {
    if (c !== '-') out[Math.min(n16 - 1, pyRound((i * n16) / n))] = c;
  });
  return balance(out).join('');
}

export function hamming(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  let d = Math.abs(x.length - y.length);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) d++;
  return d;
}

/** Coups dans l'ordre : B (bas), H (haut), X (étouffé). */
export function strokesLabel(pattern: string): string {
  return [...pattern]
    .map(norm)
    .filter((c) => c !== '-')
    .map((c) => (c === 'D' ? 'B' : c === 'U' ? 'H' : 'X'))
    .join(' ');
}

/**
 * Nom du motif : celui de la bibliothèque s'il est identique (même signature, comparaison en doubles
 * croches), sinon « Motif détecté : » suivi des coups réels. Avant, le motif le plus proche était
 * toujours retenu, si bien que des morceaux différents affichaient le même nom.
 */
export function patternName(pattern: string, meter: Meter): string {
  const n16 = meter.steps16;
  const sig = `${meter.numerator}/${meter.denominator}`;
  const target = to16(pattern, n16);
  const exact = loadPatterns().find((p) => p.timeSignature === sig && hamming(target, to16(p.pattern, n16)) === 0);
  if (exact) return exact.name;
  const strokes = strokesLabel(pattern);
  return strokes ? `${DEFAULT_NAME} : ${strokes}` : DEFAULT_NAME;
}

const asc = (s: Iterable<number>) => [...s].sort((a, b) => a - b);

/** [motif, subdivision, accents] pour un niveau à partir d'un motif détecté. */
export function levelPattern(
  pattern: string,
  subdivision: number | null | undefined,
  accents: unknown,
  meter: Meter,
  level: LevelKey,
): [string, number, number[]] {
  const n16 = meter.steps16;
  const n8 = Math.floor(n16 / 2);
  const beat8 = Math.max(1, Math.floor(meter.beatSteps16 / 2));
  const srcN = [...pattern].length || subdivision || 8;
  const s16 = quantize16(pattern, meter);
  const acc16 = mapAccents(accents, srcN, n16);
  let lvl = level;

  if (lvl === 'advanced') {
    if (s16.some((c, i) => i % 2 === 1 && c !== '-')) {
      const cells = balance(s16);
      return [cells.join(''), n16, asc([...acc16].filter((a) => cells[a] !== '-'))];
    }
    lvl = 'intermediate'; // motif en croches : subdivision minimale = croches
  }

  const e8 = Array.from({ length: n8 }, (_, k) => s16[2 * k]);
  const acc8 = new Set([...acc16].filter((a) => a % 2 === 0).map((a) => Math.floor(a / 2)));
  if (lvl === 'intermediate') {
    const cells = balance(e8);
    return [cells.join(''), n8, asc([...acc8].filter((a) => cells[a] !== '-'))];
  }
  if (lvl === 'easy') {
    let cells = e8.map((c) => (c === 'x' ? 'D' : c));
    for (let k = 0; k < n8; k += beat8) if (cells[k] === '-') cells[k] = 'D';
    cells = balance(cells);
    const acc = asc([...acc8].filter((a) => a % beat8 === 0));
    return [cells.join(''), n8, acc.length ? acc : [0]];
  }
  const cells = Array.from({ length: n8 }, (_, k) => (k % beat8 === 0 ? 'D' : '-'));
  return [cells.join(''), n8, [0]];
}

interface RhythmItem {
  sectionIndex?: unknown;
  subdivision?: number | null;
  pattern?: unknown;
  accents?: unknown;
}

/** Rythmique d'un niveau pour chaque section (motif générique en Débutant/Facile si rien n'est détecté). */
export function levelRhythm(docRhythm: readonly unknown[], nSections: number, meter: Meter, level: LevelKey): LevelRhythm[] {
  const bySection = new Map<number, RhythmItem>();
  for (const raw of docRhythm ?? []) {
    const item = (raw ?? {}) as RhythmItem;
    const si = item.sectionIndex;
    if (typeof si === 'number' && Number.isInteger(si) && !bySection.has(si) && item.pattern) bySection.set(si, item);
  }
  const out: LevelRhythm[] = [];
  const n8 = Math.floor(meter.steps16 / 2);
  const sections = asc(new Set([...Array.from({ length: nSections }, (_, i) => i), ...bySection.keys()]));
  for (const si of sections) {
    let item = bySection.get(si);
    if (item === undefined) {
      if (level !== 'beginner' && level !== 'easy') continue;
      item = { pattern: 'DU'.repeat(Math.floor(n8 / 2)) + 'D'.repeat(n8 % 2), subdivision: n8, accents: [0] };
    }
    const [pattern, sub, accents] = levelPattern(String(item.pattern), item.subdivision, item.accents, meter, level);
    out.push({ sectionIndex: si, subdivision: sub, pattern, accents, name: patternName(pattern, meter) });
  }
  return out;
}
