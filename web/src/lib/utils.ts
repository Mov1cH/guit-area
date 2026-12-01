import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge doit connaître les tailles de texte du design system : sinon `text-h2` ou
 * `text-chord-next` sont pris pour des couleurs et supprimés à côté de `text-foreground`.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['h1', 'h2', 'h3', 'display', 'display-xl', 'chord-next', 'chord-current', 'chord-hero'] }],
      shadow: [{ shadow: ['glow'] }],
      tracking: [{ tracking: ['label', 'display'] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
