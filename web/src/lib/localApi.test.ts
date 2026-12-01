import 'fake-indexeddb/auto';
import { File as NodeFile } from 'node:buffer';
import { localApi } from './localApi';
import { ApiError } from './apiCore';
import * as store from './localStore';
import type { Job } from './analysis';
import sample from '@/mocks/analysis.sample.json';

// jsdom n'a ni Worker ni Web Audio : le vrai moteur est testé dans web/src/engine. Ici on simule
// runAnalysis (document d'exemple adapté au fichier) et on garde le vrai sha256Hex.
vi.mock('@/engine/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/engine/client')>();
  return {
    ...real,
    runAnalysis: vi.fn(async (file: File, onProgress: (s: string, f: number) => void, signal?: AbortSignal) => {
      const hash = await real.sha256Hex(await file.arrayBuffer());
      for (const step of ['decode', 'tempo', 'key', 'chords'] as const) {
        await new Promise((r) => setTimeout(r, 30));
        if (signal?.aborted) throw new DOMException('Analyse annulée', 'AbortError');
        onProgress(step, 1);
      }
      const doc = structuredClone(sample) as unknown as import('./analysis').AnalysisDocument;
      doc.song = { ...doc.song, id: `sha256:${hash}`, title: file.name.replace(/\.[^.]+$/, '') };
      doc.levels = {} as typeof doc.levels;
      doc.meta = { ...doc.meta, backends: { ...doc.meta.backends, separation: 'none' } };
      return { doc, stems: { other: file } };
    }),
  };
});

let n = 0;
// File de Node (celui de jsdom n'a pas arrayBuffer()), conforme à celui des navigateurs.
const wav = (seed = n++) =>
  new NodeFile([new Uint8Array([82, 73, 70, 70, seed, 1, 2, 3])], `essai-${seed}.wav`, { type: 'audio/wav' }) as unknown as File;

async function waitJob(id: string): Promise<Job> {
  for (let i = 0; i < 200; i++) {
    const j = await localApi.getJob(id);
    if (j.status !== 'running' && j.status !== 'queued') return j;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('job bloqué');
}

beforeAll(() => {
  let i = 0;
  Object.assign(URL, { createObjectURL: () => `blob:test/${i++}`, revokeObjectURL: () => {} });
});

describe('localApi (mode navigateur)', () => {
  it('refuse sans déclaration d’usage personnel ou avec un mauvais format', async () => {
    await expect(localApi.createJob(wav(), false)).rejects.toMatchObject({ code: 'consent' });
    await expect(localApi.createJob(new File(['x'], 'paroles.txt'), true)).rejects.toBeInstanceOf(ApiError);
  });

  it('analyse, enregistre, rouvre, corrige puis supprime un morceau', async () => {
    const file = wav();
    const { jobId, songId } = await localApi.createJob(file, true);
    expect(songId).toMatch(/^sha256:[0-9a-f]{64}$/);
    const job = await waitJob(jobId);
    expect(job.status).toBe('done');
    expect(job.progress).toBe(1);
    expect(job.steps.find((s) => s.name === 'separate')?.status).toBe('skipped');

    const songs = await localApi.listSongs();
    expect(songs.map((s) => s.id)).toContain(songId);

    const doc = await localApi.getSong(songId);
    expect(Object.keys(doc.levels).sort()).toEqual(['advanced', 'beginner', 'easy', 'intermediate']);
    expect(localApi.stemUrl(songId, 'other')).toMatch(/^blob:/);
    expect(localApi.stemUrl(songId, 'vocals')).toBeNull();

    const patched = await localApi.patchChord(songId, { index: 1, symbol: 'Am7' });
    expect(patched.chords[1]).toMatchObject({ symbol: 'Am7', userEdited: true, confidence: 1 });
    expect((await localApi.getSong(songId)).chords[1].symbol).toBe('Am7');
    expect(await store.getCorrections(songId.slice(7))).toMatchObject([{ index: 1, symbol: 'Am7' }]);

    // Même fichier : pas de nouvelle analyse, le résultat est rouvert.
    const again = await localApi.createJob(file, true);
    expect(again.songId).toBe(songId);
    expect((await localApi.getJob(again.jobId)).status).toBe('done');

    await localApi.deleteSong(songId);
    expect((await localApi.listSongs()).map((s) => s.id)).not.toContain(songId);
    await expect(localApi.getSong(songId)).rejects.toMatchObject({ code: 'notFound' });
  });

  it('annule une analyse en cours', async () => {
    const { jobId } = await localApi.createJob(wav(), true);
    await localApi.cancelJob(jobId);
    expect((await waitJob(jobId)).status).toBe('cancelled');
  });

  it('quota dépassé pour les pistes : l’analyse est gardée, l’audio reste lisible pendant la session', async () => {
    const spy = vi.spyOn(store, 'putStems').mockRejectedValueOnce(new DOMException('plein', 'QuotaExceededError'));
    const { jobId, songId } = await localApi.createJob(wav(), true);
    expect((await waitJob(jobId)).status).toBe('done');
    await localApi.getSong(songId);
    expect(localApi.stemUrl(songId, 'other')).toMatch(/^blob:/);
    spy.mockRestore();
  });

  it('quota dépassé pour le document : erreur « quota » lisible', async () => {
    const spy = vi.spyOn(store, 'putDoc').mockRejectedValueOnce(new DOMException('plein', 'QuotaExceededError'));
    const { jobId } = await localApi.createJob(wav(), true);
    const job = await waitJob(jobId);
    expect(job).toMatchObject({ status: 'error', error: 'quota' });
    spy.mockRestore();
  });

  it('le morceau de démo est disponible sans stockage', async () => {
    const doc = await localApi.getSong('demo');
    expect(doc.levels.beginner).toBeDefined();
    expect(localApi.stemUrl('demo', 'other')).toBeNull();
  });
});
