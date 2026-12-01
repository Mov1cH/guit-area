import { checkShape, difficulty, loadShapes, publicShape, slashVariant, transitionCost } from './shapes';
import { parseChord } from './theory';

const byName = (name: string, family = 'open') => loadShapes().find((s) => s.name === name && s.family === family)!;

describe('formes et difficulté', () => {
  it('formes Débutant ≤ 3, F barré > 5', () => {
    for (const n of ['C', 'A', 'G', 'E', 'D', 'Am', 'Em', 'Dm']) expect(byName(n).difficulty).toBeLessThanOrEqual(3);
    const f = byName('F', 'barre-E');
    expect(f.frets).toEqual([1, 3, 3, 2, 1, 1]);
    expect(f.difficulty).toBeGreaterThan(5);
  });

  it('composantes du score', () => {
    expect(difficulty([1, 3, 3, 2, 1, 1], [1, 3, 4, 2, 1, 1], { fret: 1, fromString: 6, toString: 1 })).toBe(7);
    expect(difficulty([3, -1, 0, 0, 0, 3], [2, 0, 0, 0, 0, 3], null)).toBe(4);
    expect(difficulty([-1, 1, -1, -1, -1, 6], [0, 1, 0, 0, 0, 4], null)).toBe(6);
    expect(difficulty([-1, -1, 7, 9, 10, 9], [0, 0, 1, 2, 4, 3], null)).toBe(5);
  });

  it('dictionnaire cohérent (notes, score recalculé)', () => {
    const shapes = loadShapes();
    expect(shapes.length).toBe(372);
    for (const s of shapes) {
      expect(checkShape(s.frets, parseChord(s.name)!)).toEqual([]);
      expect(s.difficulty).toBe(difficulty(s.frets, s.fingers, s.barre));
    }
  });

  it('transitions et renversements', () => {
    expect(transitionCost(byName('C'), byName('Am'))).toBe(1);
    expect(transitionCost(byName('C'), byName('G'))).toBe(3);
    expect(slashVariant(byName('C'), 7)!.frets).toEqual([3, 3, 2, 0, 1, 0]);
    expect(slashVariant(byName('G'), 11)!.frets).toEqual([-1, 2, 0, 0, 0, 3]);
    expect(Object.keys(publicShape(byName('Em'))).sort()).toEqual(['barre', 'difficulty', 'fingers', 'frets', 'name']);
  });
});
