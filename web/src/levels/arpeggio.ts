/**
 * Arpèges par niveau (F-ARP-02/03). Port fidèle de engine/guitarea/levels/arpeggio.py.
 * Débutant : basse t.1 + accord gratté t.3 ; Facile : basse + 3 cordes aiguës ; Intermédiaire :
 * motif détecté (p-i-m-a par défaut) ; Avancé : idem sur la forme réelle. `step` en croches depuis la
 * première mesure de la section ; `string` : 1 = Mi aigu.
 */
import type { ArpeggioNote, LevelArpeggio, LevelKey, PickingFinger } from '@/lib/analysis';
import { mod } from './pyround';
import { OPEN_STRINGS, type ShapeEntry } from './shapes';
import type { Chord } from './theory';
import type { Grid } from './timing';

export const DEFAULT_PICKING = 'p-i-m-a';
export const FINGERS: readonly PickingFinger[] = ['p', 'i', 'm', 'a'];

export function pickingTokens(pattern: string | null | undefined): PickingFinger[] {
  const raw = (pattern || '').replaceAll(' ', '-').replaceAll(',', '-').split('-');
  const tokens = raw.map((t) => t.trim().toLowerCase()).filter((t): t is PickingFinger => (FINGERS as string[]).includes(t));
  return tokens.length ? tokens : [...FINGERS];
}

/** [index de la basse, [index i, m, a], cordes jouées depuis la basse]. */
export function stringRoles(shape: ShapeEntry, chord: Chord, realBass: boolean): [number, number[], number[]] {
  const frets = shape.frets;
  const played = frets.flatMap((f, i) => (f >= 0 ? [i] : []));
  let bass = played[0];
  if (!realBass) bass = played.find((i) => mod(OPEN_STRINGS[i] + frets[i], 12) === chord.root) ?? played[0];
  const upper = played.filter((i) => i > bass);
  const trebles = upper.length ? upper.slice(-3) : [bass];
  while (trebles.length < 3) trebles.push(trebles[trebles.length - 1]);
  return [bass, trebles, played.filter((i) => i >= bass)];
}

function note(step: number, idx: number, shape: ShapeEntry, finger: PickingFinger): ArpeggioNote {
  return { step, string: 6 - idx, fret: shape.frets[idx], finger };
}

export type ChordAt = (t: number) => [Chord, ShapeEntry] | null;

export function levelArpeggios(
  sections: readonly unknown[],
  docArpeggios: readonly unknown[],
  level: LevelKey,
  grid: Grid,
  chordAt: ChordAt,
): LevelArpeggio[] {
  const pickingBySection = new Map<number, unknown>();
  for (const raw of docArpeggios ?? []) {
    const item = (raw ?? {}) as { sectionIndex?: unknown; pickingPattern?: unknown };
    const si = item.sectionIndex;
    if (typeof si === 'number' && Number.isInteger(si) && !pickingBySection.has(si)) pickingBySection.set(si, item.pickingPattern);
  }
  const spb = Math.max(1, Math.floor(grid.meter.steps16 / 2));
  const beat8 = Math.max(1, Math.floor(grid.meter.beatSteps16 / 2));
  const strumStep = Math.floor(Math.floor(spb / beat8) / 2) * beat8;
  const out: LevelArpeggio[] = [];
  sections.forEach((raw, si) => {
    const sec = (raw ?? {}) as { start?: unknown; end?: unknown };
    if (sec.start === null || sec.start === undefined || sec.end === null || sec.end === undefined) return;
    const start = Number(sec.start);
    const end = Number(sec.end);
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return;
    let tokens: PickingFinger[] | null;
    let picking: string;
    if (level === 'beginner') {
      tokens = null;
      picking = 'p-accord';
    } else if (level === 'easy') {
      tokens = [...FINGERS];
      picking = tokens.join('-');
    } else {
      const p = pickingBySection.get(si);
      tokens = pickingTokens((typeof p === 'string' && p) || DEFAULT_PICKING);
      picking = tokens.join('-');
    }
    const notes: ArpeggioNote[] = [];
    const bars = grid.barStarts(start, end);
    bars.forEach((tBar, k) => {
      const tNext = k + 1 < bars.length ? bars[k + 1] : tBar + grid.barLengthAt(tBar);
      const dt = (tNext - tBar) / spb;
      for (let i = 0; i < spb; i++) {
        const t = tBar + i * dt;
        if (t >= end - 1e-6) break;
        const found = chordAt(t + 1e-4);
        if (found === null) continue;
        const [chord, shape] = found;
        const [bass, [sI, sM, sA], strum] = stringRoles(shape, chord, level === 'advanced');
        const step = k * spb + i;
        if (level === 'beginner') {
          if (i === 0) notes.push(note(step, bass, shape, 'p'));
          else if (i === strumStep) for (const idx of strum) notes.push(note(step, idx, shape, 'p'));
          continue;
        }
        const finger = tokens![i % tokens!.length];
        const idx = { p: bass, i: sI, m: sM, a: sA }[finger];
        notes.push(note(step, idx, shape, finger));
      }
    });
    out.push({ sectionIndex: si, picking, subdivision: spb, notes });
  });
  return out;
}
