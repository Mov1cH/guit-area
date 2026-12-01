/**
 * Client typé de l'API du moteur (docs/analysis-schema.md § API du moteur).
 * Avec VITE_USE_FIXTURE=1, toutes les requêtes sont servies par src/mocks/fixtureApi.ts.
 * Mode d'analyse : VITE_ANALYSIS_MODE=browser (défaut, tout dans le navigateur, src/lib/localApi.ts)
 * ou `server` (moteur Python, API HTTP ci-dessous).
 */
import {
  songHash,
  type AnalysisDocument,
  type CreateJobResponse,
  type Job,
  type SongSummary,
} from './analysis';
import { fixtureApi } from '@/mocks/fixtureApi';
import { localApi } from './localApi';
import { ApiError, errorCodeFromStatus, validateAudioFile, type Api } from './apiCore';

export const USE_FIXTURE = import.meta.env.VITE_USE_FIXTURE === '1';
export type AnalysisMode = 'browser' | 'server';
export const ANALYSIS_MODE: AnalysisMode = import.meta.env.VITE_ANALYSIS_MODE === 'server' ? 'server' : 'browser';
export * from './apiCore';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError('network');
  }
  if (!res.ok) {
    let detail: string | undefined;
    let code: string | undefined;
    try {
      const body = await res.json();
      detail = typeof body?.detail === 'string' ? body.detail : JSON.stringify(body?.detail ?? body);
      code = typeof body?.code === 'string' ? body.code : undefined;
    } catch {
      /* corps vide */
    }
    throw new ApiError(errorCodeFromStatus(res.status, detail, code), res.status, detail, code);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const httpApi: Api = {
  async createJob(file, personalUseConfirmed) {
    if (!personalUseConfirmed) throw new ApiError('consent', 400);
    const local = validateAudioFile(file);
    if (local) throw new ApiError(local);
    const form = new FormData();
    form.append('file', file);
    form.append('personalUseConfirmed', 'true');
    return request<CreateJobResponse>('/api/jobs', { method: 'POST', body: form });
  },
  getJob: (id) => request<Job>(`/api/jobs/${encodeURIComponent(id)}`),
  cancelJob: (id) => request<void>(`/api/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  listSongs: () => request<SongSummary[]>('/api/songs'),
  getSong: (id) => request<AnalysisDocument>(`/api/songs/${encodeURIComponent(songHash(id))}`),
  patchChord: (id, patch) =>
    request<AnalysisDocument>(`/api/songs/${encodeURIComponent(songHash(id))}/chords`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  deleteSong: (id) => request<void>(`/api/songs/${encodeURIComponent(songHash(id))}`, { method: 'DELETE' }),
  stemUrl: (id, name) => `/api/songs/${encodeURIComponent(songHash(id))}/stems/${name}`,
};

export const api: Api = USE_FIXTURE ? fixtureApi : ANALYSIS_MODE === 'server' ? httpApi : localApi;
