import { cn } from '@/lib/utils';

/**
 * Logo Guit Area : un médiator (indigo) portant quatre barres croissantes (vert « lecture »)
 * — à la fois un égaliseur et les 4 niveaux de progression. Mot-symbole en Righteous.
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('size-8 shrink-0', className)} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M32 60C22 50 6 35 6 20 6 9 18 4 32 4s26 5 26 16c0 15-16 30-26 40Z" className="fill-primary" />
      <g className="fill-action">
        <rect x="18" y="29" width="5" height="8" rx="2.5" />
        <rect x="26" y="23" width="5" height="14" rx="2.5" />
        <rect x="34" y="17" width="5" height="20" rx="2.5" />
        <rect x="42" y="11" width="5" height="26" rx="2.5" />
      </g>
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      <span className="font-logo text-h3 font-normal leading-none text-foreground">Guit Area</span>
    </span>
  );
}
