/**
 * Client typé de l'API du moteur (docs/analysis-schema.md § API du moteur).
 * Avec VITE_USE_FIXTURE=1, toutes les requêtes sont servies par src/mocks/fixtureApi.ts.
 */
import {
  songHash,
  type AnalysisDocument,
  type ChordPatch,
  type CreateJobResponse,
  type Job,
  type SongSummary,
  type StemName,
} from './analysis';
import { fixtureApi } from '@/mocks/fixtureApi';

export const USE_FIXTURE = import.meta.env.VITE_USE_FIXTURE === '1';
export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
export const ACCEPTED_EXTENSIONS = ['mp3', 'wav', 'flac', 'm4a', 'ogg'] as const;
export const ACCEPT_ATTRIBUTE = '.mp3,.wav,.flac,.m4a,.ogg,audio/mpeg,audio/wav,audio/x-wav,audio/flac,audio/mp4,audio/x-m4a,audio/ogg';

/** Clé i18n (errors.*) décrivant l'erreur pour l'utilisateur. */
export type ErrorCode = 'badFormat' | 'tooBig' | 'consent' | 'drm' | 'tooLong' | 'network' | 'notFound' | 'generic';

export class ApiError extends Error {
  constructor(
    public code: ErrorCode,
    public status = 0,
    detail?: string,
    /** Code brut du moteur (`drm`, `too_long`…), si fourni. */
    public engineCode?: string,
  ) {
    super(detail ?? code);
    this.name = 'ApiError';
  }
}

/** Codes d'erreur d'import renvoyés par le moteur (`{ detail, code }`, docs/analysis-schema.md). */
const ENGINE_CODES: Record<string, ErrorCode> = {
  too_large: 'tooBig',
  too_long: 'tooLong',
  drm: 'drm',
  unsupported_format: 'badFormat',
  unreadable: 'badFormat',
  decode_failed: 'badFormat',
};

export function errorCodeFromEngine(code: string | null | undefined): ErrorCode | null {
  return code ? (ENGINE_CODES[code] ?? null) : null;
}

/**
 * Repli quand aucun `code` n'est fourni : le champ `error` d'un job ne contient que le message
 * lisible (FR) du moteur. On reconnaît aussi les codes eux-mêmes s'ils apparaissent dans le texte.
 */
export function errorCodeFromMessage(msg: string | null | undefined): ErrorCode {
  const m = (msg ?? '').toLowerCase();
  const fromCode = Object.keys(ENGINE_CODES).find((c) => m.includes(c));
  if (fromCode) return ENGINE_CODES[fromCode];
  if (/drm|chiffr|protég|protect|encrypt/.test(m)) return 'drm';
  if (/trop long|too long|15 minutes|durée maximale/.test(m)) return 'tooLong';
  if (/volumineux|too large|100 mo/.test(m)) return 'tooBig';
  if (/format|codec|illisible|décodage|unsupported|decode/.test(m)) return 'badFormat';
  if (/usage personnel|personal|consent/.test(m)) return 'consent';
  return 'generic';
}

export function errorCodeFromStatus(status: number, detail?: string, code?: string | null): ErrorCode {
  const known = errorCodeFromEngine(code);
  if (known) return known;
  const fromMsg = errorCodeFromMessage(detail);
  if (status === 400) return fromMsg === 'generic' ? 'consent' : fromMsg;
  if (status === 404) return 'notFound';
  if (status === 413) return fromMsg === 'tooLong' ? 'tooLong' : 'tooBig';
  if (status === 415) return fromMsg === 'generic' ? 'badFormat' : fromMsg;
  return fromMsg;
}

/** Vérification locale avant envoi (format + taille). */
export function validateAudioFile(file: { name: string; size: number }): ErrorCode | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(ext)) return 'badFormat';
  if (file.size > MAX_UPLOAD_BYTES) return 'tooBig';
  return null;
}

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

export interface Api {
  createJob(file: File, personalUseConfirmed: boolean): Promise<CreateJobResponse>;
  getJob(id: string): Promise<Job>;
  cancelJob(id: string): Promise<void>;
  listSongs(): Promise<SongSummary[]>;
  getSong(id: string): Promise<AnalysisDocument>;
  patchChord(id: string, patch: ChordPatch): Promise<AnalysisDocument>;
  deleteSong(id: string): Promise<void>;
  stemUrl(id: string, name: StemName): string | null;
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

export const api: Api = USE_FIXTURE ? fixtureApi : httpApi;
