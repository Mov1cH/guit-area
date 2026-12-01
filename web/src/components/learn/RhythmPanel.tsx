import { useCallback, useMemo } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import type { AudioEngine } from '@/audio/engine';
import type { RhythmPattern, Section, Tempo } from '@/lib/analysis';
import { usePositionValue } from '@/hooks/useEngine';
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
  const cols = steps.length > 8 ? 8 : steps.length || 8;

  return (
    <section data-testid="rhythm-panel" className={cn('flex flex-col gap-3', className)} aria-labelledby="rhythm-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="rhythm-title" className="label-caps text-muted-foreground">
          {t('learn.rhythm')}
        </h2>
        {current?.name && <span className="font-display text-base font-medium uppercase tracking-label text-primary-text">{current.name}</span>}
      </div>
      {steps.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('learn.rhythmEmpty')}</p>
      ) : (
        <ol className="grid border-y" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {steps.map((s, i) => {
            const Icon = ICON[s.stroke];
            const isActive = s.index === active;
            return (
              <li
                key={s.index}
                aria-current={isActive ? 'step' : undefined}
                className={cn(
                  'relative flex flex-col items-center gap-1 pb-2 pt-3 transition-colors duration-fast',
                  i % cols !== 0 && (s.onBeat ? 'border-l border-border-strong' : 'border-l border-border'),
                  isActive && 'bg-muted',
                )}
              >
                <span className="flex h-8 items-center justify-center">
                  {Icon ? (
                    <Icon
                      aria-hidden
                      strokeWidth={s.accent ? 3 : 2.25}
                      className={cn(
                        s.accent ? 'size-8' : 'size-6',
                        isActive ? 'text-action-text' : s.stroke === 'mute' ? 'text-muted-foreground' : 'text-foreground',
                      )}
                    />
                  ) : (
                    <span aria-hidden className={cn('size-1 rounded-full', isActive ? 'bg-action' : 'bg-border-strong')} />
                  )}
                </span>
                <span
                  className={cn(
                    'font-display leading-none',
                    s.onBeat ? 'text-lg font-semibold' : 'text-sm',
                    isActive ? 'text-action-text' : s.onBeat ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {s.count}
                </span>
                {isActive && <span aria-hidden className="absolute inset-x-0 -bottom-px h-1 bg-action" />}
                <span className="sr-only">{t(`learn.strokes.${s.stroke}`)}</span>
              </li>
            );
          })}
        </ol>
      )}
      <p className="text-xs text-muted-foreground xl:hidden">{t('learn.rhythmHint')}</p>
    </section>
  );
}
