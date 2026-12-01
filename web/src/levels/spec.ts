/** Grille des niveaux (cadrage §4). Port fidèle de engine/guitarea/levels/spec.py. */
import type { LevelKey } from '@/lib/analysis';
import type { ShapeEntry } from './shapes';

export const LEVEL_NAMES: readonly LevelKey[] = ['beginner', 'easy', 'intermediate', 'advanced'];

export const BEGINNER_CHORDS = new Set(['C', 'A', 'G', 'E', 'D', 'Am', 'Em', 'Dm']);
export const SEVENTH_QUALITIES = new Set(['7', 'm7', 'maj7']);
export const INTERMEDIATE_QUALITIES = new Set(['', 'm', '7', 'm7', 'maj7', 'sus2', 'sus4', '7sus4', 'add9']);
export const INTERMEDIATE_FAMILIES = new Set(['open', 'barre-E', 'barre-A']);

export type GridKind = 'bar' | 'half' | 'beat' | 'none';

export interface LevelSpec {
  name: LevelKey;
  /** Qualités admises après réduction (null = toutes). */
  qualities: Set<string> | null;
  /** Plafond de difficulté des formes (null = aucun). */
  cap: number | null;
  grid: GridKind;
  tempoPct: number;
  capoPositions: readonly number[];
  capoPenalty: number;
  keepBass: boolean;
}

export function allows(spec: LevelSpec, shape: ShapeEntry): boolean {
  if (spec.cap !== null && shape.difficulty > spec.cap) return false;
  const fam = shape.family;
  const q = shape.quality;
  if (spec.name === 'beginner') return fam === 'open' && BEGINNER_CHORDS.has(shape.name);
  if (spec.name === 'easy') return fam === 'open' && (BEGINNER_CHORDS.has(shape.name) || SEVENTH_QUALITIES.has(q));
  if (spec.name === 'intermediate') return INTERMEDIATE_FAMILIES.has(fam) && INTERMEDIATE_QUALITIES.has(q);
  return true;
}

const CAPOS = [0, 1, 2, 3, 4, 5, 6, 7];

export const LEVELS: Record<LevelKey, LevelSpec> = {
  beginner: { name: 'beginner', qualities: new Set(['', 'm']), cap: 3, grid: 'bar', tempoPct: 60,
    capoPositions: CAPOS, capoPenalty: 0.25, keepBass: false },
  easy: { name: 'easy', qualities: new Set(['', 'm', ...SEVENTH_QUALITIES]), cap: 5, grid: 'half', tempoPct: 75,
    capoPositions: CAPOS, capoPenalty: 0.5, keepBass: false },
  intermediate: { name: 'intermediate', qualities: INTERMEDIATE_QUALITIES, cap: 7, grid: 'beat', tempoPct: 90,
    capoPositions: CAPOS, capoPenalty: 1.5, keepBass: false },
  // « Capodastre selon l'original » : l'original n'étant pas connu, aucun capo n'est imposé.
  advanced: { name: 'advanced', qualities: null, cap: null, grid: 'none', tempoPct: 100,
    capoPositions: [0], capoPenalty: 0, keepBass: true },
};

/** Chaîne de réduction des qualités (maj7/add9 -> majeur, m7 -> mineur, 9/11/13 -> 7 -> majeur...). */
export const QUALITY_CHAIN: Record<string, readonly string[]> = {
  '': [''], m: ['m'], '5': ['5', ''],
  '6': ['6', ''], m6: ['m6', 'm'],
  '7': ['7', ''], maj7: ['maj7', ''], m7: ['m7', 'm'], mmaj7: ['mmaj7', 'm'],
  '9': ['9', '7', ''], maj9: ['maj9', 'maj7', ''], m9: ['m9', 'm7', 'm'],
  '11': ['11', '9', '7', ''], m11: ['m11', 'm9', 'm7', 'm'],
  '13': ['13', '9', '7', ''], maj13: ['maj13', 'maj9', 'maj7', ''], m13: ['m13', 'm9', 'm7', 'm'],
  add9: ['add9', ''], madd9: ['madd9', 'm'],
  sus2: ['sus2', ''], sus4: ['sus4', ''], '7sus4': ['7sus4', '7', ''],
  dim: ['dim', 'm'], dim7: ['dim7', 'dim', 'm'], m7b5: ['m7b5', 'm7', 'm'],
  aug: ['aug', ''],
};

/** Qualité réduite selon le niveau (sans tenir compte des formes disponibles). */
export function reduceQuality(quality: string, spec: LevelSpec): string {
  const chain = QUALITY_CHAIN[quality];
  for (const q of chain) if (spec.qualities === null || spec.qualities.has(q)) return q;
  return chain[chain.length - 1];
}
