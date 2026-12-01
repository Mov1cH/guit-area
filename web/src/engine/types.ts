/** Types publics du moteur navigateur (contrat : web/src/lib/analysis.ts). */
import type { AnalysisDocument, JobStepName, RhythmPattern, StemName } from '../lib/analysis';

export type StepName = JobStepName;
export type ProgressFn = (step: StepName, fraction: number) => void;

/** Entrée rythmique telle que produite par le moteur (style F-ARP-01 en plus du contrat de base). */
export type EngineRhythm = RhythmPattern & { style?: 'strum' | 'arpeggio' };

export interface AnalyzeInput {
  channels: Float32Array[];
  sampleRate: number;
  title: string;
  fileHash: string;
}

/** Pistes séparées (PCM par canal) au taux `sampleRate`. */
export interface SeparatedStems {
  sampleRate: number;
  stems: Partial<Record<StemName, Float32Array[]>>;
  backend: string;
  device?: string;
}

/** Séparateur optionnel injecté dans l'analyse ; renvoie null pour « pas de séparation ». */
export type Separator = (
  input: { channels: Float32Array[]; sampleRate: number },
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
) => Promise<SeparatedStems | null>;

export interface AnalyzeResult {
  doc: AnalysisDocument;
  /** Pistes à encoder côté client (sans séparation : `other` = le mélange). */
  stems: Partial<Record<StemName, Float32Array[]>>;
  stemsSampleRate: number;
}
