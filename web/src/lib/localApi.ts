/**
 * API 100 % navigateur (VITE_ANALYSIS_MODE=browser, par défaut) : même interface que le client HTTP.
 * Analyse : runAnalysis (Web Worker, web/src/engine) puis buildLevels (web/src/levels).
 * Stockage : IndexedDB (localStore.ts). Pistes lues via URL.createObjectURL. Aucun envoi réseau.
 */
import { analyzePcm, runAnalysis, sha256Hex } from '@/engine/client';
import { buildLevels } from '@/levels';
import { createDemoAnalysis, DEMO_SONG_ID } from '@/mocks/demo-analysis';
import { JOB_STEPS, songHash, type AnalysisDocument, type Job, type JobStepName, type StemName } from './analysis';
import { ApiError, errorCodeFromEngine, validateAudioFile, type Api, type CreateJobOptions } from './apiCore';
import * as store from './localStore';
import { youtubeSongId } from './youtube';

/** Poids de chaque étape dans la progression totale (la séparation domine quand elle est demandée). */
const WEIGHTS: Record<JobStepName, number> = {
  decode: 0.06,
  separate: 0.4,
  tempo: 0.1,
  key: 0.04,
  chords: 0.18,
  rhythm: 0.08,
  arpeggios: 0.06,
  levels: 0.04,
  encode: 0.04,
};

interface LocalJob {
  job: Job;
  controller: AbortController;
  startedAt: number;
  separate: boolean;
}

const jobs = new Map<string, LocalJob>();
/** URL d'objet des pistes, par hash : créées à la lecture d'un morceau, révoquées à sa suppression. */
const stemUrls = new Map<string, Partial<Record<StemName, string>>>();
/** Pistes gardées seulement pour la session (quota insuffisant pour les enregistrer). */
const sessionStems = new Map<string, Partial<Record<StemName, Blob>>>();

let demoDoc: AnalysisDocument | null = null;
const demo = () => (demoDoc ??= createDemoAnalysis());

function activeSteps(separate: boolean): JobStepName[] {
  return JOB_STEPS.filter((s) => separate || s !== 'separate');
}

function setStep(lj: LocalJob, step: JobStepName, fraction: number) {
  const { job } = lj;
  const order = activeSteps(lj.separate);
  const idx = order.indexOf(step);
  job.steps = job.steps.map((s) => {
    const i = order.indexOf(s.name as JobStepName);
    if (i < 0) return { ...s, status: 'skipped', progress: 0 };
    if (i < idx) return { ...s, status: 'done', progress: 1 };
    if (i === idx) return { ...s, status: fraction >= 1 ? 'done' : 'running', progress: fraction };
    return s;
  });
  const total = order.reduce((a, s) => a + WEIGHTS[s], 0);
  const doneWeight = job.steps.reduce((a, s) => (order.includes(s.name as JobStepName) ? a + WEIGHTS[s.name as JobStepName] * s.progress : a), 0);
  job.progress = Math.min(1, doneWeight / total);
  const elapsed = (Date.now() - lj.startedAt) / 1000;
  job.etaSec = job.progress > 0.05 && job.progress < 1 ? Math.round((elapsed * (1 - job.progress)) / job.progress) : null;
}

/** Code d'erreur lisible par errorCodeFromMessage (AnalysisPage) à partir d'une exception. */
function errorText(e: unknown): string {
  if (store.isQuotaError(e)) return 'quota';
  const code = (e as { code?: unknown })?.code;
  if (typeof code === 'string' && (errorCodeFromEngine(code) || code === 'quota' || code === 'unsupported')) return code;
  if (e instanceof DOMException && (e.name === 'EncodingError' || e.name === 'NotSupportedError')) return 'decode_failed';
  return e instanceof Error ? e.message : String(e);
}

