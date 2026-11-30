import type { ChordShape } from '@/lib/analysis';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

const W = 120;
const H = 150;
const LEFT = 18;
const RIGHT = 102;
const TOP = 34;
const FRET_H = 22;
const ROWS = 5;
const stringX = (i: number) => LEFT + (i * (RIGHT - LEFT)) / 5; // i = 0 → 6e corde (à gauche)

/** Case de départ affichée : 1 si la forme tient dans les 5 premières cases, sinon la plus basse jouée. */
export function baseFret(shape: ChordShape): number {
  const played = shape.frets.filter((f) => f > 0);
  if (!played.length) return 1;
  const max = Math.max(...played);
  if (max <= ROWS) return 1;
  return Math.min(...played);
}

/** Diagramme d'accord SVG (corde de Mi grave à gauche, doigts numérotés). */
export function ChordDiagram({ shape, symbol, className }: { shape: ChordShape | null; symbol: string; className?: string }) {
  const { t } = useI18n();
  if (!shape) {
    return <p className={cn('text-sm text-muted-foreground', className)}>{t('learn.diagramUnavailable')}</p>;
  }
  const base = baseFret(shape);
  const y = (fret: number) => TOP + (fret - base + 0.5) * FRET_H;
  const barre = shape.barre;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn('w-diagram max-w-full', className)} role="img" aria-label={t('learn.diagram', { chord: symbol })}>
      {/* sillet ou case de départ */}
      {base === 1 ? (
        <rect x={LEFT - 1} y={TOP - 4} width={RIGHT - LEFT + 2} height={4} className="fill-foreground" />
      ) : (
        <text x={LEFT - 6} y={TOP + FRET_H / 2 + 4} textAnchor="end" className="fill-muted-foreground font-mono" fontSize={11}>
          {base}
        </text>
      )}
      {Array.from({ length: ROWS + 1 }, (_, r) => (
        <line key={`f${r}`} x1={LEFT} x2={RIGHT} y1={TOP + r * FRET_H} y2={TOP + r * FRET_H} className="stroke-muted-foreground" strokeWidth={1} />
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <line key={`s${i}`} x1={stringX(i)} x2={stringX(i)} y1={TOP} y2={TOP + ROWS * FRET_H} className="stroke-muted-foreground" strokeWidth={1 + (5 - i) * 0.25} />
      ))}
      {/* cordes à vide / non jouées */}
      {shape.frets.map((f, i) =>
        f === -1 ? (
          <text key={`m${i}`} x={stringX(i)} y={TOP - 12} textAnchor="middle" className="fill-muted-foreground font-mono" fontSize={12}>
            ×
          </text>
        ) : f === 0 ? (
          <circle key={`o${i}`} cx={stringX(i)} cy={TOP - 16} r={4.5} className="fill-none stroke-foreground" strokeWidth={1.5} />
        ) : null,
      )}
      {barre && (
        <rect
          x={stringX(6 - barre.fromString) - 8}
          y={y(barre.fret) - 8}
          width={stringX(6 - barre.toString) - stringX(6 - barre.fromString) + 16}
          height={16}
          rx={8}
          className="fill-primary-text"
        />
      )}
      {shape.frets.map((f, i) => {
        if (f <= 0) return null;
        const onBarre = barre && f === barre.fret && 6 - i <= barre.fromString && 6 - i >= barre.toString;
        if (onBarre) return null;
        return (
          <g key={`d${i}`}>
            <circle cx={stringX(i)} cy={y(f)} r={8} className="fill-foreground" />
            {shape.fingers[i] > 0 && (
              <text x={stringX(i)} y={y(f) + 4} textAnchor="middle" className="fill-background font-mono" fontSize={11} fontWeight={600}>
                {shape.fingers[i]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
