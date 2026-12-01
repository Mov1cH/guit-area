/**
 * Adaptation pédagogique par niveau, 100 % navigateur : port TypeScript fidèle de engine/guitarea/levels
 * (mêmes données JSON, parité vérifiée par les tests « golden »).
 */
export { buildLevel, buildLevels, prepare, transposeLevel } from './build';
export type { LevelRhythmWithStyle, LevelsInput } from './build';
export { Chord, ChordParseError, parseChord } from './theory';
