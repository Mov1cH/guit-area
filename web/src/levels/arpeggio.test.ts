import { pickingTokens } from './arpeggio';
import { buildLevels } from './build';
import { makeDoc } from './testDocs';

describe('arpèges', () => {
  it('pickingTokens', () => {
    expect(pickingTokens('p-i-m-a-m-i')).toEqual(['p', 'i', 'm', 'a', 'm', 'i']);
    expect(pickingTokens(null)).toEqual(['p', 'i', 'm', 'a']);
  });

  it('Débutant : fondamentale temps 1 + accord gratté temps 3', () => {
    const notes = buildLevels(makeDoc(['C', 'G'])).beginner.arpeggios[0].notes.filter((n) => n.step < 8);
    expect(notes[0]).toEqual({ step: 0, string: 5, fret: 3, finger: 'p' });
    expect(notes.filter((n) => n.step === 4).map((n) => n.string).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('Facile : basse puis 3 cordes aiguës ; Avancé : basse réelle du renversement', () => {
    const easy = buildLevels(makeDoc(['Am', 'E'])).easy.arpeggios[0].notes.slice(0, 4);
    expect(easy.map((n) => [n.string, n.finger])).toEqual([[5, 'p'], [3, 'i'], [2, 'm'], [1, 'a']]);
    const adv = buildLevels(makeDoc(['C/G'])).advanced.arpeggios[0].notes[0];
    expect([adv.string, adv.fret]).toEqual([6, 3]);
  });
});
