/**
 * Vue « affichable » d'un niveau : accords transposés, formes, confiance et index dans
 * le document (pour la correction PATCH). Pure et testée.
 */
import type { AnalysisDocument, ChordShape, LevelKey, Level } from './analysis';
import { resolveTransposition, shapeForSymbol, transposeChord } from './music';

export interface ViewChord {
  start: number;
  end: number;
  /** Ce que l'élève joue (forme), après transposition. */
  symbol: string;
  /** Ce qui sonne réellement. */
  sounding: string;
  shape: ChordShape | null;
  confidence: number;
  userEdited: boolean;
  /** Index dans doc.chords (correction), -1 si introuvable. */
  docIndex: number;
}

export interface LevelView {
  level: Level | null;
  capo: number;
  chords: ViewChord[];
}

const EPS = 1e-3;

export function buildLevelView(doc: AnalysisDocument, levelKey: LevelKey, transpose: number): LevelView {
  const level = doc.levels[levelKey] ?? null;
  const { capo, shapeShift } = resolveTransposition(level?.capo ?? 0, transpose);
  const docIndexAt = (start: number, end: number) => {
    let i = doc.chords.findIndex((c) => Math.abs(c.start - start) < EPS);
    if (i === -1) i = doc.chords.findIndex((c) => c.start <= start + EPS && c.end > start + EPS);
    if (i === -1) i = doc.chords.findIndex((c) => c.start < end && c.end > start);
    return i;
  };

  const base = level
    ? level.chords.map((c) => ({ start: c.start, end: c.end, symbol: c.symbol, sounding: c.soundingSymbol, shape: c.shape as ChordShape | null }))
    : doc.chords.map((c) => ({ start: c.start, end: c.end, symbol: c.symbol, sounding: c.symbol, shape: null as ChordShape | null }));

  const chords = base.map((c) => {
    const docIndex = docIndexAt(c.start, c.end);
    const src = docIndex >= 0 ? doc.chords[docIndex] : null;
    const symbol = c.symbol === 'N' ? 'N' : transposeChord(c.symbol, shapeShift);
    const keepShape = shapeShift === 0 && c.shape;
    const shape = symbol === 'N' ? null : keepShape ? c.shape : shapeForSymbol(symbol);
    return {
      start: c.start,
      end: c.end,
      symbol,
      sounding: transposeChord(c.sounding, transpose),
      shape,
      confidence: src?.confidence ?? 1,
      userEdited: src?.userEdited ?? false,
      docIndex,
    };
  });
  return { level, capo, chords };
}

export const UNCERTAIN_THRESHOLD = 0.5;
export const isUncertain = (c: Pick<ViewChord, 'confidence' | 'userEdited'>) => !c.userEdited && c.confidence < UNCERTAIN_THRESHOLD;