async function saveResult(hash: string, doc: AnalysisDocument, stems: Partial<Record<StemName, Blob>>) {
  await store.requestPersistence();
  await store.putDoc(hash, doc); // petit : si même ça échoue, l'erreur « quota » remonte au job
  const size = Object.values(stems).reduce((a, b) => a + (b?.size ?? 0), 0);
  const free = await store.freeSpace();
  if (free !== null && size > free * 0.9) {
    sessionStems.set(hash, stems);
    return;
  }
  try {
    await store.putStems(hash, stems);
  } catch (e) {
    if (!store.isQuotaError(e)) throw e;
    sessionStems.set(hash, stems); // l'analyse est gardée ; l'audio reste disponible pour cette session
  }
}

async function analyze(lj: LocalJob, file: File, hash: string) {
  const { job, controller } = lj;
  try {
    job.status = 'running';
    const { doc, stems } = await runAnalysis(file, (step, f) => setStep(lj, step, f), controller.signal, { separate: lj.separate });
    if (controller.signal.aborted) return;
    setStep(lj, 'levels', 0);
    doc.levels = buildLevels(doc);
    setStep(lj, 'encode', 0);
    await saveResult(hash, doc, stems);
    setStep(lj, 'encode', 1);
    job.status = 'done';
    job.progress = 1;
    job.etaSec = 0;
  } catch (e) {
    if (controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) {
      job.status = 'cancelled';
      return;
    }
    job.status = 'error';
    job.error = errorText(e);
    job.steps = job.steps.map((s) => (s.status === 'running' ? { ...s, status: 'error' } : s));
  }
}

async function loadDoc(id: string): Promise<AnalysisDocument> {
  const hash = songHash(id);
  if (hash === DEMO_SONG_ID) return structuredClone(demo());
  const doc = await store.getDoc(hash);
  if (!doc) throw new ApiError('notFound', 404);
  if (!Object.keys(doc.levels ?? {}).length) doc.levels = buildLevels(doc);
  return doc;
}

export interface CaptureJobInput {
  videoId: string;
  title: string;
  channel?: string;
  /** Son capté pendant la lecture, en mémoire seulement : transféré au worker, jamais enregistré. */
  pcm: { channels: Float32Array[]; sampleRate: number };
}

/**
 * Analyse d'une vidéo écoutée dans le lecteur YouTube (mode navigateur uniquement).
 * Pas de séparation, aucune piste gardée : seul le document d'analyse est enregistré.
 */
export async function createCaptureJob(input: CaptureJobInput, personalUseConfirmed: boolean, options?: { separate?: boolean }) {
  if (!personalUseConfirmed) throw new ApiError('consent', 400);
  if (!store.storageAvailable()) throw new ApiError('unsupported');
  const songId = youtubeSongId(input.videoId);
  const id = `yt-${input.videoId}-${Date.now()}`;
  const job: Job = {
    id,
    status: 'running',
    progress: 0,
    etaSec: null,
    songId,
    error: null,
    steps: JOB_STEPS.map((name) => ({ name, status: 'pending', progress: 0 })),
  };
  const separate = !!options?.separate;
  const lj: LocalJob = { job, controller: new AbortController(), startedAt: Date.now(), separate };
  jobs.set(id, lj);
  void (async () => {
    try {
      const { doc, stems } = await analyzePcm(input.pcm, input.title, songId, (step, f) => setStep(lj, step, f), lj.controller.signal, { separate });
      if (lj.controller.signal.aborted) return;
      doc.song = { ...doc.song, id: songId, title: input.title };
      // Pistes séparées gardées dans ce navigateur seulement (usage personnel) ; sinon le son vient du lecteur.
      const separated = doc.meta.backends.separation !== 'none';
      if (!separated) doc.stems = [];
      doc.source = { kind: 'youtube-tab', videoId: input.videoId, channel: input.channel, capturedAt: new Date().toISOString() };
      setStep(lj, 'levels', 0);
      doc.levels = buildLevels(doc);
      setStep(lj, 'encode', 0);
      if (separated) await saveResult(songHash(songId), doc, stems);
      else {
        await store.requestPersistence();
        await store.putDoc(songId, doc);
      }
      setStep(lj, 'encode', 1);
      job.status = 'done';
      job.progress = 1;
      job.etaSec = 0;
    } catch (e) {
      if (lj.controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) {
        job.status = 'cancelled';
        return;
      }
      job.status = 'error';
      job.error = errorText(e);
      job.steps = job.steps.map((s) => (s.status === 'running' ? { ...s, status: 'error' } : s));
    }
  })();
  return { jobId: id, songId };
}

