/**
 * STUB (lot 8 « local ») — remplacé à la fusion par le port TypeScript de engine/guitarea/levels
 * (agent niveaux-ts). Signatures du contrat (CONTRAT-AGENTS.md § Lot 8).
 * Le stub renvoie les 4 niveaux écrits à la main du morceau de démo (même progression que la fixture).
 */
import type { AnalysisDocument, Level, LevelKey } from '@/lib/analysis';
import { createDemoAnalysis } from '@/mocks/demo-analysis';

export function buildLevels(_doc: AnalysisDocument): Record<LevelKey, Level> {
  return createDemoAnalysis().levels as Record<LevelKey, Level>;
}

export function transposeLevel(level: Level, semitones: number, _doc?: AnalysisDocument, _levelName?: LevelKey): Level {
  return { ...level, transpose: level.transpose + semitones };
}
