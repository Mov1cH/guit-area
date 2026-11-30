/**
 * Morceau de démonstration (mode VITE_USE_FIXTURE=1, route /learn/demo).
 * Base : copie de fixtures/analysis.sample.json ; les 4 niveaux sont écrits à la main,
 * de façon plausible, en attendant guitarea.levels.build_levels (lot 2).
 */
import sample from './analysis.sample.json';
import type { AnalysisDocument, ArpeggioNote, ChordShape, Frets, Level, LevelChord, PickingFinger } from '@/lib/analysis';

const f = (...v: number[]) => v as Frets;

const SHAPES: Record<string, ChordShape> = {
  'G-simple': { name: 'G (simplifié)', frets: f(-1, -1, 0, 0, 0, 3), fingers: f(0, 0, 0, 0, 0, 3), barre: null, difficulty: 1 },
  G: { name: 'G', frets: f(3, 2, 0, 0, 0, 3), fingers: f(2, 1, 0, 0, 0, 3), barre: null, difficulty: 2 },
  D: { name: 'D', frets: f(-1, -1, 0, 2, 3, 2), fingers: f(0, 0, 0, 1, 3, 2), barre: null, difficulty: 1 },
  'D/F#': { name: 'D/F#', frets: f(2, -1, 0, 2, 3, 2), fingers: f(1, 0, 0, 2, 4, 3), barre: null, difficulty: 3 },
  Em: { name: 'Em', frets: f(0, 2, 2, 0, 0, 0), fingers: f(0, 2, 3, 0, 0, 0), barre: null, difficulty: 1 },
  Em7: { name: 'Em7', frets: f(0, 2, 2, 0, 3, 0), fingers: f(0, 1, 2, 0, 3, 0), barre: null, difficulty: 2 },
  'C-simple': { name: 'C (simplifié)', frets: f(-1, -1, 2, 0, 1, 0), fingers: f(0, 0, 2, 0, 1, 0), barre: null, difficulty: 1 },
  C: { name: 'C', frets: f(-1, 3, 2, 0, 1, 0), fingers: f(0, 3, 2, 0, 1, 0), barre: null, difficulty: 2 },
  Cadd9: { name: 'Cadd9', frets: f(-1, 3, 2, 0, 3, 3), fingers: f(0, 2, 1, 0, 3, 4), barre: null, difficulty: 2 },
  Bm7: { name: 'Bm7', frets: f(-1, 2, 0, 2, 0, 2), fingers: f(0, 1, 0, 2, 0, 3), barre: null, difficulty: 2 },
  Bm: { name: 'Bm', frets: f(-1, 2, 4, 4, 3, 2), fingers: f(0, 1, 3, 4, 2, 1), barre: { fret: 2, fromString: 5, toString: 1 }, difficulty: 4 },
};

const doc = sample as unknown as AnalysisDocument;

/** Construit les accords d'un niveau : [symbole joué, clé de forme] calés sur la grille détectée. */
function levelChords(plan: [string, string][]): LevelChord[] {
  return doc.chords.map((c, i) => {
    const [symbol, shapeKey] = plan[i];
    return { start: c.start, end: c.end, symbol, soundingSymbol: symbol, sourceSymbol: c.symbol, shape: SHAPES[shapeKey] };
  });
}

/** Motif d'arpège : doigts répartis sur les pas ; p = basse (corde 6 par défaut, recalée sur l'accord). */
function arpeggio(sectionIndex: number, picking: PickingFinger[], subdivision = 8): Level['arpeggios'][number] {
  const stringFor: Record<PickingFinger, number> = { p: 6, i: 3, m: 2, a: 1 };
  const notes: ArpeggioNote[] = picking.map((finger, step) => ({ step, string: stringFor[finger], fret: 0, finger }));
  return { sectionIndex, picking: picking.join('-'), subdivision, notes };
}

const beginner: Level = {
  capo: 0,
  transpose: 0,
  defaultTempoPct: 60,
  chords: levelChords([
    ['G', 'G-simple'], ['D', 'D'], ['Em', 'Em'], ['C', 'C-simple'],
    ['G', 'G-simple'], ['Em', 'Em'], ['C', 'C-simple'], ['D', 'D'],
  ]),
  rhythm: [
    { sectionIndex: 0, subdivision: 16, pattern: 'D---D---D---D---', accents: [0], name: 'Noires' },
    { sectionIndex: 1, subdivision: 16, pattern: 'D---D---D---D---', accents: [0], name: 'Noires' },
  ],
  arpeggios: [],
  warnings: ['very_simplified'],
};

const easy: Level = {
  capo: 0,
  transpose: 0,
  defaultTempoPct: 75,
  chords: levelChords([
    ['G', 'G'], ['D', 'D'], ['Em', 'Em'], ['C', 'C'],
    ['G', 'G'], ['Bm7', 'Bm7'], ['C', 'C'], ['D', 'D'],
  ]),
  rhythm: [
    { sectionIndex: 0, subdivision: 16, pattern: 'D---D---D-U-D-U-', accents: [0, 8], name: 'Noires puis croches' },
    { sectionIndex: 1, subdivision: 16, pattern: 'D-U-D-U-D-U-D-U-', accents: [0, 8], name: 'Croches' },
  ],
  arpeggios: [arpeggio(0, ['p', 'i', 'm', 'i', 'p', 'i', 'm', 'i'])],
  warnings: [],
};

const intermediate: Level = {
  capo: 0,
  transpose: 0,
  defaultTempoPct: 90,
  chords: levelChords([
    ['G', 'G'], ['D/F#', 'D/F#'], ['Em7', 'Em7'], ['Cadd9', 'Cadd9'],
    ['G', 'G'], ['Bm', 'Bm'], ['C', 'C'], ['D', 'D'],
  ]),
  rhythm: [
    { sectionIndex: 0, subdivision: 16, pattern: 'D---D-U--UD-D-U-', accents: [0, 8], name: 'Pop folk' },
    { sectionIndex: 1, subdivision: 16, pattern: 'D-U-D-U-D-U-D-U-', accents: [0, 4, 8, 12], name: 'Croches accentuées' },
  ],
  arpeggios: [arpeggio(0, ['p', 'i', 'm', 'a', 'p', 'i', 'm', 'a'])],
  warnings: [],
};

const advanced: Level = {
  capo: 0,
  transpose: 0,
  defaultTempoPct: 100,
  chords: levelChords([
    ['G', 'G'], ['D/F#', 'D/F#'], ['Em7', 'Em7'], ['Cadd9', 'Cadd9'],
    ['G', 'G'], ['Bm', 'Bm'], ['C', 'C'], ['D', 'D'],
  ]),
  rhythm: [
    { sectionIndex: 0, subdivision: 16, pattern: 'D---x-U--UD-x-U-', accents: [0, 8], name: 'Pop folk avec étouffés' },
    { sectionIndex: 1, subdivision: 16, pattern: 'D-UxD-UxD-UxD-Ux', accents: [0, 4, 8, 12], name: 'Doubles croches' },
  ],
  arpeggios: [arpeggio(0, ['p', 'i', 'm', 'a', 'm', 'i', 'm', 'i']), arpeggio(1, ['p', 'i', 'm', 'a', 'p', 'a', 'm', 'i'])],
  warnings: [],
};

export function createDemoAnalysis(): AnalysisDocument {
  return structuredClone({ ...doc, levels: { beginner, easy, intermediate, advanced } });
}

export const DEMO_SONG_ID = 'demo';
