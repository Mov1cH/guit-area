import { pyRound } from './pyround';
import { Chord, ChordParseError, chordTones, FLAT_NAMES, Key, notePc, parseChord, transposeSymbol } from './theory';

const [C, Db, , , E, F, Gb, G, Ab, A, Bb, B] = Array.from({ length: 12 }, (_, i) => i);
const mask = (...pcs: number[]) => pcs.reduce((m, p) => m | (1 << p), 0);

describe('parseChord', () => {
  it.each([
    ['C', C, '', [], null], ['C#m7', Db, 'm7', [], null], ['Dbmaj7', Db, 'maj7', [], null],
    ['Cadd9', C, 'add9', [], null], ['Csus4', C, 'sus4', [], null], ['Csus', C, 'sus4', [], null],
    ['C7sus4', C, '7sus4', [], null], ['Cdim', C, 'dim', [], null], ['Cdim7', C, 'dim7', [], null],
    ['C°7', C, 'dim7', [], null], ['Caug', C, 'aug', [], null], ['C+', C, 'aug', [], null],
    ['Cm7b5', C, 'm7b5', [], null], ['Cø', C, 'm7b5', [], null], ['C9', C, '9', [], null],
    ['C11', C, '11', [], null], ['C13', C, '13', [], null], ['C6', C, '6', [], null], ['Cm6', C, 'm6', [], null],
    ['C6/9', C, '6', ['9'], null], ['C/G', C, '', [], G], ['D/F#', 2, '', [], Gb], ['Am7/G', A, 'm7', [], G],
    ['CM7', C, 'maj7', [], null], ['Cmaj7#11', C, 'maj7', ['#11'], null], ['C7b9', C, '7', ['b9'], null],
    ['C7(#9)', C, '7', ['#9'], null], ['Cm(maj7)', C, 'mmaj7', [], null], ['C-7', C, 'm7', [], null],
    ['C9sus4', C, '7sus4', ['9'], null], ['C5', C, '5', [], null], ['Bb', Bb, '', [], null], ['Cb', B, '', [], null],
  ] as const)('%s', (sym, root, quality, ext, bass) => {
    expect(parseChord(sym)).toEqual(new Chord(root, quality, [...ext], bass));
  });

  it.each(['N', 'N.C.', 'NC', '', '  '])('« %s » = pas d’accord', (s) => expect(parseChord(s)).toBeNull());
  it.each(['H', 'Cfoo', 'C7zz', '123'])('« %s » illisible', (s) => expect(() => parseChord(s)).toThrow(ChordParseError));

  it('enharmonies et basse égale à la fondamentale', () => {
    expect(parseChord('C#m7')).toEqual(parseChord('Dbm7'));
    expect(notePc('B#')).toBe(C);
    expect(parseChord('C/C')!.bass).toBeNull();
  });
});

describe('notes, transposition, tonalité', () => {
  it('chordTones', () => {
    expect(chordTones(parseChord('Am7')!)).toBe(mask(A, C, E, G));
    expect(chordTones(parseChord('C/Bb')!)).toBe(mask(C, E, G, Bb));
    expect(chordTones(parseChord('C7#5')!)).toBe(mask(C, E, Ab, Bb));
  });
  it('transposition et orthographe', () => {
    expect(parseChord('D/F#')!.transpose(-2).name()).toBe('C/E');
    expect(transposeSymbol('F#m7', 1)).toBe('Gm7');
    expect(transposeSymbol('Ab', 0, FLAT_NAMES)).toBe('Ab');
    expect(new Key(F).names[Bb]).toBe('Bb');
  });
  it('fonctions tonales', () => {
    const g = new Key(G);
    expect(g.function(parseChord('Em')!)).toBe('T');
    expect(g.function(parseChord('C')!)).toBe('S');
    expect(g.function(parseChord('D7')!)).toBe('D');
    expect(g.function(parseChord('Eb')!)).toBeNull();
    expect(new Key(A, 'minor').isDiatonic(parseChord('Dm')!)).toBe(true);
  });
});

describe('pyRound (arrondi Python)', () => {
  it.each([[0.5, 0, 0], [1.5, 0, 2], [2.5, 0, 2], [-0.5, 0, 0], [0.125, 2, 0.12], [0.375, 2, 0.38],
    [2.675, 2, 2.67], [1.23456789, 4, 1.2346], [10.000049999, 4, 10]] as const)('round(%s, %s) = %s', (x, n, r) => {
    expect(pyRound(x, n)).toBe(r);
  });
});
