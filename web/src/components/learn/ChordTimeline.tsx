import { useCallback, useEffect, useRef } from 'react';
import { Repeat } from 'lucide-react';
import type { AudioEngine } from '@/audio/engine';
import type { Section } from '@/lib/analysis';
import { usePositionValue } from '@/hooks/useEngine';
import { indexAt, sectionIndexAt } from '@/lib/timeline';
import { formatTime } from '@/lib/transport';
import { isUncertain, type ViewChord } from '@/lib/view';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

interface Props {
  engine: AudioEngine;
  chords: ViewChord[];
  sections: Section[];
  onSeek: (t: number) => void;
  onEditChord: (index: number) => void;
  onLoopSection: (s: Section) => void;
  className?: string;
}

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Grille d'accords défilante : l'accord en cours reste visible ; clic = aller à l'accord. */
export function ChordTimeline({ engine, chords, sections, onSeek, onEditChord, onLoopSection, className }: Props) {
  const { t } = useI18n();
  const sel = useCallback((p: number) => indexAt(chords, p), [chords]);
  const cur = usePositionValue(engine, sel);
  const selSection = useCallback((p: number) => sectionIndexAt(sections, p), [sections]);
  const curSection = usePositionValue(engine, selSection);
  const scroller = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-index="${cur}"]`);
    const box = scroller.current;
    if (!el || !box) return;
    const target = el.offsetLeft - box.clientWidth / 3;
    box.scrollTo?.({ left: Math.max(0, target), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [cur]);

  return (
    <section className={cn('flex flex-col gap-2 xl:flex-row xl:items-center', className)} aria-label={t('learn.chordsTimeline')}>
      {sections.length > 0 && (
        <div className="flex shrink-0 gap-1 overflow-x-auto">
          {sections.map((s, i) => {
            const name = t(`learn.sections.${s.label}`);
            return (
              <button
                key={i}
                type="button"
                onClick={() => onLoopSection(s)}
                title={t('learn.loopSection', { section: name })}
                className={cn(
                  'relative inline-flex min-h-touch shrink-0 items-center gap-1.5 rounded-sm px-2 font-display text-sm font-semibold uppercase tracking-label transition-colors duration-fast hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  i === curSection ? 'bg-muted text-foreground' : 'text-muted-foreground',
                )}
              >
                <Repeat className="size-3.5" aria-hidden />
                <span className="sr-only">{t('learn.loopSectionPrefix')} </span>
                {name}{' '}
                <span className="font-mono text-xs font-normal normal-case tracking-normal">{formatTime(s.start)}</span>
              </button>
            );
          })}
        </div>
      )}
      <ol ref={scroller} className="flex min-w-0 flex-1 overflow-x-auto border-y border-r">
        {chords.map((c, i) => {
          const active = i === cur;
          const unsure = isUncertain(c);
          return (
            <li key={`${c.start}-${i}`} data-index={i} className="shrink-0">
              <button
                type="button"
                onClick={() => (unsure ? onEditChord(i) : onSeek(c.start))}
                aria-current={active ? 'true' : undefined}
                title={unsure ? t('learn.uncertain') : undefined}
                className={cn(
                  'relative flex h-chord-cell w-chord-cell flex-col items-start justify-center gap-1 border-l-2 border-border-strong px-3 text-left transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  active ? 'bg-muted' : 'hover:bg-accent',
                )}
              >
                <span className={cn('font-display text-h2 font-semibold leading-none', active ? 'text-action-text' : 'text-foreground', unsure && 'underline-uncertain')}>{c.symbol === 'N' ? '—' : c.symbol}</span>
                {c.symbol === 'N' && <span className="sr-only">{t('learn.noChord')}</span>}{' '}
                <span className="font-mono text-xs leading-none text-muted-foreground">{formatTime(c.start)}</span>
                {unsure && <span className="sr-only"> — {t('learn.uncertain')}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
