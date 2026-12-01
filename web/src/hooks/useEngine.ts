import { useCallback, useRef, useSyncExternalStore } from 'react';
import type { AudioEngine } from '@/audio/engine';

/**
 * Lit une valeur dérivée de la position de lecture. Le composant ne se re-rend que
 * lorsque la valeur sélectionnée change (ex. index d'accord), pas à chaque image.
 */
export function usePositionValue<T>(engine: AudioEngine, select: (pos: number) => T, isEqual: (a: T, b: T) => boolean = Object.is): T {
  const cache = useRef<{ v: T } | null>(null);
  const getSnapshot = useCallback(() => {
    const v = select(engine.position);
    if (cache.current && isEqual(cache.current.v, v)) return cache.current.v;
    cache.current = { v };
    return v;
  }, [engine, select, isEqual]);
  const subscribe = useCallback((fn: () => void) => engine.subscribe(fn), [engine]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
