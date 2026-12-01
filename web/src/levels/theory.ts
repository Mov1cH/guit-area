/**
 * Théorie musicale minimale : notes, parseur d'accords, tonalité, fonctions harmoniques.
 * Port fidèle de engine/guitarea/levels/theory.py.
 *
 * Un accord est normalisé en (fondamentale, qualité, extensions, basse) ; les ensembles de notes
 * sont des masques de 12 bits (bit n = classe de hauteur n, 0 = Do).
 */
import { mod } from './pyround';

export const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export type NoteNames = readonly string[];
export const SHARP_NAMES: NoteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FLAT_NAMES: NoteNames = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/** Orthographe usuelle des formes de guitare (noms des formes jouées). */
export const GUITAR_NAMES: NoteNames = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export const QUALITY_INTERVALS: Record<string, readonly number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '5': [0, 7],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  mmaj7: [0, 3, 7, 11],
  '9': [0, 4, 7, 10, 2],
  maj9: [0, 4, 7, 11, 2],
  m9: [0, 3, 7, 10, 2],
  '11': [0, 4, 7, 10, 2, 5],
  m11: [0, 3, 7, 10, 2, 5],
  '13': [0, 4, 7, 10, 2, 9],
  maj13: [0, 4, 7, 11, 2, 9],
  m13: [0, 3, 7, 10, 2, 9],
  add9: [0, 4, 7, 2],
  madd9: [0, 3, 7, 2],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '7sus4': [0, 5, 7, 10],
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  aug: [0, 4, 8],
};

export function qualityDisplay(q: string): string {
  return q === 'mmaj7' ? 'm(maj7)' : q;
}

type Alias = readonly [string, readonly string[]];
// Map (et non objet) : l'ordre d'insertion des clés numériques (« 7 », « 69 »...) doit être conservé.
const ALIASES = new Map<string, Alias>([
  ['', ['', []]], ['M', ['', []]], ['maj', ['', []]], ['Maj', ['', []]], ['major', ['', []]],
  ['m', ['m', []]], ['mi', ['m', []]], ['min', ['m', []]], ['minor', ['m', []]], ['-', ['m', []]],
  ['5', ['5', []]], ['no3', ['5', []]],
  ['6', ['6', []]], ['M6', ['6', []]], ['maj6', ['6', []]], ['add6', ['6', []]], ['add13', ['6', []]],
  ['69', ['6', ['9']]], ['6/9', ['6', ['9']]], ['6add9', ['6', ['9']]],
  ['m6', ['m6', []]], ['min6', ['m6', []]], ['-6', ['m6', []]], ['m69', ['m6', ['9']]],
  ['7', ['7', []]], ['dom7', ['7', []]],
  ['maj7', ['maj7', []]], ['Maj7', ['maj7', []]], ['MAJ7', ['maj7', []]], ['M7', ['maj7', []]],
  ['ma7', ['maj7', []]], ['j7', ['maj7', []]], ['Δ', ['maj7', []]], ['Δ7', ['maj7', []]], ['^7', ['maj7', []]],
  ['m7', ['m7', []]], ['mi7', ['m7', []]], ['min7', ['m7', []]], ['-7', ['m7', []]],
  ['mmaj7', ['mmaj7', []]], ['mMaj7', ['mmaj7', []]], ['mM7', ['mmaj7', []]], ['minmaj7', ['mmaj7', []]],
  ['m(maj7)', ['mmaj7', []]], ['-maj7', ['mmaj7', []]], ['mΔ7', ['mmaj7', []]],
  ['9', ['9', []]], ['maj9', ['maj9', []]], ['M9', ['maj9', []]], ['Maj9', ['maj9', []]], ['Δ9', ['maj9', []]],
  ['m9', ['m9', []]], ['min9', ['m9', []]], ['-9', ['m9', []]],
  ['11', ['11', []]], ['m11', ['m11', []]], ['min11', ['m11', []]], ['-11', ['m11', []]],
  ['13', ['13', []]], ['maj13', ['maj13', []]], ['M13', ['maj13', []]], ['m13', ['m13', []]], ['min13', ['m13', []]],
  ['add9', ['add9', []]], ['add2', ['add9', []]], ['2', ['sus2', []]],
  ['madd9', ['madd9', []]], ['m(add9)', ['madd9', []]], ['madd2', ['madd9', []]], ['-add9', ['madd9', []]],
  ['sus2', ['sus2', []]], ['sus4', ['sus4', []]], ['sus', ['sus4', []]], ['4', ['sus4', []]],
  ['7sus4', ['7sus4', []]], ['7sus', ['7sus4', []]], ['sus7', ['7sus4', []]], ['7sus2', ['sus2', ['7']]],
  ['9sus4', ['7sus4', ['9']]], ['9sus', ['7sus4', ['9']]], ['13sus4', ['7sus4', ['13']]],
  ['11sus4', ['7sus4', ['9']]],
  ['dim', ['dim', []]], ['o', ['dim', []]], ['°', ['dim', []]], ['mb5', ['dim', []]], ['m(b5)', ['dim', []]],
  ['dim7', ['dim7', []]], ['o7', ['dim7', []]], ['°7', ['dim7', []]],
  ['m7b5', ['m7b5', []]], ['m7-5', ['m7b5', []]], ['min7b5', ['m7b5', []]], ['-7b5', ['m7b5', []]],
  ['ø', ['m7b5', []]], ['ø7', ['m7b5', []]], ['m7(b5)', ['m7b5', []]],
  ['aug', ['aug', []]], ['+', ['aug', []]], ['#5', ['aug', []]], ['+5', ['aug', []]], ['(#5)', ['aug', []]],
  ['aug7', ['7', ['#5']]], ['+7', ['7', ['#5']]], ['7#5', ['7', ['#5']]], ['7+5', ['7', ['#5']]],
  ['7aug', ['7', ['#5']]],
]);
const ALIAS_KEYS = [...ALIASES.keys()].sort((a, b) => [...b].length - [...a].length);

