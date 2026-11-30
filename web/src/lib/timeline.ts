/**
 * Requêtes temporelles sur le document d'analyse : accord en cours, section, mesure,
 * pas rythmique actif, comptage « 1 et 2 et », compte à rebours avant l'accord suivant.
 */
import type { RhythmPattern, Section, Tempo } from './analysis';

interface Span {
  start: number;
  end: number;
}

/** Index de l'intervalle contenant t (recherche dichotomique), -1 si aucun. */
export function indexAt<T extends Span>(items: T[], t: number): number {
  let lo = 0;
  let hi = items.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const it = items[mid];
    if (t < it.start) hi = mid - 1;
    else if (t >= it.end) lo = mid + 1;
    else return mid;
  }
  return -1;
}

/** Index du dernier élément ≤ t dans un tableau trié, -1 si t précède tout. */
export function lastIndexAtOrBefore(sorted: number[], t: number): number {
  let lo = 0;
  let hi = sorted.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

export function beatsPerBar(timeSignature: string): number {
  const n = parseInt(timeSignature.split('/')[0], 10);
  return Number.isFinite(n) && n > 0 ? n : 4;
}

export interface BarInfo {
  index: number;
  start: number;
  end: number;
  /** 0..1 dans la mesure. */
  phase: number;
}

/** Mesure courante d'après les premiers temps ; extrapole avant/après avec le BPM. */
export function barAt(tempo: Tempo, t: number): BarInfo {
  const db = tempo.downbeats;
  const barLen = (60 / tempo.bpm) * beatsPerBar(tempo.timeSignature);
  if (db.length === 0) {
    const index = Math.floor(t / barLen);
    const start = index * barLen;
    return { index, start, end: start + barLen, phase: (t - start) / barLen };
  }
  const i = lastIndexAtOrBefore(db, t);
  if (i === -1) {
    const k = Math.ceil((db[0] - t) / barLen);
    const start = db[0] - k * barLen;
    return { index: -k, start, end: start + barLen, phase: (t - start) / barLen };
  }
  const start = db[i];
  const end = i + 1 < db.length ? db[i + 1] : start + barLen;
  if (t >= end) {
    const k = Math.floor((t - start) / barLen);
    const s = start + k * barLen;
    return { index: i + k, start: s, end: s + barLen, phase: (t - s) / barLen };
  }
  return { index: i, start, end, phase: (t - start) / (end - start) };
}

/** Pas actif (0..subdivision-1) d'un motif rythmique à l'instant t. */
export function stepAt(tempo: Tempo, subdivision: number, t: number): number {
  const { phase } = barAt(tempo, t);
  return Math.min(subdivision - 1, Math.max(0, Math.floor(phase * subdivision)));
}

export type StrokeKind = 'down' | 'up' | 'mute' | 'rest';

export interface RhythmStep {
  index: number;
  stroke: StrokeKind;
  accent: boolean;
  /** Libellé de comptage : « 1 », « et », « e », « a ». */
  count: string;
  /** Vrai sur un temps (1, 2, 3, 4). */
  onBeat: boolean;
}

const STROKES: Record<string, StrokeKind> = { D: 'down', U: 'up', x: 'mute', X: 'mute', '-': 'rest' };

/**
 * Transforme un motif (« D-DU-UDU ») en pas affichables avec comptage.
 * subdivision = pas par mesure ; en 4/4 : 8 → « 1 et 2 et… », 16 → « 1 e et a 2 e et a… ».
 */
export function mapRhythm(
  rhythm: Pick<RhythmPattern, 'pattern' | 'subdivision' | 'accents'>,
  beats = 4,
  words = { and: 'et', e: 'e', a: 'a' },
): RhythmStep[] {
  const perBeat = Math.max(1, Math.round(rhythm.subdivision / beats));
  const accents = new Set(rhythm.accents);
  return Array.from({ length: rhythm.subdivision }, (_, i) => {
    const ch = rhythm.pattern[i] ?? '-';
    const within = i % perBeat;
    let count: string;
    if (within === 0) count = String(Math.floor(i / perBeat) + 1);
    else if (perBeat === 2) count = words.and;
    else if (perBeat === 4) count = [words.e, words.and, words.a][within - 1];
    else if (perBeat === 3) count = within === 1 ? words.and : words.a;
    else count = '·';
    return { index: i, stroke: STROKES[ch] ?? 'rest', accent: accents.has(i), count, onBeat: within === 0 };
  });
}

export function sectionIndexAt(sections: Section[], t: number): number {
  const i = indexAt(sections, t);
  if (i !== -1) return i;
  if (sections.length && t >= sections[sections.length - 1].end) return sections.length - 1;
  return sections.length ? 0 : -1;
}

/** Choisit l'élément qui s'applique à une section (repli : le précédent le plus proche, puis le premier). */
export function forSection<T extends { sectionIndex: number }>(items: T[], sectionIndex: number): T | null {
  if (!items.length) return null;
  const exact = items.find((r) => r.sectionIndex === sectionIndex);
  if (exact) return exact;
  const before = items.filter((r) => r.sectionIndex < sectionIndex).sort((a, b) => b.sectionIndex - a.sectionIndex)[0];
  return before ?? items[0];
}

/** Nombre de temps entiers restants avant `nextStart` (pour « dans 3 temps »). */
export function beatsUntil(beats: number[], t: number, nextStart: number): number {
  let n = 0;
  for (const b of beats) {
    if (b > t + 1e-3 && b <= nextStart + 1e-3) n++;
    if (b > nextStart) break;
  }
  return n;
}
