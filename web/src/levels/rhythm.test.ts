import { hamming, levelPattern, loadPatterns, patternName } from './rhythm';
import { Meter } from './timing';
import type { LevelKey } from '@/lib/analysis';

const M44 = new Meter(4, 4);
const FIX = 'D---D-U--UD-D-U-';

describe('rythmique par niveau', () => {
  it.each([FIX, 'DUDUDUDUDUDUDUDU', '-U-U-U-U', 'D-xUD-xU'])('Débutant : seulement les temps, tout en bas (%s)', (src) => {
    expect(levelPattern(src, 16, [0], M44, 'beginner')).toEqual(['D-D-D-D-', 8, [0]]);
  });

  it('Intermédiaire retire les doubles croches, Facile joue tous les temps', () => {
    expect(levelPattern(FIX, 16, [0, 8], M44, 'intermediate').slice(0, 2)).toEqual(['D-DU-UDU', 8]);
    expect(levelPattern(FIX, 16, [0], M44, 'easy')[0]).toBe('D-DUDUDU');
    expect(levelPattern('D-xUD-xU', 8, [0], M44, 'easy')[0]).toBe('D-DUD-DU');
  });

  it('Avancé : subdivision minimale et convention du balancier', () => {
    expect(levelPattern('D-DU-UDU', 8, [0], M44, 'advanced')).toEqual(['D-DU-UDU', 8, [0]]);
    const [p, sub] = levelPattern(FIX, 16, [0, 4], M44, 'advanced');
    expect(sub).toBe(16);
    for (const level of ['beginner', 'easy', 'intermediate', 'advanced'] as LevelKey[]) {
      const [pat] = levelPattern(FIX, 16, [0], M44, level);
      [...pat].forEach((c, i) => { if (c === 'D' || c === 'U') expect(c).toBe(i % 2 === 0 ? 'D' : 'U'); });
    }
    expect(p.replace(/[DU]/g, 'a')).toBe(FIX.replace(/[DU]/g, 'a'));
  });

  it('bibliothèque de 40 motifs et Hamming', () => {
    expect(loadPatterns()).toHaveLength(40);
    expect(hamming('D-DU', 'D-D-')).toBe(1);
    expect(patternName('D-D-D-D-', M44)).toBe('Noires : B B B B');
    expect(patternName('D-DU-UDU', M44)).toBe('Folk de base : B B H H B H');
    expect(patternName('D---D-D---D-D-D-', M44)).toBe('Folk de base : B B H H B H');
    expect(patternName('D-D-D-D-', new Meter(5, 4))).toBe('Motif détecté : B B B B');
    // motif absent de la bibliothèque : on affiche les coups réels, pas le voisin le plus proche
    expect(patternName('DU--------DUD-DU', M44)).toBe('Motif détecté : B H B H B B H');
    expect(patternName('--------', M44)).toBe('Motif détecté');
  });
});
