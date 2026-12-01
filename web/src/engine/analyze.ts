/**
 * Pipeline d'analyse dans le navigateur (port de guitarea/pipeline.py, sans les niveaux).
 * Mêmes algorithmes et réglages que le moteur Python ; s'exécute dans un Web Worker.
 */
import type { AnalysisDocument, StemName } from '../lib/analysis';
import { STEM_NAMES } from '../lib/analysis';
import { C1, cqt, cqToChroma } from './dsp/cqt';
import { HOP, melDb, mfcc, onsetStrength, powerSpectrogram, rms } from './dsp/features';
import { harmonic } from './dsp/hpss';
import { Matrix, normalizeColumnsL2 } from './dsp/matrix';
import { resample, toMono } from './dsp/resample';
import { chordFeatures, decode, toContract } from './analysis/chords';
import { beatBoundaries, noteNamesForKey, round, SR, syncFeatures, syncVector, throwIfAborted } from './analysis/common';
import { estimateKey } from './analysis/key';
import { detectOnsets, extractRhythm } from './analysis/rhythm';
import { segment } from './analysis/sections';
import { onsetPolyphony, pitchClassEnergy, sectionStyles } from './analysis/style';
import { estimateBeats } from './analysis/tempo';
import type { AnalyzeInput, AnalyzeResult, EngineRhythm, ProgressFn, Separator } from './types';

export const ENGINE_VERSION = '0.1.0-web';
const HARMONIC_STEMS: StemName[] = ['bass', 'guitar', 'piano'];

/** Laisse respirer la boucle d'événements (messages d'annulation du worker). */
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function monoAt(channels: Float32Array[], srIn: number): Float32Array {
  return resample(toMono(channels), srIn, SR);
}

function sumSignals(signals: Float32Array[]): Float32Array {
  const n = Math.min(...signals.map((s) => s.length));
  const out = new Float32Array(n);
  for (const s of signals) for (let i = 0; i < n; i++) out[i] += s[i];
  return out;
}

/** chroma_cqt de librosa (accordage estimé), 36 cases par octave, 7 octaves depuis Do1. */
function chromaCqt(y: Float32Array): Matrix {
  const C = cqt(y, SR, { hop: HOP, fmin: C1, nBins: 84 * 3, binsPerOctave: 36 });
  return cqToChroma(C, 36, C1);
}

