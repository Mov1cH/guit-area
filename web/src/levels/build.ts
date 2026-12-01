/**
 * Construction des 4 niveaux (contrat schemaVersion 1). Port fidèle de engine/guitarea/levels/build.py,
 * plus la prise en compte de `rhythm[].style` (F-ARP-01) : en Intermédiaire et Avancé, une section
 * jouée en arpèges reçoit `style: "arpeggio"` dans sa rythmique (l'interface propose alors l'arpège).
 */
import type { AnalysisDocument, Level, LevelChord, LevelKey, LevelRhythm } from '@/lib/analysis';
import { levelArpeggios } from './arpeggio';
import {
  chooseCapo, mergeSegments, resolve, selectShapes, VERY_SIMPLIFIED_RATIO, wrongRatio,
  type Resolution, type Segment, type Span,
} from './harmony';
import { bisectRight, mod, pyRound } from './pyround';
import { levelRhythm } from './rhythm';
import { publicShape, type ShapeEntry } from './shapes';
import { LEVEL_NAMES, LEVELS } from './spec';
import { Chord, ChordParseError, chordTones, Key, keyFromDoc, parseChord } from './theory';
import { buildGrid, Grid } from './timing';

/** Document accepté : le contrat, éventuellement incomplet (robustesse identique au moteur Python). */
export type LevelsInput = Partial<AnalysisDocument> | Record<string, unknown>;

/** Rythmique d'un niveau, avec l'indication de style quand l'arpège est proposé. */
export type LevelRhythmWithStyle = LevelRhythm & { style?: 'arpeggio' };

interface Source {
  start: number;
  end: number;
  symbol: string;
  chord: Chord | null;
}

export interface Prepared {
  doc: Record<string, unknown>;
  sources: Source[];
  key: Key;
  grid: Grid;
  warnings: string[];
}

const isTransposeOk = (n: number) => Number.isInteger(n) && n >= -6 && n <= 6;

