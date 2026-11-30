/** Points de rupture (px) — source unique partagée par Tailwind (`screens`) et les media queries JS. */
export const BREAKPOINTS = { sm: 375, md: 768, lg: 1024, xl: 1280, '2xl': 1440 } as const;
export const minWidth = (bp: keyof typeof BREAKPOINTS) => `(min-width: ${BREAKPOINTS[bp]}${'px'})`;