export async function analyzeWithStems(
  input: AnalyzeInput,
  onProgress: ProgressFn,
  signal?: AbortSignal,
  separator?: Separator,
): Promise<AnalyzeResult> {
  const t0 = performance.now();
  const step = async (name: Parameters<ProgressFn>[0], fraction: number) => {
    throwIfAborted(signal);
    onProgress(name, fraction);
    await tick();
    throwIfAborted(signal);
  };

  await step('decode', 0);
  const yMix = monoAt(input.channels, input.sampleRate);
  const duration = yMix.length / SR;
  await step('decode', 1);

  await step('separate', 0);
  const sep = separator ? await separator(input, (f) => onProgress('separate', f), signal) : null;
  throwIfAborted(signal);
  let yHarm: Float32Array;
  let yRhythm: Float32Array;
  let yGuitar: Float32Array;
  if (sep && Object.keys(sep.stems).length > 0) {
    const load = (n: StemName) => (sep.stems[n] ? monoAt(sep.stems[n]!, sep.sampleRate) : null);
    yRhythm = load('drums') ?? yMix;
    const harm = HARMONIC_STEMS.map(load).filter((s): s is Float32Array => s !== null);
    yHarm = harm.length > 0 ? sumSignals(harm) : harmonic(yMix, 2.0);
    yGuitar = load('guitar') ?? yHarm;
  } else {
    yHarm = harmonic(yMix, 2.0);
    yRhythm = yMix;
    yGuitar = yHarm;
  }
  await step('separate', 1);

  await step('tempo', 0);
  const mixPower = powerSpectrogram(yMix);
  const mixMel = melDb(mixPower, SR);
  const rhythmMel = yRhythm === yMix ? mixMel : melDb(powerSpectrogram(yRhythm), SR);
  await step('tempo', 0.3);
  const harmChroma = chromaCqt(yHarm);
  await step('tempo', 0.7);
  const grid = estimateBeats(onsetStrength(rhythmMel, 'median'), harmChroma, duration);
  await step('tempo', 1);

  await step('key', 0);
  const { treble, bass } = chordFeatures(yHarm);
  await step('key', 0.6);
  const energy = rms(yHarm);
  const bounds = beatBoundaries(grid.beats, duration);
  const segments = decode(syncFeatures(treble, bounds), syncVector(energy, bounds, 'mean'), bounds, syncFeatures(bass, bounds));
  const key = estimateKey(treble, segments);
  await step('key', 1);

  await step('chords', 0);
  const chords = toContract(segments, noteNamesForKey(key.tonicPc, key.mode));
  await step('chords', 0.5);
  const bars = beatBoundaries(grid.downbeats, duration);
  const coeffs = mfcc(mixMel, 13);
  const n = Math.min(treble.cols, coeffs.cols);
  const feats = Matrix.vstack([normalizeColumnsL2(treble.sliceCols(n)), normalizeColumnsL2(coeffs.sliceRows(1, 13).sliceCols(n))]);
  const sections = segment(syncFeatures(feats, bars, 'mean'), bars, syncVector(energy, bars, 'mean'), duration);
  await step('chords', 1);

  await step('rhythm', 0);
  const beats = Array.from(grid.beats);
  const onsets = detectOnsets(yGuitar);
  const rhythm: EngineRhythm[] = extractRhythm(onsets, beats, Array.from(grid.downbeats), sections, grid.beatsPerBar);
  await step('rhythm', 0.6);
  const poly = onsetPolyphony(pitchClassEnergy(yGuitar), onsets.times);
  const styles = sectionStyles(onsets.times, poly, sections);
  for (const entry of rhythm) {
    const s = styles[entry.sectionIndex];
    if (s) entry.style = s;
  }
  await step('rhythm', 1);

  await step('arpeggios', 0);
  await step('arpeggios', 1);
  // Les niveaux sont calculés hors du moteur (web/src/levels/).
  await step('levels', 0);
  await step('levels', 1);

  await step('encode', 0);
  const stems: AnalyzeResult['stems'] = sep ? sep.stems : { other: input.channels };
  const stemsSampleRate = sep ? sep.sampleRate : input.sampleRate;
  const present = STEM_NAMES.filter((s) => stems[s]);
  const backends: Record<string, string> = {
    separation: sep?.backend ?? 'none',
    beats: grid.backend,
    chords: 'librosa-hmm-ts',
    arpeggios: 'none',
    style: 'onset-polyphony',
  };
  if (sep?.device) backends.device = sep.device;
  const doc: AnalysisDocument = {
    schemaVersion: 1,
    song: { id: `sha256:${input.fileHash}`, title: input.title, durationSec: round(duration, 3) },
    stems: present.map((name) => ({ name, url: `/api/songs/${input.fileHash}/stems/${name}` })),
    tempo: {
      bpm: round(grid.bpm, 2),
      timeSignature: '4/4',
      beats: beats.map((b) => round(b, 3)),
      downbeats: Array.from(grid.downbeats, (b) => round(b, 3)),
    },
    key: { tonic: key.tonic, mode: key.mode, confidence: key.confidence },
    sections,
    chords,
    rhythm,
    arpeggios: [],
    levels: {},
    meta: { engineVersion: ENGINE_VERSION, analysisSec: round((performance.now() - t0) / 1000, 2), backends },
  };
  await step('encode', 1);
  return { doc, stems, stemsSampleRate };
}

/** Interface du contrat lot 8 : document d'analyse sans niveaux (`levels: {}`). */
export async function analyzeAudio(input: AnalyzeInput, onProgress: ProgressFn, signal?: AbortSignal): Promise<AnalysisDocument> {
  return (await analyzeWithStems(input, onProgress, signal)).doc;
}
