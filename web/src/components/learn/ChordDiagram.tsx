import type { ChordShape } from '@/lib/analysis';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

const W = 132;
const H = 178;
const LEFT = 22;
const RIGHT = 110;
const TOP = 38;
const FRET_H = 24;
const ROWS = 5;
const PAD = 9; // débord du bois de part et d'autre des cordes extrêmes
const STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];
const INLAYS = [3, 5, 7, 9, 15, 17];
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

  const bottom = TOP + ROWS * FRET_H;
  const absFrets = Array.from({ length: ROWS }, (_, r) => base + r);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn('w-diagram max-w-full', className)} role="img" aria-label={t('learn.diagram', { chord: symbol })}>
      {/* touche en palissandre */}
      <rect x={LEFT - PAD} y={TOP} width={RIGHT - LEFT + 2 * PAD} height={ROWS * FRET_H + 6} rx={2} className="fill-fretboard" />
      <rect x={LEFT - PAD} y={bottom + 2} width={RIGHT - LEFT + 2 * PAD} height={4} className="fill-fretboard-edge" />
      {/* repères (incrustations nacrées) */}
      {absFrets.map((f, r) =>
        INLAYS.includes(f) ? (
          <circle key={`i${f}`} cx={(LEFT + RIGHT) / 2} cy={TOP + (r + 0.5) * FRET_H} r={3.5} className="fill-inlay" />
        ) : f === 12 ? (
          <g key="i12" className="fill-inlay">
            <circle cx={stringX(1) + 6} cy={TOP + (r + 0.5) * FRET_H} r={3.5} />
            <circle cx={stringX(4) - 6} cy={TOP + (r + 0.5) * FRET_H} r={3.5} />
          </g>
        ) : null,
      )}
      {/* sillet (os) ou case de départ */}
      {base === 1 ? (
        <rect x={LEFT - PAD} y={TOP - 5} width={RIGHT - LEFT + 2 * PAD} height={6} rx={1} className="fill-nut" />
      ) : (
        <text x={LEFT - PAD - 4} y={TOP + FRET_H / 2 + 4} textAnchor="end" className="fill-muted-foreground font-mono" fontSize={11}>
          {base}
        </text>
      )}
      {/* frettes */}
      {Array.from({ length: ROWS }, (_, r) => (
        <rect key={`f${r}`} x={LEFT - PAD} y={TOP + (r + 1) * FRET_H - 1} width={RIGHT - LEFT + 2 * PAD} height={2} className="fill-fret" />
      ))}
      {/* cordes (filées plus épaisses dans les graves) */}
      {Array.from({ length: 6 }, (_, i) => (
        <line key={`s${i}`} x1={stringX(i)} x2={stringX(i)} y1={TOP - 4} y2={bottom + 2} className="stroke-string" strokeWidth={0.8 + (5 - i) * 0.32} />
      ))}
      {/* cordes à vide / non jouées */}
      {shape.frets.map((f, i) =>
        f === -1 ? (
          <text key={`m${i}`} x={stringX(i)} y={TOP - 13} textAnchor="middle" className="fill-muted-foreground font-mono" fontSize={13}>
            ×
          </text>
        ) : f === 0 ? (
          <circle key={`o${i}`} cx={stringX(i)} cy={TOP - 17} r={4.5} className="fill-none stroke-foreground" strokeWidth={1.6} />
        ) : null,
      )}
      {barre && (
        <rect
          x={stringX(6 - barre.fromString) - 8}
          y={y(barre.fret) - 8}
          width={stringX(6 - barre.toString) - stringX(6 - barre.fromString) + 16}
          height={16}
          rx={8}
          className="fill-finger"
        />
      )}
      {shape.frets.map((f, i) => {
        if (f <= 0) return null;
        const onBarre = barre && f === barre.fret && 6 - i <= barre.fromString && 6 - i >= barre.toString;
        if (onBarre) return null;
        return (
          <g key={`d${i}`}>
            <circle cx={stringX(i)} cy={y(f)} r={8.5} className="fill-finger" />
            {shape.fingers[i] > 0 && (
              <text x={stringX(i)} y={y(f) + 4} textAnchor="middle" className="fill-finger-foreground font-mono" fontSize={11} fontWeight={600}>
                {shape.fingers[i]}
              </text>
            )}
          </g>
        );
      })}
      {/* noms des cordes à vide */}
      {STRING_NAMES.map((n, i) => (
        <text key={`n${i}`} x={stringX(i)} y={H - 2} textAnchor="middle" className="fill-muted-foreground font-mono" fontSize={9}>
          {n}
        </text>
      ))}
    </svg>
  );
}
