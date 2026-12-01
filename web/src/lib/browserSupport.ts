/**
 * Ce dont l'analyse dans le navigateur a besoin. Sans ces API, on le dit clairement
 * et on garde le morceau de démo accessible.
 */
export interface BrowserSupport {
  ok: boolean;
  /** Noms lisibles des API manquantes. */
  missing: string[];
}

export function browserSupport(): BrowserSupport {
  const w = (typeof window !== 'undefined' ? window : {}) as Record<string, unknown>;
  const checks: [string, boolean][] = [
    ['Web Workers', typeof w.Worker === 'function'],
    ['WebAssembly', typeof w.WebAssembly === 'object'],
    ['Web Audio', typeof (w.AudioContext ?? w.webkitAudioContext) === 'function' && typeof w.OfflineAudioContext === 'function'],
    ['Web Crypto', !!(w.crypto as Crypto | undefined)?.subtle],
    ['IndexedDB', typeof w.indexedDB === 'object' && w.indexedDB !== null],
  ];
  const missing = checks.filter(([, ok]) => !ok).map(([name]) => name);
  return { ok: missing.length === 0, missing };
}
