import { isTypingTarget, shortcutFor } from './shortcuts';

const el = (tag: string, attrs: Record<string, string> = {}) => {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  return e;
};

describe('shortcutFor', () => {
  it('espace = lecture/pause', () => {
    expect(shortcutFor({ key: ' ', code: 'Space' })).toEqual({ type: 'togglePlay' });
  });
  it('flèches = déplacement et vitesse', () => {
    expect(shortcutFor({ key: 'ArrowLeft' })).toEqual({ type: 'seekBy', seconds: -5 });
    expect(shortcutFor({ key: 'ArrowRight', shiftKey: true })).toEqual({ type: 'seekBy', seconds: 1 });
    expect(shortcutFor({ key: 'ArrowUp' })).toEqual({ type: 'speedBy', delta: 0.05 });
    expect(shortcutFor({ key: 'ArrowDown' })).toEqual({ type: 'speedBy', delta: -0.05 });
  });
  it('L boucle, M métronome, 1-4 niveaux, +/- transposition', () => {
    expect(shortcutFor({ key: 'l' })).toEqual({ type: 'loop' });
    expect(shortcutFor({ key: 'L' })).toEqual({ type: 'loop' });
    expect(shortcutFor({ key: 'm' })).toEqual({ type: 'metronome' });
    expect(shortcutFor({ key: '1' })).toEqual({ type: 'level', level: 'beginner' });
    expect(shortcutFor({ key: '4' })).toEqual({ type: 'level', level: 'advanced' });
    expect(shortcutFor({ key: '5' })).toBeNull();
    expect(shortcutFor({ key: '+' })).toEqual({ type: 'transposeBy', delta: 1 });
    expect(shortcutFor({ key: '-' })).toEqual({ type: 'transposeBy', delta: -1 });
    expect(shortcutFor({ key: '?' })).toEqual({ type: 'help' });
  });
  it('ignore les combinaisons système et la saisie de texte', () => {
    expect(shortcutFor({ key: 'l', ctrlKey: true })).toBeNull();
    expect(shortcutFor({ key: ' ', target: el('input', { type: 'text' }) })).toBeNull();
    expect(shortcutFor({ key: '1', target: el('textarea') })).toBeNull();
  });
  it('laisse les flèches aux curseurs et onglets', () => {
    expect(shortcutFor({ key: 'ArrowLeft', target: el('span', { role: 'slider' }) })).toBeNull();
    expect(shortcutFor({ key: ' ', target: el('span', { role: 'slider' }) })).toEqual({ type: 'togglePlay' });
  });
  it('isTypingTarget : case à cocher ≠ saisie', () => {
    expect(isTypingTarget(el('input', { type: 'checkbox' }))).toBe(false);
    expect(isTypingTarget(el('input'))).toBe(true);
  });
});