export const localApi: Api = {
  async createJob(file, personalUseConfirmed, options?: CreateJobOptions) {
    if (!personalUseConfirmed) throw new ApiError('consent', 400);
    const local = validateAudioFile(file);
    if (local) throw new ApiError(local);
    if (!store.storageAvailable()) throw new ApiError('unsupported');
    const hash = await sha256Hex(await file.arrayBuffer());
    const songId = `sha256:${hash}`;
    const id = `local-${hash.slice(0, 12)}-${Date.now()}`;
    const separate = !!options?.separate;
    const job: Job = {
      id,
      status: 'queued',
      progress: 0,
      etaSec: null,
      songId,
      error: null,
      steps: JOB_STEPS.map((name) => ({ name, status: 'pending', progress: 0 })),
    };
    const lj: LocalJob = { job, controller: new AbortController(), startedAt: Date.now(), separate };
    jobs.set(id, lj);
    if (await store.hasSong(hash)) {
      // Même fichier déjà analysé : on rouvre le résultat (idempotent, comme le moteur).
      job.status = 'done';
      job.progress = 1;
      job.etaSec = 0;
      job.steps = job.steps.map((s) => ({ ...s, status: 'done', progress: 1 }));
    } else {
      void analyze(lj, file, hash);
    }
    return { jobId: id, songId };
  },
  async getJob(id) {
    const lj = jobs.get(id);
    if (!lj) throw new ApiError('notFound', 404);
    return structuredClone(lj.job);
  },
  async cancelJob(id) {
    const lj = jobs.get(id);
    if (!lj) return;
    lj.controller.abort();
    if (lj.job.status === 'running' || lj.job.status === 'queued') lj.job.status = 'cancelled';
  },
  async listSongs() {
    if (!store.storageAvailable()) return [];
    return store.listSummaries();
  },
  async getSong(id) {
    const doc = await loadDoc(id);
    const hash = songHash(id);
    if (hash !== DEMO_SONG_ID && !stemUrls.has(hash)) {
      const names = doc.stems.map((s) => s.name);
      const blobs = { ...(await store.getStems(hash, names)), ...sessionStems.get(hash) };
      stemUrls.set(
        hash,
        Object.fromEntries(Object.entries(blobs).map(([n, b]) => [n, URL.createObjectURL(b as Blob)])) as Partial<Record<StemName, string>>,
      );
    }
    return doc;
  },
  async patchChord(id, { index, symbol }) {
    const hash = songHash(id);
    const doc = await loadDoc(id);
    const c = doc.chords[index];
    if (!c) throw new ApiError('notFound', 404);
    doc.chords[index] = { ...c, symbol, userEdited: true, confidence: 1 };
    doc.levels = buildLevels(doc);
    if (hash === DEMO_SONG_ID) {
      demoDoc = doc;
      return structuredClone(doc);
    }
    await store.putDoc(hash, doc);
    await store.addCorrection(hash, { index, symbol });
    return doc;
  },
  async deleteSong(id) {
    const hash = songHash(id);
    for (const url of Object.values(stemUrls.get(hash) ?? {})) if (url) URL.revokeObjectURL(url);
    stemUrls.delete(hash);
    sessionStems.delete(hash);
    await store.deleteSongData(hash);
  },
  stemUrl(id, name) {
    return stemUrls.get(songHash(id))?.[name] ?? null;
  },
};
