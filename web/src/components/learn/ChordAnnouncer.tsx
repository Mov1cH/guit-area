import { useCallback } from 'react';
import type { AudioEngine } from '@/audio/engine';
import { usePositionValue } from '@/hooks/useEngine';
import { indexAt } from '@/lib/timeline';
import type { ViewChord } from '@/lib/view';
import { useI18n } from '@/i18n';

/** Région aria-live (désactivable) qui annonce l'accord en cours aux lecteurs d'écran. */
export function ChordAnnouncer({ engine, chords, enabled }: { engine: AudioEngine; chords: ViewChord[]; enabled: boolean }) {
  const { t } = useI18n();
  const sel = useCallback((p: number) => indexAt(chords, p), [chords]);
  const i = usePositionValue(engine, sel);
  const c = i >= 0 ? chords[i] : null;
  return (
    <div role="status" aria-live={enabled ? 'polite' : 'off'} aria-atomic="true" className="sr-only">
      {enabled && c ? t('learn.announceLabel', { chord: c.symbol === 'N' ? t('learn.noChord') : c.symbol }) : ''}
    </div>
  );
}