function toFloat(v: unknown): number | null {
  if (v === null || v === undefined || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

/** Analyse commune aux 4 niveaux : accords normalisés, tonalité, grille temporelle. */
export function prepare(input: LevelsInput): Prepared {
  const doc = input as Record<string, unknown>;
  const warnings: string[] = [];
  const sources: Source[] = [];
  const items = (Array.isArray(doc.chords) ? [...doc.chords] : []) as Record<string, unknown>[];
  items.sort((a, b) => Number(a?.start ?? 0) - Number(b?.start ?? 0));
  for (const item of items) {
    const start = toFloat(item?.start);
    const end = toFloat(item?.end);
    if (start === null || end === null || end <= start) continue;
    const symbol = String(item.symbol || 'N');
    let chord: Chord | null;
    try {
      chord = parseChord(symbol);
    } catch (e) {
      if (!(e instanceof ChordParseError)) throw e;
      chord = null;
      if (!warnings.includes('unparsed_chords')) warnings.push('unparsed_chords');
    }
    const last = sources[sources.length - 1];
    if (last && start < last.end) {
      last.end = Math.max(last.start, start);
      if (last.end <= last.start) sources.pop();
    }
    sources.push({ start, end, symbol, chord });
  }
  const song = (doc.song ?? {}) as { durationSec?: unknown };
  const tEnd = Math.max(...sources.map((s) => s.end), Number(song.durationSec || 0));
  const grid = buildGrid(doc, tEnd);
  if (!grid.hasBeats) warnings.push('no_beat_grid');
  const key = keyFromDoc(doc, sources.map((s) => s.chord));
  return { doc, sources, key, grid, warnings };
}

interface WorkChord extends LevelChord {
  played?: Chord;
  entry?: ShapeEntry;
}

function levelChords(p: Prepared, level: LevelKey, transpose: number): [WorkChord[], number, string[]] {
  const spec = LEVELS[level];
  const keyT = p.key.transpose(transpose);
  const soundingSrc = p.sources.map((s) => (s.chord === null ? null : s.chord.transpose(transpose)));
  const [capo] = chooseCapo(spec, soundingSrc.filter((c): c is Chord => c !== null), keyT);
  const shift = -capo;
  const playedKey = keyT.transpose(shift).majorTonic;

  const resolutions: (Resolution | null)[] = [];
  const segments: Segment[] = [];
  p.sources.forEach((s, i) => {
    const c = soundingSrc[i];
    let res: Resolution | null = null;
    if (c !== null) {
      const bass = c.bass === null ? null : mod(c.bass + shift, 12);
      res = resolve(level, mod(c.root + shift, 12), c.quality, bass, playedKey);
    }
    resolutions.push(res);
    segments.push({ start: s.start, end: s.end, key: res === null ? 'N' : res.played.name(), source: i });
  });

  const gridPoints = spec.grid !== 'none' && p.grid.hasBeats ? p.grid.points(spec.grid) : null;
  const merged = mergeSegments(segments, gridPoints);
  const chosen = selectShapes(merged.map(([, , , src]) => resolutions[src]?.shapes ?? null));

  const chords: WorkChord[] = merged.map(([start, end, , src], n) => {
    const res = resolutions[src];
    const shape = chosen[n];
    if (res === null || shape === null) {
      return { start: pyRound(start, 4), end: pyRound(end, 4), symbol: 'N', soundingSymbol: 'N',
        sourceSymbol: p.sources[src].symbol, shape: null };
    }
    return {
      start: pyRound(start, 4),
      end: pyRound(end, 4),
      symbol: shape.name,
      soundingSymbol: res.played.transpose(capo).name(keyT.names, false),
      sourceSymbol: p.sources[src].symbol,
      shape: publicShape(shape),
      played: res.played,
      entry: shape,
    };
  });

  const warnings: string[] = [];
  let samples: number[];
  if (p.grid.beats.length) {
    samples = p.grid.beats;
  } else {
    const t0 = p.sources.length ? p.sources[0].start : 0.0;
    const t1 = p.sources.length ? p.sources[p.sources.length - 1].end : 0.0;
    samples = Array.from({ length: Math.trunc((t1 - t0) / 0.5) + 1 }, (_, k) => t0 + 0.5 * k);
  }
  const original: Span[] = p.sources.map((s, i) => [s.start, s.end, soundingSrc[i] === null ? null : chordTones(soundingSrc[i]!)]);
  const levelSpans: Span[] = chords.map((c) => [c.start, c.end, c.shape === null ? null : chordTones(c.played!.transpose(capo))]);
  if (wrongRatio(samples, original, levelSpans) > VERY_SIMPLIFIED_RATIO) warnings.push('very_simplified');
  return [chords, capo, warnings];
}

function strip(chords: WorkChord[]): LevelChord[] {
  return chords.map(({ start, end, symbol, soundingSymbol, sourceSymbol, shape }) => ({
    start, end, symbol, soundingSymbol, sourceSymbol, shape,
  }));
}

/** Construit un niveau (`beginner`, `easy`, `intermediate`, `advanced`). */
export function buildLevel(input: LevelsInput, level: LevelKey, transpose = 0, prepared?: Prepared): Level {
  if (!(level in LEVELS)) throw new Error(`niveau inconnu : ${level}`);
  if (!isTransposeOk(transpose)) throw new RangeError('transposition hors de -6..+6');
  const p = prepared ?? prepare(input);
  const doc = p.doc;
  const spec = LEVELS[level];
  const [chords, capo, warnings] = levelChords(p, level, transpose);
  const starts = chords.map((c) => c.start);
  const chordAt = (t: number): [Chord, ShapeEntry] | null => {
    const i = bisectRight(starts, t) - 1;
    if (i >= 0 && chords[i].start <= t && t < chords[i].end && chords[i].shape !== null) return [chords[i].played!, chords[i].entry!];
    return null;
  };
  const sections = Array.isArray(doc.sections) ? (doc.sections as unknown[]) : [];
  const docArp = Array.isArray(doc.arpeggios) ? (doc.arpeggios as unknown[]) : [];
  const docRhythm = Array.isArray(doc.rhythm) ? (doc.rhythm as unknown[]) : [];
  const arpeggios = levelArpeggios(sections, docArp, level, p.grid, chordAt);
  const rhythm: LevelRhythmWithStyle[] = levelRhythm(docRhythm, sections.length, p.grid.meter, level);
  if (level === 'intermediate' || level === 'advanced') {
    const arpSections = new Set(
      docRhythm.flatMap((r) => {
        const it = (r ?? {}) as { sectionIndex?: unknown; style?: unknown };
        return it.style === 'arpeggio' && typeof it.sectionIndex === 'number' ? [it.sectionIndex] : [];
      }),
    );
    for (const r of rhythm) if (arpSections.has(r.sectionIndex)) r.style = 'arpeggio';
  }
  return {
    capo,
    transpose,
    defaultTempoPct: spec.tempoPct,
    chords: strip(chords),
    rhythm,
    arpeggios,
    warnings: [...p.warnings, ...warnings],
  };
}

/** Document d'analyse -> { beginner, easy, intermediate, advanced } -> Level. Pur et déterministe. */
export function buildLevels(doc: AnalysisDocument | LevelsInput): Record<LevelKey, Level> {
  const p = prepare(doc);
  const out = {} as Record<LevelKey, Level>;
  for (const name of LEVEL_NAMES) out[name] = buildLevel(doc, name, 0, p);
  return out;
}

const TEMPO_TO_LEVEL = new Map(LEVEL_NAMES.map((n) => [LEVELS[n].tempoPct, n]));

/**
 * F-NIV-05 : niveau transposé de `semitones` (-6..+6, absolu : 0 = tonalité d'origine), capo recalculé.
 * Avec `doc` : reconstruction complète. Sans `doc` : accords recalculés depuis `sourceSymbol` sur les
 * mêmes plages, rythmique conservée, arpèges vidés (avertissement `arpeggios_need_doc`).
 */
export function transposeLevel(level: Level, semitones: number, doc?: AnalysisDocument | LevelsInput | null, levelName?: LevelKey): Level {
  if (!isTransposeOk(semitones)) throw new RangeError('transposition hors de -6..+6');
  const name = levelName ?? TEMPO_TO_LEVEL.get(level.defaultTempoPct);
  if (!name || !(name in LEVELS)) throw new Error('niveau indéterminé : préciser levelName');
  if (doc) return buildLevel(doc, name, semitones);
  const mini = {
    chords: (level.chords ?? []).map((c) => ({ start: c.start, end: c.end, symbol: c.sourceSymbol || c.symbol })),
    tempo: {},
    key: null,
  };
  const p = prepare(mini);
  p.warnings = p.warnings.filter((w) => w !== 'no_beat_grid');
  const [chords, capo, warnings] = levelChords(p, name, semitones);
  return {
    capo,
    transpose: semitones,
    defaultTempoPct: level.defaultTempoPct ?? LEVELS[name].tempoPct,
    chords: strip(chords),
    rhythm: level.rhythm ?? [],
    arpeggios: [],
    warnings: [...p.warnings, ...warnings, 'arpeggios_need_doc'],
  };
}
