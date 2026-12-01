/**
 * Types du contrat de données (docs/analysis-schema.md, schemaVersion 1).
 * Toute évolution du contrat doit mettre à jour ce fichier en même temps que le schéma.
 */

export const STEM_NAMES = ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'] as const;
export type StemName = (typeof STEM_NAMES)[number];

export const LEVEL_KEYS = ['beginner', 'easy', 'intermediate', 'advanced'] as const;
export type LevelKey = (typeof LEVEL_KEYS)[number];

export type SectionLabel = 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro' | 'section';

/** 6 valeurs, index 0 = 6e corde (Mi grave), index 5 = 1re corde. -1 = non jouée, 0 = à vide. */
export type Frets = [number, number, number, number, number, number];

export interface Song {
  id: string;
  title: string;
  durationSec: number;
}

export interface Stem {
  name: StemName;
  url: string;
}

export interface Tempo {
  bpm: number;
  timeSignature: string;
  beats: number[];
  downbeats: number[];
}

export interface Key {
  tonic: string;
  mode: 'major' | 'minor';
  confidence: number;
}

export interface Section {
  label: SectionLabel;
  start: number;
  end: number;
}

export interface Chord {
  start: number;
  end: number;
  symbol: string;
  confidence: number;
  userEdited: boolean;
}

/** `pattern` : un caractère par pas — D bas, U haut, x étouffé, - rien. */
export interface RhythmPattern {
  sectionIndex: number;
  subdivision: number;
  pattern: string;
  accents: number[];
}

export interface ArpeggioRef {
  sectionIndex: number;
  pickingPattern: string;
  midiRef: string;
}

export interface Barre {
  fret: number;
  fromString: number;
  toString: number;
}

export interface ChordShape {
  name: string;
  frets: Frets;
  fingers: Frets;
  barre: Barre | null;
  difficulty: number;
}

export interface LevelChord {
  start: number;
  end: number;
  /** Symbole joué (formes, relatif au capo). */
  symbol: string;
  /** Ce qui sonne réellement. */
  soundingSymbol: string;
  /** Accord détecté d'origine. */
  sourceSymbol: string;
  /** null pour `N` (pas d'accord). */
  shape: ChordShape | null;
}

export interface LevelRhythm extends RhythmPattern {
  name: string;
}

export type PickingFinger = 'p' | 'i' | 'm' | 'a';

export interface ArpeggioNote {
  step: number;
  /** Numérotation guitariste : 1 = Mi aigu, 6 = Mi grave. */
  string: number;
  fret: number;
  finger: PickingFinger;
}

export interface LevelArpeggio {
  sectionIndex: number;
  picking: string;
  subdivision: number;
  notes: ArpeggioNote[];
}

export interface Level {
  capo: number;
  transpose: number;
  defaultTempoPct: number;
  chords: LevelChord[];
  rhythm: LevelRhythm[];
  arpeggios: LevelArpeggio[];
  warnings: string[];
}

export interface AnalysisMeta {
  engineVersion: string;
  analysisSec: number;
  backends: Record<string, string>;
}

/** Origine du son analysé (absent = fichier importé). Voir docs/plan-import-youtube.md. */
export interface SongSource {
  kind: 'file' | 'youtube-tab';
  /** Vidéo écoutée dans le lecteur officiel (kind = youtube-tab). Aucun audio n'est gardé. */
  videoId?: string;
  channel?: string;
  capturedAt?: string;
}

export interface AnalysisDocument {
  schemaVersion: 1;
  song: Song;
  source?: SongSource;
  stems: Stem[];
  tempo: Tempo;
  key: Key;
  sections: Section[];
  chords: Chord[];
  rhythm: RhythmPattern[];
  arpeggios: ArpeggioRef[];
  levels: Partial<Record<LevelKey, Level>>;
  meta: AnalysisMeta;
}

/* ───── API ───── */

export const JOB_STEPS = ['decode', 'separate', 'tempo', 'key', 'chords', 'rhythm', 'arpeggios', 'levels', 'encode'] as const;
export type JobStepName = (typeof JOB_STEPS)[number];
export type JobStatus = 'queued' | 'running' | 'done' | 'error' | 'cancelled';
export type StepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';

export interface JobStep {
  name: JobStepName | string;
  status: StepStatus | string;
  progress: number;
}

export interface Job {
  id: string;
  status: JobStatus;
  progress: number;
  etaSec: number | null;
  songId: string | null;
  error: string | null;
  steps: JobStep[];
}

export interface CreateJobResponse {
  jobId: string;
  songId: string;
}

export interface SongSummary {
  id: string;
  title: string;
  durationSec: number;
  createdAt: string;
}

export interface ChordPatch {
  index: number;
  symbol: string;
}

/** Le hash utilisé dans les routes (`sha256:<hex>` → `<hex>`). */
export function songHash(id: string): string {
  return id.startsWith('sha256:') ? id.slice('sha256:'.length) : id;
}
