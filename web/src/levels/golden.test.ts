/**
 * Parité exacte avec le moteur de référence Python (engine/guitarea/levels).
 * Les fichiers __golden__/*.json sont produits par __golden__/generate.py (voir son en-tête).
 */
import type { Level, LevelKey } from '@/lib/analysis';
import { buildLevels, transposeLevel } from './index';

interface GoldenCase {
  input: Record<string, unknown>;
  levels: Record<LevelKey, Level>;
  transposed: { semitones: number; level: LevelKey; withDoc: boolean; output: Level }[];
}

const CASES = import.meta.glob<GoldenCase>('./__golden__/*.json', { eager: true, import: 'default' });

/** Le moteur Python ne connaît pas `style` (ajout TS, F-ARP-01) : retiré avant comparaison. */
function withoutStyle(level: Level): Level {
  return { ...level, rhythm: level.rhythm.map(({ ...r }) => {
    delete (r as { style?: unknown }).style;
    return r;
  }) };
}

describe('parité golden Python ↔ TypeScript', () => {
  const names = Object.keys(CASES);

  it('couvre la fixture et 5 documents variés', () => {
    expect(names.length).toBe(6);
  });

  describe.each(names)('%s', (name) => {
    const c = CASES[name];
    const levels = buildLevels(c.input);

    it.each(['beginner', 'easy', 'intermediate', 'advanced'] as LevelKey[])('build_levels : %s identique', (lvl) => {
      expect(withoutStyle(levels[lvl])).toEqual(c.levels[lvl]);
    });

    it('transpose_level identique (avec et sans doc)', () => {
      for (const t of c.transposed) {
        const out = transposeLevel(levels[t.level], t.semitones, t.withDoc ? c.input : null, t.level);
        expect(withoutStyle(out)).toEqual(t.output);
      }
    });
  });
});
