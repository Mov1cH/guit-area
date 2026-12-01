import { cn } from '@/lib/utils';

const FRETS = 12;
/** Position réelle des frettes (règle des 18 / 2^(n/12)), ramenée à 0-100 % sur 12 cases. */
const fretPos = (n: number) => ((1 - 2 ** (-n / 12)) / (1 - 2 ** (-FRETS / 12))) * 100;
const INLAYS = [3, 5, 7, 9];

/**
 * Motif décoratif : un morceau de touche en palissandre (sillet, frettes à l'espacement réel,
 * six cordes, repères nacrés, double repère en case 12). Purement décoratif (aria-hidden).
 */
export function FretboardBand({ className, progress }: { className?: string; progress?: number }) {
  return (
    <div aria-hidden className={cn('relative h-14 overflow-hidden bg-fretboard', className)}>
      <div className="absolute inset-y-0 left-0 w-1.5 bg-nut" />
      {Array.from({ length: FRETS }, (_, i) => (
        <div key={i} className="absolute inset-y-0 w-0.5 bg-fret" style={{ left: `${fretPos(i + 1)}%` }} />
      ))}
      {INLAYS.map((n) => (
        <div
          key={n}
          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-nut"
          style={{ left: `${(fretPos(n - 1) + fretPos(n)) / 2}%` }}
        />
      ))}
      {[30, 70].map((top) => (
        <div
          key={top}
          className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-nut"
          style={{ left: `${(fretPos(11) + fretPos(12)) / 2}%`, top: `${top}%` }}
        />
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <div
          key={i}
          className={cn('absolute inset-x-0 bg-string', i < 3 ? 'h-px' : 'h-0.5')}
          style={{ top: `${((5 - i) * 2 + 1) * (100 / 12)}%` }}
        />
      ))}
      {progress !== undefined && (
        <div className="absolute inset-y-0 left-0 transition-all duration-slow" style={{ width: `${progress}%` }}>
          <div className="absolute inset-y-0 right-0 w-1 bg-action shadow-glow" />
        </div>
      )}
    </div>
  );
}
