import { cn } from './utils';

describe('cn', () => {
  it('garde la taille de texte du design system à côté d’une couleur', () => {
    expect(cn('text-chord-next text-foreground')).toBe('text-chord-next text-foreground');
    expect(cn('font-display text-h2', 'text-action-text')).toBe('font-display text-h2 text-action-text');
  });
  it('fusionne toujours deux couleurs de texte', () => {
    expect(cn('text-foreground', 'text-muted-foreground')).toBe('text-muted-foreground');
  });
});
