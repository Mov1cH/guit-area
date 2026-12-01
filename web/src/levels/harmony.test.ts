import { buildLevels } from './build';
import { chooseCapo, mergeSegments, resolve } from './harmony';
import { BEGINNER_CHORDS, LEVELS, reduceQuality } from './spec';
import { Key, parseChord } from './theory';
import { makeDoc } from './testDocs';

const [C, , , , , F, , G, Ab, , , B] = Array.from({ length: 12 }, (_, i) => i);
const CAPS = { beginner: 3, easy: 5, intermediate: 7 } as const;

describe('réduction', () => {
  it.each([
    ['maj7', '', 'maj7', 'maj7'], ['add9', '', '', 'add9'], ['m7', 'm', 'm7', 'm7'], ['9', '', '7', '7'],
    ['13', '', '7', '7'], ['dim', 'm', 'm', 'm'], ['aug', '', '', ''], ['m7b5', 'm', 'm7', 'm7'], ['7sus4', '', '7', '7sus4'],
  ])('%s', (q, b, e, i) => {
    expect(reduceQuality(q, LEVELS.beginner)).toBe(b);
    expect(reduceQuality(q, LEVELS.easy)).toBe(e);
    expect(reduceQuality(q, LEVELS.intermediate)).toBe(i);
    expect(reduceQuality(q, LEVELS.advanced)).toBe(q);
  });

  it('les renversements perdent leur basse sous Avancé', () => {
    expect(resolve('beginner', C, '', G, C).played.name()).toBe('C');
    expect(resolve('advanced', C, '', G, C).played.name()).toBe('C/G');
  });
});

describe('substitution et capodastre', () => {
  it('Bm -> D (Débutant), Bm7 (Facile) ; F -> Fmaj7 (Facile)', () => {
    expect(resolve('beginner', B, 'm', null, G).played.name()).toBe('D');
    expect(resolve('easy', B, 'm', null, G).played.name()).toBe('Bm7');
    expect(resolve('easy', F, '', null, C).played.name()).toBe('Fmaj7');
  });

  it('Ab Db Eb Fm en Débutant : capo 1, formes G C D Em', () => {
    const sounding = ['Ab', 'Db', 'Eb', 'Fm'].map((s) => parseChord(s)!);
    expect(chooseCapo(LEVELS.beginner, sounding, new Key(Ab)).slice(0, 2)).toEqual([1, 0]);
    const lvl = buildLevels(makeDoc(['Ab', 'Db', 'Eb', 'Fm'], { key: { tonic: 'Ab', mode: 'major' } })).beginner;
    expect(lvl.capo).toBe(1);
    expect(lvl.chords.map((c) => c.symbol)).toEqual(['G', 'C', 'D', 'Em']);
    expect(lvl.chords.map((c) => c.soundingSymbol)).toEqual(['Ab', 'Db', 'Eb', 'Fm']);
  });

  it('plafonds respectés à chaque niveau', () => {
    const progs = [['C', 'G', 'Am', 'F'], ['Bb', 'F', 'Gm', 'Eb'], ['C#m7', 'F#9', 'Bmaj7', 'E6'], ['Abm', 'Gbaug', 'B13', 'Dbdim7']];
    for (const p of progs) {
      const levels = buildLevels(makeDoc([...p, ...p]));
      for (const [name, cap] of Object.entries(CAPS)) {
        for (const c of levels[name as keyof typeof CAPS].chords) expect(c.shape!.difficulty).toBeLessThanOrEqual(cap);
      }
      for (const c of levels.beginner.chords) expect(BEGINNER_CHORDS.has(c.symbol)).toBe(true);
    }
  });
});

describe('fusion', () => {
  it('un accord court est absorbé par l’accord dominant de la mesure', () => {
    const segs = [{ start: 0, end: 1.5, key: 'G', source: 0 }, { start: 1.5, end: 2, key: 'C', source: 1 }, { start: 2, end: 4, key: 'D', source: 2 }];
    expect(mergeSegments(segs, [0, 2, 4])).toEqual([[0, 2, 'G', 0], [2, 4, 'D', 2]]);
  });

  it('changements par mesure selon le niveau', () => {
    const levels = buildLevels(makeDoc(Array(4).fill(['G', 'C', 'D', 'Em']).flat(), { beatsPerChord: 1 }));
    const perBar = (n: keyof typeof levels) => {
      const counts = new Map<number, number>();
      for (const c of levels[n].chords) counts.set(Math.floor(c.start / 2 + 1e-9), (counts.get(Math.floor(c.start / 2 + 1e-9)) ?? 0) + 1);
      return Math.max(...counts.values());
    };
    expect(perBar('beginner')).toBe(1);
    expect(perBar('easy')).toBeLessThanOrEqual(2);
    expect(levels.intermediate.chords).toHaveLength(16);
    expect(levels.advanced.chords).toHaveLength(16);
  });

  it('very_simplified quand la simplification s’écarte trop', () => {
    const levels = buildLevels(makeDoc(['Bbdim7', 'Ebaug', 'C#m7b5', 'F#7#9', 'Bbdim7', 'Ebaug', 'C#m7b5', 'F#7#9']));
    expect(levels.beginner.warnings).toContain('very_simplified');
    expect(levels.advanced.warnings).not.toContain('very_simplified');
  });
});
