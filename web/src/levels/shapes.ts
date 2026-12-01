/**
 * Formes d'accords : score de difficulté, coût de transition, dictionnaire versionné.
 * Port fidèle de engine/guitarea/levels/shapes.py ; données : data/chord_shapes.json
 * (copie synchronisée par `npm run sync-levels-data`).
 */
import type { Barre, ChordShape, Frets } from '@/lib/analysis';
import shapesData from './data/chord_shapes.json';
import { mod } from './pyround';
import { GUITAR_NAMES, notePc, type Chord, chordTones } from './theory';

/** Mi La Ré Sol Si Mi (classes de hauteur), index 0 = Mi grave. */
export const OPEN_STRINGS = [4, 9, 2, 7, 11, 4] as const;

export interface ShapeEntry {
  id: string;
  name: string;
  root: string;
  quality: string;
  family: string;
  frets: number[];
  fingers: number[];
  barre: Barre | null;
  difficulty: number;
  /** Classe de hauteur de la fondamentale (calculée au chargement). */
  pc: number;
}

/** Score de 1 à 10 (voir engine/guitarea/levels/README.md). */
export function difficulty(frets: readonly number[], fingers: readonly number[], barre: Barre | null): number {
  const used = fingers.filter((f) => f > 0);
  const distinct = new Set(used).size;
  let score = distinct;
  if (barre) score += 3;
  else if (used.length !== distinct) score += 1;
  const fretted = frets.filter((f) => f > 0);
  if (fretted.length) {
    const hi = Math.max(...fretted);
    const lo = Math.min(...fretted);
    score += Math.max(0, hi - lo - 3);
    if (lo >= 7) score += 1;
  }
  const played = frets.flatMap((f, i) => (f >= 0 ? [i] : []));
  if (played.length) {
    for (let i = played[0]; i <= played[played.length - 1]; i++) {
      if (frets[i] < 0) {
        score += 2;
        break;
      }
    }
  }
  return Math.max(1, Math.min(10, score));
}

const POS_CACHE = new Map<string, Map<number, string>>();

function fingerPositions(shape: { frets: readonly number[]; fingers: readonly number[] }): Map<number, string> {
  const key = `${shape.frets.join(',')}|${shape.fingers.join(',')}`;
  let pos = POS_CACHE.get(key);
  if (!pos) {
    const acc = new Map<number, string[]>();
    shape.frets.forEach((fr, idx) => {
      const fg = shape.fingers[idx];
      if (fg > 0 && fr > 0) {
        if (!acc.has(fg)) acc.set(fg, []);
        acc.get(fg)!.push(`${idx}:${fr}`);
      }
    });
    pos = new Map([...acc].map(([k, v]) => [k, v.join(';')]));
    POS_CACHE.set(key, pos);
  }
  return pos;
}

/** Nombre de doigts posés ailleurs pour passer de `a` à `b` (lever un doigt est gratuit). */
export function transitionCost(a: ShapeEntry | null, b: ShapeEntry | null): number {
  if (b === null) return 0;
  const pa = a !== null ? fingerPositions(a) : new Map<number, string>();
  let n = 0;
  for (const [fg, pos] of fingerPositions(b)) if (pa.get(fg) !== pos) n++;
  return n;
}

/** Classes de hauteur jouées, de la corde grave à l'aiguë. */
export function shapePcs(frets: readonly number[]): number[] {
  return frets.flatMap((f, i) => (f >= 0 ? [mod(OPEN_STRINGS[i] + f, 12)] : []));
}

/** Erreurs de cohérence entre une forme et un accord (vide = OK). */
export function checkShape(frets: readonly number[], chord: Chord): string[] {
  const pcs = shapePcs(frets);
  if (!pcs.length) return ['aucune corde jouée'];
  const errors: string[] = [];
  const tones = chordTones(chord);
  if (pcs.some((p) => !(tones & (1 << p)))) errors.push('notes étrangères');
  if (!pcs.includes(chord.root)) errors.push('fondamentale absente');
  const expected = chord.bass !== null ? chord.bass : chord.root;
  if (pcs[0] !== expected) errors.push('basse incorrecte');
  return errors;
}

