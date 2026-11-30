/**
 * Théorie musicale minimale côté interface : analyse/transposition de symboles d'accords,
 * formes de secours (ouvertes ou barrées) quand on transpose hors des formes du niveau,
 * et calcul capo/transposition.
 */
import type { ChordShape, Frets } from './analysis';

const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const PC: Record<string, number> = {
  C: 0, 'B#': 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5, F: 5, 'F#': 6, Gb: 6,
  G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11,
};

export interface ParsedChord {
  root: string;
  quality: string;
  bass: string | null;
}

const CHORD_RE = /^([A-G](?:#|b)?)([^/]*)(?:\/([A-G](?:#|b)?))?$/;

export function parseChord(symbol: string): ParsedChord | null {
  const m = CHORD_RE.exec(symbol.trim());
  if (!m) return null;
  return { root: m[1], quality: m[2] ?? '', bass: m[3] ?? null };
}

/** Accepte « N » (pas d'accord) ou un symbole anglo-saxon valide. */
export function isValidChordSymbol(symbol: string): boolean {
  const s = symbol.trim();
  if (s === 'N') return true;
  const p = parseChord(s);
  if (!p) return false;
  return /^(m|maj|min|dim|aug|sus|add|M|\+|°|ø|[0-9]|\(|\)|b|#|7|9|11|13|6)*$/.test(p.quality);
}

export function pitchClass(note: string): number {
  const pc = PC[note];
  if (pc === undefined) throw new Error(`Note inconnue : ${note}`);
  return pc;
}

function noteName(pc: number, preferFlat: boolean): string {
  const i = ((pc % 12) + 12) % 12;
  return preferFlat ? FLAT[i] : SHARP[i];
}

/** Transpose un symbole de `semitones` demi-tons (« N » reste « N »). */
export function transposeChord(symbol: string, semitones: number): string {
  if (symbol === 'N' || semitones === 0) return symbol;
  const p = parseChord(symbol);
  if (!p) return symbol;
  const preferFlat = p.root.includes('b') || (semitones < 0 && !p.root.includes('#'));
  const root = noteName(pitchClass(p.root) + semitones, preferFlat);
  const bass = p.bass ? `/${noteName(pitchClass(p.bass) + semitones, preferFlat)}` : '';
  return `${root}${p.quality}${bass}`;
}

/* ───── Formes ───── */

type Family = 'maj' | 'm' | '7' | 'm7' | 'maj7' | '5';

export function chordFamily(quality: string): Family {
  if (quality === '5') return '5';
  if (/^maj7|^M7/.test(quality)) return 'maj7';
  if (/^m(?!aj)/.test(quality) || /^min/.test(quality)) return /7/.test(quality) ? 'm7' : 'm';
  if (/^7|^9|^11|^13/.test(quality)) return '7';
  return 'maj';
}

const f = (...v: number[]) => v as Frets;

/** Formes ouvertes classiques (clé : racine + famille). */
const OPEN: Record<string, { frets: Frets; fingers: Frets; difficulty: number }> = {
  'C:maj': { frets: f(-1, 3, 2, 0, 1, 0), fingers: f(0, 3, 2, 0, 1, 0), difficulty: 2 },
  'D:maj': { frets: f(-1, -1, 0, 2, 3, 2), fingers: f(0, 0, 0, 1, 3, 2), difficulty: 1 },
  'E:maj': { frets: f(0, 2, 2, 1, 0, 0), fingers: f(0, 2, 3, 1, 0, 0), difficulty: 1 },
  'G:maj': { frets: f(3, 2, 0, 0, 0, 3), fingers: f(2, 1, 0, 0, 0, 3), difficulty: 2 },
  'A:maj': { frets: f(-1, 0, 2, 2, 2, 0), fingers: f(0, 0, 1, 2, 3, 0), difficulty: 1 },
  'A:m': { frets: f(-1, 0, 2, 2, 1, 0), fingers: f(0, 0, 2, 3, 1, 0), difficulty: 1 },
  'D:m': { frets: f(-1, -1, 0, 2, 3, 1), fingers: f(0, 0, 0, 2, 3, 1), difficulty: 1 },
  'E:m': { frets: f(0, 2, 2, 0, 0, 0), fingers: f(0, 2, 3, 0, 0, 0), difficulty: 1 },
  'A:7': { frets: f(-1, 0, 2, 0, 2, 0), fingers: f(0, 0, 2, 0, 3, 0), difficulty: 1 },
  'B:7': { frets: f(-1, 2, 1, 2, 0, 2), fingers: f(0, 2, 1, 3, 0, 4), difficulty: 2 },
  'C:7': { frets: f(-1, 3, 2, 3, 1, 0), fingers: f(0, 3, 2, 4, 1, 0), difficulty: 2 },
  'D:7': { frets: f(-1, -1, 0, 2, 1, 2), fingers: f(0, 0, 0, 2, 1, 3), difficulty: 1 },
  'E:7': { frets: f(0, 2, 0, 1, 0, 0), fingers: f(0, 2, 0, 1, 0, 0), difficulty: 1 },
  'G:7': { frets: f(3, 2, 0, 0, 0, 1), fingers: f(3, 2, 0, 0, 0, 1), difficulty: 2 },
  'A:m7': { frets: f(-1, 0, 2, 0, 1, 0), fingers: f(0, 0, 2, 0, 1, 0), difficulty: 1 },
  'D:m7': { frets: f(-1, -1, 0, 2, 1, 1), fingers: f(0, 0, 0, 2, 1, 1), difficulty: 1 },
  'E:m7': { frets: f(0, 2, 0, 0, 0, 0), fingers: f(0, 2, 0, 0, 0, 0), difficulty: 1 },
  'C:maj7': { frets: f(-1, 3, 2, 0, 0, 0), fingers: f(0, 3, 2, 0, 0, 0), difficulty: 1 },
  'D:maj7': { frets: f(-1, -1, 0, 2, 2, 2), fingers: f(0, 0, 0, 1, 1, 1), difficulty: 1 },
  'A:maj7': { frets: f(-1, 0, 2, 1, 2, 0), fingers: f(0, 0, 2, 1, 3, 0), difficulty: 1 },
  'F:maj7': { frets: f(-1, -1, 3, 2, 1, 0), fingers: f(0, 0, 3, 2, 1, 0), difficulty: 1 },
};

/** Gabarits barrés relatifs (fret de barré = 0). Forme de Mi (racine 6e corde) et de La (racine 5e). */
const E_SHAPE: Record<Family, { frets: number[]; fingers: number[] }> = {
  maj: { frets: [0, 2, 2, 1, 0, 0], fingers: [1, 3, 4, 2, 1, 1] },
  m: { frets: [0, 2, 2, 0, 0, 0], fingers: [1, 3, 4, 1, 1, 1] },
  '7': { frets: [0, 2, 0, 1, 0, 0], fingers: [1, 3, 1, 2, 1, 1] },
  m7: { frets: [0, 2, 0, 0, 0, 0], fingers: [1, 3, 1, 1, 1, 1] },
  maj7: { frets: [0, -9, 1, 1, 0, -9], fingers: [1, 0, 3, 4, 2, 0] },
  '5': { frets: [0, 2, 2, -9, -9, -9], fingers: [1, 3, 4, 0, 0, 0] },
};
const A_SHAPE: Record<Family, { frets: number[]; fingers: number[] }> = {
  maj: { frets: [-9, 0, 2, 2, 2, 0], fingers: [0, 1, 2, 3, 4, 1] },
  m: { frets: [-9, 0, 2, 2, 1, 0], fingers: [0, 1, 3, 4, 2, 1] },
  '7': { frets: [-9, 0, 2, 0, 2, 0], fingers: [0, 1, 3, 1, 4, 1] },
  m7: { frets: [-9, 0, 2, 0, 1, 0], fingers: [0, 1, 3, 1, 2, 1] },
  maj7: { frets: [-9, 0, 2, 1, 2, 0], fingers: [0, 1, 3, 2, 4, 1] },
  '5': { frets: [-9, 0, 2, 2, -9, -9], fingers: [0, 1, 3, 4, 0, 0] },
};

function barreShape(rootPc: number, family: Family, tmpl: 'E' | 'A'): ChordShape {
  const open = tmpl === 'E' ? 4 : 9; // Mi grave / La à vide
  let fret = (rootPc - open + 12) % 12;
  if (fret === 0) fret = 12;
  const t = (tmpl === 'E' ? E_SHAPE : A_SHAPE)[family];
  const frets = t.frets.map((v) => (v < -1 ? -1 : v + fret)) as Frets;
  const fingers = t.fingers.map((v, i) => (frets[i] < 0 ? 0 : v)) as Frets;
  const fromString = tmpl === 'E' ? 6 : 5;
  const toString = family === '5' ? (tmpl === 'E' ? 6 : 5) : 1;
  return {
    name: '',
    frets,
    fingers,
    barre: family === '5' ? null : { fret, fromString, toString },
    difficulty: family === '5' ? 2 : 3,
  };
}

/** Forme jouable pour un symbole : ouverte si possible, sinon barré le plus bas. */
export function shapeForSymbol(symbol: string): ChordShape | null {
  const p = parseChord(symbol);
  if (!p) return null;
  const family = chordFamily(p.quality);
  const rootPc = pitchClass(p.root);
  const openKey = `${SHARP[rootPc]}:${family}`;
  const openKeyFlat = `${FLAT[rootPc]}:${family}`;
  const open = OPEN[openKey] ?? OPEN[openKeyFlat];
  if (open) return { name: symbol, frets: open.frets, fingers: open.fingers, barre: null, difficulty: open.difficulty };
  const e = barreShape(rootPc, family, 'E');
  const a = barreShape(rootPc, family, 'A');
  const best = (e.barre?.fret ?? e.frets[0]) <= (a.barre?.fret ?? a.frets[1]) ? e : a;
  return { ...best, name: symbol };
}

/**
 * Combine capo du niveau et transposition demandée par l'élève.
 * On garde les mêmes formes tant que le capo résultant reste entre 0 et 7 ;
 * sinon on décale les formes (shapeShift) et on remet le capo à une valeur jouable.
 */
export function resolveTransposition(levelCapo: number, transpose: number): { capo: number; shapeShift: number } {
  const capo = levelCapo + transpose;
  if (capo >= 0 && capo <= 7) return { capo, shapeShift: 0 };
  if (capo < 0) return { capo: 0, shapeShift: capo };
  return { capo: 7, shapeShift: capo - 7 };
}

export const TRANSPOSE_MIN = -6;
export const TRANSPOSE_MAX = 6;
export const clampTranspose = (v: number) => Math.max(TRANSPOSE_MIN, Math.min(TRANSPOSE_MAX, Math.round(v)));

/** Accords diatoniques de la tonalité (suggestions de correction). */
export function diatonicChords(tonic: string, mode: 'major' | 'minor'): string[] {
  const t = pitchClass(tonic);
  const preferFlat = tonic.includes('b') || ['F', 'Dm', 'Gm', 'Cm'].includes(tonic);
  const major = [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [11, 'dim']] as const;
  const minor = [[0, 'm'], [2, 'dim'], [3, ''], [5, 'm'], [7, 'm'], [8, ''], [10, '']] as const;
  return (mode === 'major' ? major : minor).map(([iv, q]) => `${noteName(t + iv, preferFlat)}${q}`);
}
