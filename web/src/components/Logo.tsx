import { cn } from '@/lib/utils';

/**
 * Logo Guit Area v2 : une case de diagramme d'accord (sillet épais, 4 cordes, 3 frettes) en crème,
 * avec UN doigt posé en ambre, le « voyant d'ampli » allumé. Mot-symbole en Barlow Condensed capitales.
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8 shrink-0', className)} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <g className="stroke-foreground" fill="none" strokeLinecap="square">
        <path d="M5 5.5h22" strokeWidth="3.5" />
        <path d="M6 5v23M12.67 5v23M19.33 5v23M26 5v23" strokeWidth="1.6" />
        <path d="M6 13.5h20M6 21h20" strokeWidth="1.2" />
      </g>
      <circle cx="19.33" cy="17.25" r="5.2" className="fill-action stroke-background" strokeWidth="1.5" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="font-logo text-h3 font-bold uppercase leading-none tracking-wide text-foreground">Guit Area</span>
    </span>
  );
}
