/**
 * Modèle de séparation en Cache Storage. Aucun téléchargement implicite : seul `downloadModel`,
 * appelé après le consentement explicite de l'utilisateur (taille affichée), touche au réseau.
 */
export const MODEL_CACHE = 'guitarea-models-v1';

function caches_(): CacheStorage | null {
  return typeof caches === 'undefined' ? null : caches;
}

export async function isModelCached(url: string): Promise<boolean> {
  const store = caches_();
  if (!store) return false;
  return (await (await store.open(MODEL_CACHE)).match(url)) !== undefined;
}

/** Octets du modèle s'il est en cache, sinon null (jamais de réseau). */
export async function loadCachedModel(url: string): Promise<ArrayBuffer | null> {
  const store = caches_();
  if (!store) return null;
  const res = await (await store.open(MODEL_CACHE)).match(url);
  return res ? res.arrayBuffer() : null;
}

export async function deleteCachedModel(url: string): Promise<boolean> {
  const store = caches_();
  return store ? (await store.open(MODEL_CACHE)).delete(url) : false;
}

/**
 * Taille annoncée par l'hôte (requête HEAD). À n'appeler que si la taille n'est pas configurée
 * et que l'utilisateur a ouvert la proposition de séparation.
 */
export async function fetchModelSize(url: string, signal?: AbortSignal): Promise<number | null> {
  const res = await fetch(url, { method: 'HEAD', mode: 'cors', signal });
  const n = Number(res.headers.get('content-length'));
  return res.ok && n > 0 ? n : null;
}

/** Télécharge le modèle (après consentement) et le range dans Cache Storage. */
export async function downloadModel(
  url: string,
  onProgress: (loaded: number, total: number | null) => void = () => {},
  signal?: AbortSignal,
): Promise<void> {
  const store = caches_();
  if (!store) throw new Error('Cache Storage indisponible dans ce navigateur');
  const res = await fetch(url, { mode: 'cors', signal });
  if (!res.ok || !res.body) throw new Error(`Téléchargement du modèle impossible (HTTP ${res.status})`);
  const total = Number(res.headers.get('content-length')) || null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress(loaded, total);
  }
  const blob = new Blob(chunks as BlobPart[], { type: 'application/octet-stream' });
  await (await store.open(MODEL_CACHE)).put(url, new Response(blob, { headers: { 'content-length': String(loaded) } }));
}