/** Forme au format du contrat. */
export function publicShape(e: ShapeEntry): ChordShape {
  return {
    name: e.name,
    frets: [...e.frets] as Frets,
    fingers: [...e.fingers] as Frets,
    barre: e.barre ? { ...e.barre } : null,
    difficulty: e.difficulty,
  };
}

let SHAPES: readonly ShapeEntry[] | null = null;
let INDEX: Map<string, ShapeEntry[]> | null = null;

export function loadShapes(): readonly ShapeEntry[] {
  if (!SHAPES) {
    SHAPES = (shapesData as { shapes: Omit<ShapeEntry, 'pc'>[] }).shapes.map((e) => ({ ...e, pc: notePc(e.root) }));
  }
  return SHAPES;
}

export function indexKey(pc: number, quality: string): string {
  return `${pc}|${quality}`;
}

/** (fondamentale, qualité) -> formes, dans l'ordre du dictionnaire. */
export function shapeIndex(): Map<string, ShapeEntry[]> {
  if (!INDEX) {
    INDEX = new Map();
    for (const e of loadShapes()) {
      const k = indexKey(e.pc, e.quality);
      if (!INDEX.has(k)) INDEX.set(k, []);
      INDEX.get(k)!.push(e);
    }
  }
  return INDEX;
}

/** Renversement (basse imposée) dérivé d'une forme, ou null si injouable. */
export function slashVariant(entry: ShapeEntry, bass: number): ShapeEntry | null {
  const { frets, fingers, barre } = entry;
  const root = entry.pc;
  let best: ShapeEntry | null = null;
  for (let s = 0; s < 3; s++) {
    let candFrets: number[] | null = null;
    let candFingers: number[] = [];
    if (frets[s] >= 0 && mod(OPEN_STRINGS[s] + frets[s], 12) === bass) {
      candFrets = [...frets];
      candFingers = [...fingers];
    } else {
      const fretted = frets.filter((f, i) => f > 0 && i !== s);
      for (let g = 0; g < 13; g++) {
        if (mod(OPEN_STRINGS[s] + g, 12) !== bass) continue;
        if (barre && 6 - s <= barre.fromString && g < barre.fret) continue;
        if (g > 0 && fretted.length && Math.max(...fretted, g) - Math.min(...fretted, g) > 3) continue;
        if (g > 0 && !fretted.length && g > 5) continue;
        const f2 = [...frets];
        const fg2 = [...fingers];
        f2[s] = g;
        fg2[s] = 0;
        if (g > 0) {
          if (barre && g === barre.fret && 6 - s <= barre.fromString) {
            fg2[s] = 1;
          } else {
            const free = [1, 2, 3, 4].filter((d) => !fg2.includes(d));
            if (!free.length) continue;
            fg2[s] = g >= Math.max(...(fretted.length ? fretted : [0])) ? free[free.length - 1] : free[0];
          }
        }
        candFrets = f2;
        candFingers = fg2;
        break;
      }
    }
    if (candFrets === null) continue;
    for (let i = 0; i < s; i++) {
      candFrets[i] = -1;
      candFingers[i] = 0;
    }
    const pcs = shapePcs(candFrets);
    if (!pcs.includes(root) || pcs.length < 3) continue;
    let newBarre = barre;
    if (barre && barre.fromString > 6 - s) newBarre = { ...barre, fromString: 6 - s };
    const diff = difficulty(candFrets, candFingers, newBarre);
    const variant: ShapeEntry = {
      ...entry,
      frets: candFrets,
      fingers: candFingers,
      barre: newBarre,
      difficulty: diff,
      name: `${entry.name}/${GUITAR_NAMES[bass]}`,
      id: `${entry.id}/${GUITAR_NAMES[bass]}`,
    };
    if (best === null || diff < best.difficulty) best = variant;
  }
  return best;
}
