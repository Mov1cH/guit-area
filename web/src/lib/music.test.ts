import { clampTranspose, diatonicChords, isValidChordSymbol, resolveTransposition, shapeForSymbol, transposeChord } from './music';

describe('transposeChord', () => {
  it('transpose racine et basse', () => {
    expect(transposeChord('G', 2)).toBe('A');
    expect(transposeChord('D/F#', 1)).toBe('D#/G');
    expect(transposeChord('Em7', -2)).toBe('Dm7');
    expect(transposeChord('Bb7', 2)).toBe('C7');
    expect(transposeChord('N', 3)).toBe('N');
  });
});

describe('shapeForSymbol', () => {
  it('forme ouverte connue', () => {
    expect(shapeForSymbol('C')?.frets).toEqual([-1, 3, 2, 0, 1, 0]);
    expect(shapeForSymbol('Em')?.barre).toBeNull();
  });
  it('barré pour les autres', () => {
    const fsm = shapeForSymbol('F#m')!;
    expect(fsm.barre).toEqual({ fret: 2, fromString: 6, toString: 1 });
    expect(fsm.frets).toEqual([2, 4, 4, 2, 2, 2]);
    const bb = shapeForSymbol('Bb')!;
    expect(bb.barre?.fret).toBe(1);
    expect(bb.frets).toEqual([-1, 1, 3, 3, 3, 1]);
  });
  it('symbole invalide', () => {
    expect(shapeForSymbol('H7')).toBeNull();
  });
});

describe('resolveTransposition', () => {
  it('garde les formes en déplaçant le capo', () => {
    expect(resolveTransposition(0, 2)).toEqual({ capo: 2, shapeShift: 0 });
    expect(resolveTransposition(3, -2)).toEqual({ capo: 1, shapeShift: 0 });
  });
  it('décale les formes quand le capo ne suffit pas', () => {
    expect(resolveTransposition(0, -2)).toEqual({ capo: 0, shapeShift: -2 });
    expect(resolveTransposition(4, 5)).toEqual({ capo: 7, shapeShift: 2 });
  });
  it('borne -6..+6', () => {
    expect(clampTranspose(9)).toBe(6);
    expect(clampTranspose(-7.4)).toBe(-6);
  });
});

it('isValidChordSymbol', () => {
  for (const s of ['G', 'Em7', 'D/F#', 'Cadd9', 'Bbmaj7', 'N', 'Asus4', 'F#m7b5']) expect(isValidChordSymbol(s)).toBe(true);
  for (const s of ['', 'H', 'Gxyz', 'em']) expect(isValidChordSymbol(s)).toBe(false);
});

it('diatonicChords', () => {
  expect(diatonicChords('G', 'major')).toEqual(['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#dim']);
  expect(diatonicChords('A', 'minor').slice(0, 3)).toEqual(['Am', 'Bdim', 'C']);
});