/** Extensions -> [intervalles ajoutés, intervalles retirés]. */
const EXT_TONES: Record<string, readonly [readonly number[], readonly number[]]> = {
  b9: [[1], []], '9': [[2], []], '#9': [[3], []], '11': [[5], []], '#11': [[6], []],
  b13: [[8], []], '13': [[9], []], '7': [[10], []], '6': [[9], []],
  b5: [[6], [7]], '#5': [[8], [7]],
  add9: [[2], []], add11: [[5], []], add13: [[9], []], add4: [[5], []], add2: [[2], []],
  alt: [[1, 3, 6, 8], [7]], no3: [[], [3, 4]], no5: [[], [7]],
};
const EXT_RE = /add\d+|[b#]\d+|\d+|alt|no\d|omit\d/y;
const ROOT_RE = /^\s*([A-Ga-g])([#b♯♭]*)(.*?)\s*$/;
const NO_CHORD_SYMBOLS = new Set(['', 'N', 'NC', 'N.C.', 'N.C', 'X', '-', 'none']);

export class ChordParseError extends Error {}

export class Chord {
  readonly extensions: readonly string[];
  constructor(
    readonly root: number,
    readonly quality: string = '',
    extensions: readonly string[] = [],
    readonly bass: number | null = null,
  ) {
    this.extensions = extensions;
  }

  tones(): number {
    return chordTones(this);
  }

  transpose(semitones: number): Chord {
    const bass = this.bass === null ? null : mod(this.bass + semitones, 12);
    return new Chord(mod(this.root + semitones, 12), this.quality, this.extensions, bass);
  }

  name(names: NoteNames = GUITAR_NAMES, withExt = true): string {
    return formatChord(this, names, withExt);
  }

  get isMinor(): boolean {
    const iv = QUALITY_INTERVALS[this.quality];
    return iv.includes(3) && !iv.includes(4);
  }

  equals(o: Chord | null): boolean {
    return (
      o !== null &&
      o.root === this.root &&
      o.quality === this.quality &&
      o.bass === this.bass &&
      o.extensions.join(',') === this.extensions.join(',')
    );
  }
}

/** « C# » -> 1, « Db » -> 1, « B# » -> 0. */
export function notePc(name: string | null | undefined): number {
  const m = /^\s*([A-Ga-g])([#b♯♭]*)\s*$/.exec(name ?? '');
  if (!m) throw new ChordParseError(`note illisible : ${String(name)}`);
  let pc = LETTER_PC[m[1].toUpperCase()];
  for (const acc of m[2]) pc += acc === '#' || acc === '♯' ? 1 : -1;
  return mod(pc, 12);
}

/** Normalise un symbole ; `null` pour « pas d'accord » (`N`). Lève `ChordParseError` si illisible. */
export function parseChord(symbol: string | null | undefined): Chord | null {
  if (symbol === null || symbol === undefined || NO_CHORD_SYMBOLS.has(symbol.trim())) return null;
  const m = ROOT_RE.exec(symbol);
  if (!m) throw new ChordParseError(`accord illisible : ${symbol}`);
  const root = notePc(m[1] + m[2]);
  let rest = m[3].replaceAll(' ', '');
  let bass: number | null = null;
  if (rest.includes('/')) {
    const cut = rest.lastIndexOf('/');
    const head = rest.slice(0, cut);
    const tl = rest.slice(cut + 1);
    if (/^[A-Ga-g][#b♯♭]*$/.test(tl)) {
      bass = notePc(tl);
      rest = head;
    }
  }
  let quality: string;
  let exts: readonly string[];
  let tail: string;
  const fast = ALIASES.get(rest);
  if (fast) {
    [quality, exts] = fast;
    tail = '';
  } else {
    quality = '';
    exts = [];
    tail = rest;
    for (const key of ALIAS_KEYS) {
      if (key && rest.startsWith(key)) {
        [quality, exts] = ALIASES.get(key)!;
        tail = rest.slice(key.length);
        break;
      }
    }
  }
  tail = tail.replaceAll('(', '').replaceAll(')', '').replaceAll(',', '');
  const extList = [...exts];
  if (tail.startsWith('sus')) {
    const c3 = tail.slice(3, 4);
    const sus = c3 === '2' || c3 === '4' ? tail.slice(0, 4) : 'sus';
    tail = tail.slice(sus.length);
    if (['7', '9', '11', '13'].includes(quality)) {
      if (quality === '9' || quality === '13') extList.push(quality);
      quality = sus !== 'sus2' ? '7sus4' : 'sus2';
      if (sus === 'sus2') extList.push('7');
    } else if (quality === '' || quality === '5') {
      quality = sus === 'sus2' ? 'sus2' : 'sus4';
    }
  }
  let pos = 0;
  while (pos < tail.length) {
    EXT_RE.lastIndex = pos;
    const mm = EXT_RE.exec(tail);
    if (!mm) throw new ChordParseError(`suffixe d'accord illisible : ${symbol}`);
    const tok = mm[0].replace('omit', 'no');
    if (!(tok in EXT_TONES)) throw new ChordParseError(`extension inconnue ${tok} dans ${symbol}`);
    extList.push(tok);
    pos = EXT_RE.lastIndex;
  }
  if (bass === root) bass = null;
  return new Chord(root, quality, [...new Set(extList)].sort(), bass);
}

/** Masque des classes de hauteur de l'accord. */
export function chordTones(chord: Chord, withBass = true): number {
  const iv = new Set(QUALITY_INTERVALS[chord.quality]);
  for (const ext of chord.extensions) {
    const [add, remove] = EXT_TONES[ext];
    for (const r of remove) iv.delete(r);
    for (const a of add) iv.add(a);
  }
  let mask = 0;
  for (const i of iv) mask |= 1 << mod(chord.root + i, 12);
  if (withBass && chord.bass !== null) mask |= 1 << chord.bass;
  return mask;
}

export function popcount(mask: number): number {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
}

export function formatChord(chord: Chord, names: NoteNames = GUITAR_NAMES, withExt = true): string {
  let s = names[chord.root] + qualityDisplay(chord.quality);
  if (withExt) {
    for (const ext of chord.extensions) {
      if (/^(b|#|add|no)/.test(ext) || ext === 'alt') s += `(${ext})`;
      else s += ext === '7' || ext === '6' ? `(${ext})` : ext;
    }
  }
  if (chord.bass !== null) s += '/' + names[chord.bass];
  return s;
}

export function transposeSymbol(symbol: string, semitones: number, names: NoteNames = SHARP_NAMES): string {
  const chord = parseChord(symbol);
  return chord === null ? 'N' : formatChord(chord.transpose(semitones), names);
}

// --- Tonalité ---------------------------------------------------------------

export const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
/** Degré (intervalle depuis la tonique majeure) -> [qualité diatonique, fonction]. */
const DIATONIC: Record<number, readonly [string, string]> = {
  0: ['', 'T'], 2: ['m', 'S'], 4: ['m', 'T'], 5: ['', 'S'], 7: ['', 'D'], 9: ['m', 'T'], 11: ['dim', 'D'],
};
const FLAT_MAJOR = new Set([5, 10, 3, 8, 1, 6]);

export class Key {
  constructor(
    readonly tonic: number,
    readonly mode: 'major' | 'minor' = 'major',
  ) {}

  /** Tonique de la gamme majeure relative (La mineur -> Do). */
  get majorTonic(): number {
    return this.mode !== 'minor' ? this.tonic : mod(this.tonic + 3, 12);
  }

  transpose(semitones: number): Key {
    return new Key(mod(this.tonic + semitones, 12), this.mode);
  }

  get names(): NoteNames {
    return FLAT_MAJOR.has(this.majorTonic) ? FLAT_NAMES : SHARP_NAMES;
  }

  scale(): number {
    let mask = 0;
    for (const i of MAJOR_SCALE) mask |= 1 << mod(this.majorTonic + i, 12);
    return mask;
  }

  /** Fonction tonale (T, S, D) si l'accord est diatonique, sinon null. */
  function(chord: Chord): string | null {
    const degree = mod(chord.root - this.majorTonic, 12);
    const d = DIATONIC[degree];
    if (!d) return null;
    let base = chord.isMinor ? 'm' : '';
    if (['dim', 'm7b5', 'dim7'].includes(chord.quality)) base = 'dim';
    return base === d[0] ? d[1] : null;
  }

  isDiatonic(chord: Chord): boolean {
    return (chordTones(chord, false) & ~this.scale()) === 0;
  }
}

export function keyFromDoc(doc: { key?: unknown }, chords: (Chord | null)[]): Key {
  const k = doc.key as { tonic?: unknown; mode?: unknown } | null | undefined;
  if (k && typeof k === 'object' && 'tonic' in k) {
    try {
      return new Key(notePc(typeof k.tonic === 'string' ? k.tonic : null), k.mode === 'minor' ? 'minor' : 'major');
    } catch {
      /* repli ci-dessous */
    }
  }
  const first = chords.find((c) => c !== null) ?? null;
  if (first === null) return new Key(0);
  return new Key(first.root, first.isMinor ? 'minor' : 'major');
}
