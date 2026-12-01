/**
 * Stockage local (IndexedDB) de la version 100 % navigateur : rien ne quitte l'appareil.
 * Magasins : `summaries` (liste « morceaux récents »), `docs` (documents d'analyse),
 * `stems` (pistes en Blob, clé `<hash>/<piste>`), `corrections` (accords corrigés à la main).
 */
import type { AnalysisDocument, ChordPatch, SongSummary, StemName } from './analysis';

const DB_NAME = 'guitarea';
const DB_VERSION = 1;
const STORES = ['summaries', 'docs', 'stems', 'corrections'] as const;
type StoreName = (typeof STORES)[number];

export interface Correction extends ChordPatch {
  at: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function storageAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

/** Ferme la base (tests). */
export async function closeDb() {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new DOMException('Transaction annulée', 'AbortError'));
  });
}

function result<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function get<T>(store: StoreName, key: string): Promise<T | undefined> {
  const db = await openDb();
  return result(db.transaction(store).objectStore(store).get(key) as IDBRequest<T | undefined>);
}

/** Vrai si l'erreur est un dépassement du quota de stockage du navigateur. */
export function isQuotaError(e: unknown): boolean {
  return e instanceof DOMException && (e.name === 'QuotaExceededError' || e.code === 22);
}

export async function getDoc(hash: string) {
  return get<AnalysisDocument>('docs', hash);
}

export async function hasSong(hash: string): Promise<boolean> {
  return (await get<SongSummary>('summaries', hash)) !== undefined;
}

export async function listSummaries(): Promise<SongSummary[]> {
  const db = await openDb();
  const all = await result(db.transaction('summaries').objectStore('summaries').getAll() as IDBRequest<SongSummary[]>);
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Enregistre (ou remplace) un document et son entrée dans « morceaux récents ». */
export async function putDoc(hash: string, doc: AnalysisDocument, createdAt?: string) {
  const db = await openDb();
  const prev = await get<SongSummary>('summaries', hash);
  const tx = db.transaction(['docs', 'summaries'], 'readwrite');
  tx.objectStore('docs').put(doc, hash);
  const summary: SongSummary = {
    id: doc.song.id,
    title: doc.song.title,
    durationSec: doc.song.durationSec,
    createdAt: prev?.createdAt ?? createdAt ?? new Date().toISOString(),
  };
  tx.objectStore('summaries').put(summary, hash);
  await done(tx);
}

export async function putStems(hash: string, stems: Partial<Record<StemName, Blob>>) {
  const db = await openDb();
  const tx = db.transaction('stems', 'readwrite');
  for (const [name, blob] of Object.entries(stems)) if (blob) tx.objectStore('stems').put(blob, `${hash}/${name}`);
  await done(tx);
}

export async function getStems(hash: string, names: StemName[]): Promise<Partial<Record<StemName, Blob>>> {
  const out: Partial<Record<StemName, Blob>> = {};
  for (const n of names) {
    const b = await get<Blob>('stems', `${hash}/${n}`);
    if (b) out[n] = b;
  }
  return out;
}

export async function addCorrection(hash: string, patch: ChordPatch) {
  const db = await openDb();
  const list = (await get<Correction[]>('corrections', hash)) ?? [];
  const tx = db.transaction('corrections', 'readwrite');
  tx.objectStore('corrections').put([...list.filter((c) => c.index !== patch.index), { ...patch, at: new Date().toISOString() }], hash);
  await done(tx);
}

export async function getCorrections(hash: string): Promise<Correction[]> {
  return (await get<Correction[]>('corrections', hash)) ?? [];
}

export async function deleteSongData(hash: string) {
  const db = await openDb();
  const tx = db.transaction(STORES, 'readwrite');
  tx.objectStore('summaries').delete(hash);
  tx.objectStore('docs').delete(hash);
  tx.objectStore('corrections').delete(hash);
  tx.objectStore('stems').delete(IDBKeyRange.bound(`${hash}/`, `${hash}/￿`));
  await done(tx);
}

/** Place restante estimée (octets) ; `null` si le navigateur ne sait pas l'estimer. */
export async function freeSpace(): Promise<number | null> {
  try {
    const est = await navigator.storage?.estimate?.();
    if (!est?.quota) return null;
    return est.quota - (est.usage ?? 0);
  } catch {
    return null;
  }
}

/** Demande un stockage persistant (le navigateur ne videra pas la base sous pression), sans insister. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) await navigator.storage.persist?.();
  } catch {
    /* facultatif */
  }
}
