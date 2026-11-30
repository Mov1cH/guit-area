import { createDemoAnalysis } from '@/mocks/demo-analysis';
import { LEVEL_KEYS } from './analysis';
import { buildLevelView, isUncertain } from './view';

describe('buildLevelView', () => {
  const doc = createDemoAnalysis();

  it('la démo remplit les 4 niveaux avec des accords alignés sur la grille', () => {
    for (const k of LEVEL_KEYS) {
      const v = buildLevelView(doc, k, 0);
      expect(v.level).not.toBeNull();
      expect(v.chords).toHaveLength(doc.chords.length);
      expect(v.chords.every((c) => c.docIndex >= 0 && c.shape)).toBe(true);
    }
  });

  it('débutant simplifie, avancé garde les enrichissements', () => {
    expect(buildLevelView(doc, 'beginner', 0).chords.map((c) => c.symbol)).not.toContain('Bm');
    expect(buildLevelView(doc, 'advanced', 0).chords.map((c) => c.symbol)).toContain('Cadd9');
  });

  it('transposer vers le haut ajoute du capo sans changer les formes', () => {
    const v = buildLevelView(doc, 'intermediate', 2);
    expect(v.capo).toBe(2);
    expect(v.chords[0].symbol).toBe('G');
    expect(v.chords[0].sounding).toBe('A');
  });

  it('transposer vers le bas sans capo change les formes', () => {
    const v = buildLevelView(doc, 'easy', -2);
    expect(v.capo).toBe(0);
    expect(v.chords[0].symbol).toBe('F');
    expect(v.chords[0].shape?.barre).not.toBeNull();
  });

  it('repli sur les accords détectés quand le niveau manque', () => {
    const bare = { ...doc, levels: {} };
    const v = buildLevelView(bare, 'easy', 0);
    expect(v.level).toBeNull();
    expect(v.chords[1].symbol).toBe('D/F#');
  });

  it('marque les accords incertains (< 0,5) sauf corrigés', () => {
    const v = buildLevelView(doc, 'intermediate', 0);
    expect(v.chords.filter(isUncertain).map((c) => c.docIndex)).toEqual([5]);
    expect(isUncertain({ confidence: 0.3, userEdited: true })).toBe(false);
  });
});
