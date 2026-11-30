/**
 * Raccourcis clavier de l'écran d'apprentissage. Fonction pure : événement → action.
 * Chaque action de pratique a un raccourci (exigence UX).
 */
import { LEVEL_KEYS, type LevelKey } from './analysis';

export type ShortcutAction =
  | { type: 'togglePlay' }
  | { type: 'seekBy'; seconds: number }
  | { type: 'speedBy'; delta: number }
  | { type: 'loop' }
  | { type: 'level'; level: LevelKey }
  | { type: 'metronome' }
  | { type: 'transposeBy'; delta: number }
  | { type: 'restart' }
  | { type: 'help' };

export interface KeyLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: EventTarget | null;
}

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'number', 'password', 'url', 'tel']);

/** Vrai si l'élément ciblé consomme lui-même la frappe (saisie de texte). */
export function isTypingTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== 'string') return false;
  const el = target as HTMLElement;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return TEXT_INPUT_TYPES.has((el as HTMLInputElement).type || 'text');
  return false;
}

/** Vrai si l'élément utilise les flèches (curseur, onglets, groupe radio). */
function usesArrows(target: EventTarget | null | undefined): boolean {
  if (!target || typeof (target as HTMLElement).getAttribute !== 'function') return false;
  const role = (target as HTMLElement).getAttribute('role');
  return role === 'slider' || role === 'tab' || role === 'radio';
}

export const SEEK_STEP_SEC = 5;
export const SPEED_STEP = 0.05;

export function shortcutFor(e: KeyLike): ShortcutAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (isTypingTarget(e.target)) return null;
  const k = e.key;
  if (k === ' ' || e.code === 'Space') return { type: 'togglePlay' };
  if (!usesArrows(e.target)) {
    if (k === 'ArrowLeft') return { type: 'seekBy', seconds: e.shiftKey ? -1 : -SEEK_STEP_SEC };
    if (k === 'ArrowRight') return { type: 'seekBy', seconds: e.shiftKey ? 1 : SEEK_STEP_SEC };
    if (k === 'ArrowUp') return { type: 'speedBy', delta: SPEED_STEP };
    if (k === 'ArrowDown') return { type: 'speedBy', delta: -SPEED_STEP };
  }
  switch (k.toLowerCase()) {
    case 'l':
      return { type: 'loop' };
    case 'm':
      return { type: 'metronome' };
    case 'home':
    case '0':
      return { type: 'restart' };
    case '+':
    case '=':
      return { type: 'transposeBy', delta: 1 };
    case '-':
    case '_':
      return { type: 'transposeBy', delta: -1 };
    case '?':
    case 'h':
      return { type: 'help' };
  }
  if (/^[1-4]$/.test(k)) return { type: 'level', level: LEVEL_KEYS[Number(k) - 1] };
  return null;
}

/** Liste affichée dans l'aide (clé i18n de l'action → touches). */
export const SHORTCUT_HELP: { keys: string[]; action: string }[] = [
  { keys: ['Espace'], action: 'togglePlay' },
  { keys: ['←', '→'], action: 'seek' },
  { keys: ['Maj + ←', 'Maj + →'], action: 'seekFine' },
  { keys: ['↑', '↓'], action: 'speed' },
  { keys: ['L'], action: 'loop' },
  { keys: ['1', '2', '3', '4'], action: 'level' },
  { keys: ['M'], action: 'metronome' },
  { keys: ['+', '−'], action: 'transpose' },
  { keys: ['0'], action: 'restart' },
  { keys: ['?'], action: 'help' },
];
