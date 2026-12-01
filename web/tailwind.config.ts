import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';
import { BREAKPOINTS } from './src/lib/breakpoints';

/**
 * Tailwind ne contient AUCUNE valeur brute : chaque échelle pointe vers une variable
 * de src/styles/tokens.css (source unique de vérité).
 */
const spaceKeys = [
  '0', 'px', '0.5', '1', '1.5', '2', '2.5', '3', '3.5', '4', '5', '6', '7', '8', '9', '10', '11', '12',
  '14', '16', '20', '24', '32', '40', '48', '56', '64', '72', '80', '96',
];
const spacing = Object.fromEntries(spaceKeys.map((k) => [k, `var(--space-${k.replace('.', '-')})`]));

const c = (name: string) => `var(--color-${name})`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    screens: Object.fromEntries(Object.entries(BREAKPOINTS).map(([k, v]) => [k, `${v}px`])),
    spacing,
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      background: c('background'),
      foreground: c('foreground'),
      card: { DEFAULT: c('card'), foreground: c('card-foreground') },
      popover: { DEFAULT: c('popover'), foreground: c('popover-foreground') },
      muted: { DEFAULT: c('muted'), foreground: c('muted-foreground') },
      // shadcn : « accent » = surface de survol (pas la couleur d'action)
      accent: { DEFAULT: c('surface-hover'), foreground: c('foreground') },
      secondary: { DEFAULT: c('muted'), foreground: c('foreground') },
      raised: c('surface-raised'),
      border: { DEFAULT: c('border'), strong: c('border-strong') },
      input: c('input'),
      ring: c('ring'),
      primary: { DEFAULT: c('primary'), foreground: c('primary-foreground'), text: c('primary-text'), hover: c('primary-hover') },
      action: { DEFAULT: c('action'), hover: c('action-hover'), foreground: c('action-foreground'), text: c('action-text') },
      destructive: { DEFAULT: c('destructive'), foreground: c('destructive-foreground'), text: c('destructive-text') },
      warning: c('warning'),
      fretboard: { DEFAULT: c('fretboard'), edge: c('fretboard-edge') },
      fret: c('fret'),
      nut: c('nut'),
      string: c('string'),
      inlay: c('inlay'),
      finger: { DEFAULT: c('finger'), foreground: c('finger-foreground') },
      overlay: c('overlay'),
      track: {
        vocals: c('track-vocals'),
        drums: c('track-drums'),
        bass: c('track-bass'),
        guitar: c('track-guitar'),
        piano: c('track-piano'),
        other: c('track-other'),
      },
    },
    fontFamily: { sans: 'var(--font-ui)', display: 'var(--font-display)', mono: 'var(--font-mono)', logo: 'var(--font-logo)' },
    fontSize: {
      xs: ['var(--font-size-caption)', { lineHeight: 'var(--line-height-body)' }],
      sm: ['var(--font-size-small)', { lineHeight: 'var(--line-height-body)' }],
      base: ['var(--font-size-body)', { lineHeight: 'var(--line-height-body)' }],
      lg: ['var(--font-size-lead)', { lineHeight: 'var(--line-height-body)' }],
      h3: ['var(--font-size-h3)', { lineHeight: 'var(--line-height-tight)', fontWeight: '600' }],
      h2: ['var(--font-size-h2)', { lineHeight: 'var(--line-height-tight)', fontWeight: '600' }],
      h1: ['var(--font-size-h1)', { lineHeight: 'var(--line-height-tight)', fontWeight: '600' }],
      display: ['var(--font-size-display)', { lineHeight: 'var(--line-height-display)', fontWeight: '700' }],
      'display-xl': ['var(--font-size-display-xl)', { lineHeight: 'var(--line-height-display)', fontWeight: '700' }],
      'chord-next': ['var(--chord-next-size)', { lineHeight: 'var(--line-height-display)', fontWeight: '600' }],
      'chord-current': ['var(--chord-current-size)', { lineHeight: 'var(--line-height-display)', fontWeight: '700' }],
      'chord-hero': ['var(--font-size-chord-hero)', { lineHeight: 'var(--line-height-display)', fontWeight: '700' }],
    },
    borderRadius: {
      none: '0',
      sm: 'var(--radius-sm)',
      DEFAULT: 'var(--radius-md)',
      md: 'var(--radius-md)',
      lg: 'var(--radius-lg)',
      xl: 'var(--radius-xl)',
      full: 'var(--radius-full)',
    },
    boxShadow: { none: 'none', sm: 'var(--shadow-sm)', DEFAULT: 'var(--shadow-md)', md: 'var(--shadow-md)', lg: 'var(--shadow-lg)', glow: 'var(--glow-action)' },
    transitionDuration: { DEFAULT: 'var(--duration-base)', fast: 'var(--duration-fast)', base: 'var(--duration-base)', slow: 'var(--duration-slow)', 0: '0ms' },
    transitionTimingFunction: { DEFAULT: 'var(--ease-out)', out: 'var(--ease-out)', 'in-out': 'var(--ease-in-out)', linear: 'linear' },
    extend: {
      minHeight: { touch: 'var(--touch-target-min)', dropzone: 'var(--dropzone-min-height)' },
      minWidth: { touch: 'var(--touch-target-min)', 'rhythm-cell': 'var(--rhythm-cell-min)' },
      height: { learn: 'var(--learn-height)', header: 'var(--header-height)', player: 'var(--player-height)', 'tab-panel': 'var(--tab-panel-height)', progress: 'var(--progress-height)', 'btn-sm': 'var(--button-height-sm)', 'btn-md': 'var(--button-height-md)', 'btn-lg': 'var(--button-height-lg)', 'chord-cell': 'var(--chord-strip-cell-height)', play: 'var(--button-play-size)', track: 'var(--track-row-height)' },
      width: { play: 'var(--button-play-size)', 'chord-cell': 'var(--chord-strip-cell-width)', diagram: 'var(--chord-diagram-width)' },
      maxWidth: { content: 'var(--content-max-width)', prose: 'var(--prose-max-width)' },
      letterSpacing: { label: 'var(--letter-spacing-label)', display: 'var(--letter-spacing-display)' },
      gridTemplateRows: { fill: 'minmax(0, 1fr)' },
      gridTemplateColumns: { learn: 'minmax(0, 5fr) minmax(0, 7fr)' },
      padding: { player: 'var(--player-height)', 'player-mobile': 'var(--player-height-mobile)' },
    },
  },
  plugins: [animate],
} satisfies Config;
