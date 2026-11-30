/**
 * Vérifie les contrastes WCAG 2.2 AA des tokens, dans les deux thèmes, à partir de tokens.css.
 * Texte : ≥ 4,5:1. Éléments non textuels (pistes, bordures fortes, anneau de focus) : ≥ 3:1.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(__dirname, 'tokens.css'), 'utf8');

function block(selector: RegExp): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(new RegExp(`${selector.source}\\s*\\{([^}]*)\\}`, 'g'))) {
    for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]] = d[2].trim();
  }
  return out;
}

const root = block(/:root/);
const dark = { ...root, ...block(/:root,\s*\[data-theme='dark'\]/) };
const light = { ...dark, ...block(/\[data-theme='light'\]/) };

function hex(vars: Record<string, string>, name: string): string {
  let v = vars[name];
  for (let i = 0; i < 5 && v?.startsWith('var('); i++) v = vars[v.slice(4, -1)];
  if (!v || !v.startsWith('#')) throw new Error(`${name} → ${v}`);
  return v;
}

function lum(h: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function ratio(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const TEXT: [string, string][] = [
  ['--color-foreground', '--color-background'],
  ['--color-foreground', '--color-card'],
  ['--color-foreground', '--color-muted'],
  ['--color-muted-foreground', '--color-background'],
  ['--color-muted-foreground', '--color-card'],
  ['--color-muted-foreground', '--color-muted'],
  ['--color-primary-foreground', '--color-primary'],
  ['--color-primary-text', '--color-background'],
  ['--color-primary-text', '--color-card'],
  ['--color-action-foreground', '--color-action'],
  ['--color-action-text', '--color-card'],
  ['--color-destructive-text', '--color-card'],
  ['--color-destructive-foreground', '--color-destructive'],
  ['--color-popover-foreground', '--color-popover'],
  ['--color-action-text', '--color-background'],
  ['--color-primary-text', '--color-muted'],
  ['--color-finger-foreground', '--color-finger'],
  ['--color-nut', '--color-fretboard'],
];
const NON_TEXT: [string, string][] = [
  ['--color-track-vocals', '--color-card'],
  ['--color-track-drums', '--color-card'],
  ['--color-track-bass', '--color-card'],
  ['--color-track-guitar', '--color-card'],
  ['--color-track-piano', '--color-card'],
  ['--color-track-other', '--color-card'],
  ['--color-track-vocals', '--color-muted'],
  ['--color-track-piano', '--color-muted'],
  ['--color-ring', '--color-background'],
  ['--color-border-strong', '--color-card'],
  ['--color-warning', '--color-card'],
  ['--color-action', '--color-card'],
  ['--color-action', '--color-background'],
  ['--color-string', '--color-fretboard'],
  ['--color-fret', '--color-fretboard'],
  ['--color-finger', '--color-fretboard'],
  ['--color-border-strong', '--color-background'],
];

describe.each([
  ['sombre', dark],
  ['clair', light],
])('thème %s', (_name, vars) => {
  it.each(TEXT)('%s sur %s ≥ 4,5:1', (fg, bg) => {
    expect(ratio(hex(vars, fg), hex(vars, bg))).toBeGreaterThanOrEqual(4.5);
  });
  it.each(NON_TEXT)('%s sur %s ≥ 3:1', (fg, bg) => {
    expect(ratio(hex(vars, fg), hex(vars, bg))).toBeGreaterThanOrEqual(3);
  });
});
