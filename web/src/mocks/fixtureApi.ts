/**
 * API simulée pour VITE_USE_FIXTURE=1 : aucun moteur nécessaire.
 * Les jobs progressent sur ~8 s à travers les 9 étapes ; le morceau renvoyé est la démo.
 */
import { JOB_STEPS, type AnalysisDocument, type Job } from '@/lib/analysis';
import type { Api } from '@/lib/api';
import { shapeForSymbol } from '@/lib/music';
import { createDemoAnalysis, DEMO_SONG_ID } from './demo-analysis';

const JOB_DURATION_MS = 8000;
const jobs = new Map<string, { startedAt: number; cancelled: boolean }>();
let demo: AnalysisDocument | null = null;
const getDemo = () => (demo ??= createDemoAnalysis());

function jobState(id: string): Job {
  const j = jobs.get(id);
  if (!j) throw Object.assign(new Error('notFound'), { code: 'notFound' });
  const p = Math.min(1, (Date.now() - j.startedAt) / JOB_DURATION_MS);
  const per = 1 / JOB_STEPS.length;
  const steps = JOB_STEPS.map((name, i) => {
    const local = Math.max(0, Math.min(1, (p - i * per) / per));
    return { name, status: local >= 1 ? 'done' : local > 0 ? 'running' : 'pending', progress: local };
  });
  const status = j.cancelled ? 'cancelled' : p >= 1 ? 'done' : 'running';
  return {
    id,
    status,
    progress: p,
    etaSec: Math.max(0, Math.round(((1 - p) * JOB_DURATION_MS) / 1000)),
    songId: DEMO_SONG_ID,
    error: null,
    steps,
  };
}

const delay = <T>(v: T, ms = 120) => new Promise<T>((r) => setTimeout(() => r(v), ms));

export const fixtureApi: Api = {
  async createJob(_file, personalUseConfirmed) {
    const { ApiError } = await import('@/lib/api');
    if (!personalUseConfirmed) throw new ApiError('consent', 400);
    const id = `job-${Date.now()}`;
    jobs.set(id, { startedAt: Date.now(), cancelled: false });
    return delay({ jobId: id, songId: DEMO_SONG_ID });
  },
  async getJob(id) {
    return delay(jobState(id), 30);
  },
  async cancelJob(id) {
    const j = jobs.get(id);
    if (j) j.cancelled = true;
    return delay(undefined);
  },
  async listSongs() {
    const d = getDemo();
    return delay([{ id: DEMO_SONG_ID, title: d.song.title, durationSec: d.song.durationSec, createdAt: '2026-11-30T10:00:00Z' }]);
  },
  async getSong() {
    return delay(structuredClone(getDemo()));
  },
  async patchChord(_id, { index, symbol }) {
    const d = getDemo();
    const c = d.chords[index];
    if (c) {
      c.symbol = symbol;
      c.userEdited = true;
      c.confidence = 1;
      for (const level of Object.values(d.levels)) {
        const lc = level?.chords.find((x) => Math.abs(x.start - c.start) < 1e-3);
        if (lc) Object.assign(lc, { symbol, soundingSymbol: symbol, sourceSymbol: symbol, shape: shapeForSymbol(symbol) ?? lc.shape });
      }
    }
    return delay(structuredClone(d));
  },
  async deleteSong() {
    return delay(undefined);
  },
  stemUrl() {
    return null; // démo sans fichiers audio
  },
};
