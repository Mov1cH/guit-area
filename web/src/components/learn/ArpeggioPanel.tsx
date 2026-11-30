import { useCallback } from 'react';
import type { AudioEngine } from '@/audio/engine';
import type { ArpeggioNote, ChordShape, LevelArpeggio, Section, Tempo } from '@/lib/analysis';
import { usePositionValue } from '@/hooks/useEngine';
import { Card } from '@/components/ui/card';
import { barAt, forSection, indexAt, sectionIndexAt, stepAt } from '@/lib/timeline';
import type { ViewChord } from '@/lib/view';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

/**
 * Note d'arpège recalée sur l'accord en cours : le pouce (p) va sur la corde de basse
 * de la forme, la case est lue dans la forme (la tablature suit les changements d'accord).
 */
export function resolveArpeggioNote(n: ArpeggioNote, shape: ChordShape | null): { string: number; fret: number | null } {
  if (!shape) return { string: n.string, fret: n.fret };
  let string = n.string;
  if (n.finger === 'p') {
    const lowest = shape.frets.findIndex((f) => f >= 0); // index 0 = corde 6
    if (lowest >= 0) string = 6 - lowest;
  }
  const fret = shape.frets[6 - string];
  return { string, fret: fret >= 0 ? fret : null };
}

/**
 * Notes à afficher pour la mesure en cours. Deux formes de données :
 * - motif d'une mesure (steps < subdivision) : répété, recalé sur l'accord en cours ;
 * - transcription de toute la section (steps sur plusieurs mesures, cas du moteur) :
 *   on garde les cordes/cases fournies et on ne montre que la mesure `barInSection`.
 */
export function arpeggioBarNotes(
  notes: ArpeggioNote[],
  subdivision: number,
  barInSection: number,
  shape: ChordShape | null,
): { step: number; string: number; fret: number | null; finger: ArpeggioNote['finger'] }[] {
  const multiBar = notes.some((n) => n.step >= subdivision);
  if (!multiBar) return notes.map((n) => ({ step: n.step, finger: n.finger, ...resolveArpeggioNote(n, shape) }));
  if (barInSection < 0) return [];
  const bar = barInSection;
  return notes
    .filter((n) => Math.floor(n.step / subdivision) === bar)
    .map((n) => ({ step: n.step % subdivision, string: n.string, fret: n.fret >= 0 ? n.fret : null, finger: n.finger }));
}

const LINE_GAP = 16;
const TOP = 12;
const LEFT = 28;
const COL = 40;

/** Arpèges : tablature 6 cordes (SVG léger, MVP — alphaTab prévu hors MVP) avec doigts p-i-m-a. */
export function ArpeggioPanel({ engine, arpeggios, chords, sections, tempo, className }: {
  engine: AudioEngine;
  arpeggios: LevelArpeggio[];
  chords: ViewChord[];
  sections: Section[];
  tempo: Tempo;
  className?: string;
}) {
  const { t } = useI18n();
  const selSection = useCallback((p: number) => sectionIndexAt(sections, p), [sections]);
  const section = usePositionValue(engine, selSection);
  const arp = forSection(arpeggios, section);
  const selChord = useCallback((p: number) => indexAt(chords, p), [chords]);
  const ci = usePositionValue(engine, selChord);
  const shape = ci >= 0 ? chords[ci].shape : chords[0]?.shape ?? null;
  const sub = arp?.subdivision ?? 8;
  const selStep = useCallback((p: number) => stepAt(tempo, sub, p), [tempo, sub]);
  const active = usePositionValue(engine, selStep);
  const sectionStart = sections[section]?.start ?? 0;
  // Mesure 0 = premier premier-temps ≥ début de section (une anacrouse est ignorée), comme le moteur.
  const firstBar = tempo.downbeats.find((d) => d >= sectionStart - 1e-6) ?? sectionStart;
  const selBar = useCallback((p: number) => barAt(tempo, p).index - barAt(tempo, firstBar + 1e-3).index, [tempo, firstBar]);
  const barInSection = usePositionValue(engine, selBar);
  const barNotes = arp ? arpeggioBarNotes(arp.notes, sub, barInSection, shape) : [];
  const fingerAt = new Map<number, string>();
  for (const n of barNotes) if (!fingerAt.has(n.step)) fingerAt.set(n.step, n.finger);

  const width = LEFT + sub * COL + 8;
  const height = TOP + 5 * LINE_GAP + 34;

  return (
    <Card data-testid="arpeggio-panel" className={cn('flex flex-col gap-3 p-4', className)} aria-labelledby="arp-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="arp-title" className="text-base font-semibold">
          {t('learn.arpeggio')}
        </h2>
        {arp && <span className="font-mono text-sm text-primary-text">{arp.picking}</span>}
      </div>
      {!arp ? (
        <p className="text-sm text-muted-foreground">{t('learn.arpeggioEmpty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <svg viewBox={`0 0 ${width} ${height}`} className="h-auto max-h-40 w-full min-w-80" role="img" aria-label={`${t('learn.arpeggio')} ${arp.picking}`}>
            <rect x={LEFT + active * COL} y={2} width={COL} height={height - 4} rx={6} className="fill-muted" />
            {[1, 2, 3, 4, 5, 6].map((s) => (
              <g key={s}>
                <text x={4} y={TOP + (s - 1) * LINE_GAP + 4} className="fill-muted-foreground font-mono" fontSize={11}>
                  {['e', 'B', 'G', 'D', 'A', 'E'][s - 1]}
                </text>
                <line x1={LEFT} x2={width - 8} y1={TOP + (s - 1) * LINE_GAP} y2={TOP + (s - 1) * LINE_GAP} className="stroke-muted-foreground" strokeWidth={1} />
              </g>
            ))}
            {barNotes.map((n, i) => {
              const x = LEFT + n.step * COL + COL / 2;
              const y = TOP + (n.string - 1) * LINE_GAP;
              const on = n.step === active;
              return (
                <g key={i}>
                  <rect x={x - 9} y={y - 8} width={18} height={16} rx={4} className={on ? 'fill-primary' : 'fill-card'} />
                  <text x={x} y={y + 4} textAnchor="middle" className={cn('font-mono', on ? 'fill-primary-foreground' : 'fill-foreground')} fontSize={12} fontWeight={600}>
                    {n.fret ?? '×'}
                  </text>
                </g>
              );
            })}
            {[...fingerAt].map(([step, finger]) => {
              const on = step === active;
              return (
                <text key={`f${step}`} x={LEFT + step * COL + COL / 2} y={TOP + 5 * LINE_GAP + 26} textAnchor="middle" className={cn('font-mono', on ? 'fill-primary-text' : 'fill-muted-foreground')} fontSize={13} fontWeight={on ? 700 : 400}>
                  {finger}
                </text>
              );
            })}
          </svg>
        </div>
      )}
      <p className="text-xs text-muted-foreground xl:hidden 2xl:block">{t('learn.arpeggioHint')}</p>
    </Card>
  );
}
