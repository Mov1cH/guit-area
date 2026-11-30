import { useCallback, useMemo } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import type { AudioEngine } from '@/audio/engine';
import type { RhythmPattern, Section, Tempo } from '@/lib/analysis';
import { usePositionValue } from '@/hooks/useEngine';
import { Card } from '@/components/ui/card';
import { beatsPerBar, forSection, mapRhythm, sectionIndexAt, stepAt, type StrokeKind } from '@/lib/timeline';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

type NamedRhythm = RhythmPattern & { name?: string };

interface Props {
  engine: AudioEngine;
  rhythm: NamedRhythm[];
  sections: Section[];
  tempo: Tempo;
  className?: string;
}

const ICON: Record<StrokeKind, typeof ArrowDown | null> = { down: ArrowDown, up: ArrowUp, mute: X, rest: null };

/** Rythmique : flèches bas/haut sur une grille de comptage « 1 et 2 et », temps actif surligné. */
export function RhythmPanel({ engine, rhythm, sections, tempo, className }: Props) {
  const { t } = useI18n();
  const selSection = useCallback((p: number) => sectionIndexAt(sections, p), [sections]);
  const section = usePositionValue(engine, selSection);
  const current = forSection(rhythm, section);
  const words = useMemo(() => ({ and: t('learn.count.and'), e: t('learn.count.e'), a: t('learn.count.a') }), [t]);
  const steps = useMemo(
    () => (current ? mapRhythm(current, beatsPerBar(tempo.timeSignature), words) : []),
    [current, tempo.timeSignature, words],
  );
  const sub = current?.subdivision ?? 8;
  const selStep = useCallback((p: number) => stepAt(tempo, sub, p), [tempo, sub]);
  const active = usePositionValue(engine, selStep);
  const cols = Math.min(8, steps.length || 8);

  return (
    <Card data-testid="rhythm-panel" className={cn('flex flex-col gap-3 p-4', className)} aria-labelledby="rhythm-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="rhythm-title" className="text-base font-semibold">
          {t('learn.rhythm')}
        </h2>
        {current?.name && <span className="text-sm text-primary-text">{current.name}</span>}
      </div>
      {steps.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('learn.rhythmEmpty')}</p>
      ) : (
        <ol className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {steps.map((s) => {
            const Icon = ICON[s.stroke];
            const isActive = s.index === active;
            return (
              <li
                key={s.index}
                aria-current={isActive ? 'step' : undefined}
                className={cn(
                  'flex flex-col items-center gap-0.5 rounded-md border py-1.5 transition-colors duration-fast',
                  isActive ? 'border-primary-text bg-primary text-primary-foreground' : s.onBeat ? 'border-border bg-raised' : 'border-transparent bg-muted',
                )}
              >
                <span className="flex h-7 items-center justify-center">
                  {Icon ? (
                    <Icon
                      aria-hidden
                      strokeWidth={s.accent ? 3 : 2}
                      className={cn(
                        s.accent ? 'size-7' : 'size-5',
                        !isActive && (s.stroke === 'mute' ? 'text-muted-foreground' : s.stroke === 'down' ? 'text-action-text' : 'text-primary-text'),
                      )}
                    />
                  ) : (
                    <span aria-hidden className={cn('size-1.5 rounded-full', isActive ? 'bg-primary-foreground' : 'bg-muted-foreground')} />
                  )}
                </span>
                <span className={cn('font-mono text-xs', s.onBeat ? 'font-semibold' : '', isActive ? 'text-primary-foreground' : s.onBeat ? 'text-foreground' : 'text-muted-foreground')}>
                  {s.count}
                </span>
                <span className="sr-only">{t(`learn.strokes.${s.stroke}`)}</span>
              </li>
            );
          })}
        </ol>
      )}
      <p className="text-xs text-muted-foreground xl:hidden 2xl:block">{t('learn.rhythmHint')}</p>
    </Card>
  );
}
