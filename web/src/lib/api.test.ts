import { ApiError, errorCodeFromEngine, errorCodeFromMessage, errorCodeFromStatus, httpApi, validateAudioFile } from './api';

describe('validation et erreurs', () => {
  it('formats et taille', () => {
    expect(validateAudioFile({ name: 'a.MP3', size: 10 })).toBeNull();
    expect(validateAudioFile({ name: 'a.ogg', size: 10 })).toBeNull();
    expect(validateAudioFile({ name: 'a.aac', size: 10 })).toBe('badFormat');
    expect(validateAudioFile({ name: 'a.flac', size: 101 * 1024 * 1024 })).toBe('tooBig');
  });
  it('codes HTTP du contrat', () => {
    expect(errorCodeFromStatus(400)).toBe('consent');
    expect(errorCodeFromStatus(413)).toBe('tooBig');
    expect(errorCodeFromStatus(415)).toBe('badFormat');
    expect(errorCodeFromStatus(415, 'DRM protected file')).toBe('drm');
    expect(errorCodeFromStatus(404)).toBe('notFound');
  });
  it('codes d’erreur du moteur (prioritaires sur le statut)', () => {
    expect(errorCodeFromEngine('drm')).toBe('drm');
    expect(errorCodeFromEngine('too_long')).toBe('tooLong');
    expect(errorCodeFromEngine('too_large')).toBe('tooBig');
    expect(errorCodeFromEngine('unsupported_format')).toBe('badFormat');
    expect(errorCodeFromEngine('decode_failed')).toBe('badFormat');
    expect(errorCodeFromEngine('autre')).toBeNull();
    expect(errorCodeFromStatus(413, 'Morceau trop long (15 minutes maximum).', 'too_long')).toBe('tooLong');
    expect(errorCodeFromStatus(413, 'x')).toBe('tooBig');
    expect(errorCodeFromStatus(415, 'Fichier protégé par DRM : import impossible.', 'drm')).toBe('drm');
  });
  it('messages d’erreur de job (FR du moteur)', () => {
    expect(errorCodeFromMessage('Fichier protégé par DRM : import impossible.')).toBe('drm');
    expect(errorCodeFromMessage('Morceau trop long (15 minutes maximum).')).toBe('tooLong');
    expect(errorCodeFromMessage('Codec audio non pris en charge (wma).')).toBe('badFormat');
  });
  it('messages d’erreur de job', () => {
    expect(errorCodeFromMessage('drm_protected')).toBe('drm');
    expect(errorCodeFromMessage('too_long: duration 1200s')).toBe('tooLong');
    expect(errorCodeFromMessage(null)).toBe('generic');
  });
});

describe('httpApi', () => {
  afterEach(() => vi.restoreAllMocks());

  it('refuse d’envoyer sans déclaration d’usage personnel', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    await expect(httpApi.createJob(new File(['x'], 'a.mp3'), false)).rejects.toMatchObject({ code: 'consent' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('envoie le fichier et la case cochée en multipart', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ jobId: 'j1', songId: 'abc' }), { status: 200 }));
    const res = await httpApi.createJob(new File(['x'], 'a.mp3'), true);
    expect(res.jobId).toBe('j1');
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe('/api/jobs');
    const body = init?.body as FormData;
    expect(body.get('personalUseConfirmed')).toBe('true');
    expect((body.get('file') as File).name).toBe('a.mp3');
  });

  it('traduit un 415 DRM', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ detail: 'DRM' }), { status: 415 }));
    await expect(httpApi.createJob(new File(['x'], 'a.m4a'), true)).rejects.toEqual(expect.any(ApiError));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ detail: 'Flux chiffré', code: 'drm' }), { status: 415 }));
    await expect(httpApi.createJob(new File(['x'], 'a.m4a'), true)).rejects.toMatchObject({ code: 'drm', status: 415, engineCode: 'drm' });
  });

  it('PATCH d’accord sur le hash', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    await httpApi.patchChord('sha256:abc', { index: 2, symbol: 'Em' });
    expect(spy.mock.calls[0][0]).toBe('/api/songs/abc/chords');
    expect(spy.mock.calls[0][1]).toMatchObject({ method: 'PATCH', body: JSON.stringify({ index: 2, symbol: 'Em' }) });
  });
});
