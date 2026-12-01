import { useCallback } from 'react';
import { Pencil } from 'lucide-react';
import type { AudioEngine } from '@/audio/engine';
import { usePositionValue } from '@/hooks/useEngine';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChordDiagram } from './ChordDiagram';
import { ChordEditor } from './ChordEditor';
import { beatsUntil, indexAt } from '@/lib/timeline';
import { isUncertain, type ViewChord } from '@/lib/view';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

interface Props {
  engine: AudioEngine;
  chords: ViewChord[];
  beats: number[];
  editOpen: boolean;
  onEditOpenChange: (open: boolean, index: number) => void;
  editIndex: number;
  suggestions: string[];
  onSaveChord: (index: number, symbol: string) => Promise<void>;
  className?: string;
}

/** Index de l'accord suivant à partir de la position (premier qui commence après). */
function nextIndexAt(chords: ViewChord[], pos: number, cur: number): number {
  if (cur >= 0) return cur + 1 < chords.length ? cur + 1 : -1;
  return chords.findIndex((c) => c.start > pos);
}

export function NowNextPanel({ engine, chords, beats, editOpen, onEditOpenChange, editIndex, suggestions, onSaveChord, className }: Props) {
  const { t } = useI18n();
  const selCur = useCallback((p: number) => indexAt(chords, p), [chords]);
  const cur = usePositionValue(engine, selCur);
  const selNext = useCallback((p: number) => nextIndexAt(chords, p, indexAt(chords, p)), [chords]);
  const next = usePositionValue(engine, selNext);
  const nextStart = next >= 0 ? chords[next].start : Infinity;
  const selCount = useCallback((p: number) => (Number.isFinite(nextStart) ? beatsUntil(beats, p, nextStart) : 0), [beats, nextStart]);
  const countdown = usePositionValue(engine, selCount);

  const current = cur >= 0 ? chords[cur] : null;
  const upcoming = next >= 0 ? chords[next] : null;
  const label = (c: ViewChord | null) => (!c || c.symbol === 'N' ? t('learn.noChord') : c.symbol);
  const display = (c: ViewChord | null) =>
    !c || c.symbol === 'N' ? <span className="font-display text-h1 font-semibold uppercase text-muted-foreground">{t('learn.noChord')}</span> : c.symbol;
  const uncertain = current ? isUncertain(current) : false;
  const targetIndex = editOpen ? editIndex : cur >= 0 ? cur : Math.max(0, next);
  const target = chords[targetIndex];

  return (
    <Card className={cn('flex min-h-0 flex-col gap-4 p-5', className)} aria-label={t('learn.chords')}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col">
          <span className="label-caps text-muted-foreground">{t('learn.now')}</span>
          <ChordEditor
            open={editOpen}
            onOpenChange={(o) => onEditOpenChange(o, targetIndex)}
            symbol={target?.symbol ?? ''}
            suggestions={suggestions}
            onSave={(s) => onSaveChord(targetIndex, s)}
          >
            <div className="flex items-center gap-2">
              {uncertain ? (
                <button
                  type="button"
                  data-testid="current-chord"
                  onClick={() => onEditOpenChange(true, cur)}
                  className="whitespace-nowrap rounded-md text-left font-display text-chord-current underline-uncertain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring 2xl:text-chord-hero"
                  title={t('learn.uncertain')}
                  aria-label={`${label(current)} — ${t('learn.uncertain')}`}
                >
                  {display(current)}
                </button>
              ) : (
                <span data-testid="current-chord" className="whitespace-nowrap font-display text-chord-current 2xl:text-chord-hero">
                  {display(current)}
                </span>
              )}
              <Button
                variant="ghost"
                size="icon"
                data-testid="chord-edit"
                aria-label={t('learn.editChord')}
                title={t('learn.editChord')}
                onClick={() => onEditOpenChange(!editOpen, targetIndex)}
                disabled={!target}
              >
                <Pencil aria-hidden />
              </Button>
            </div>
          </ChordEditor>
          {current && current.sounding !== current.symbol && current.symbol !== 'N' && (
            <span className="text-sm text-muted-foreground">{t('learn.sounds', { chord: current.sounding })}</span>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end text-right">
          <span className="label-caps text-muted-foreground">{t('learn.next')}</span>
          <span data-testid="next-chord" className={cn('whitespace-nowrap font-display text-chord-next text-foreground', upcoming && isUncertain(upcoming) && 'underline-uncertain')}>
            {upcoming ? label(upcoming) : '—'}
          </span>
          {upcoming && countdown > 0 && (
            <span className="font-display text-base font-medium uppercase tracking-label text-primary-text tabular">
              {countdown === 1 ? t('learn.inBeatsOne') : t('learn.inBeats', { n: countdown })}
            </span>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2">
        {(() => {
          // Pas d'accord (N) ou position avant le premier accord : on montre l'accord à préparer.
          const prepare = (!current || current.symbol === 'N' || !current.shape) && upcoming?.shape ? upcoming : null;
          const shown = prepare ?? current;
          return (
            <>
              {prepare && <p className="text-sm text-muted-foreground">{t('learn.prepareNext', { chord: prepare.symbol })}</p>}
              <ChordDiagram
                shape={shown?.shape ?? null}
                symbol={shown?.symbol ?? ''}
                className="w-44 md:w-56 xl:h-full xl:max-h-96 xl:w-auto"
              />
            </>
          );
        })()}
      </div>
    </Card>
  );
}
