import { chordSearchLinks, parseYouTubeId, videoIdFromSongId, watchUrl, youtubeSongId } from './youtube';
import { validateAudioFile } from './apiCore';

describe('parseYouTubeId', () => {
  const id = 'dQw4w9WgXcQ';
  it.each([
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtube.com/watch?v=${id}&list=PL123&t=42s`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://music.youtube.com/watch?v=${id}&feature=share`,
    `https://youtu.be/${id}?si=abc`,
    `youtu.be/${id}`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/embed/${id}`,
    `https://www.youtube.com/live/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
    `  ${id}  `,
  ])('reconnaît %s', (url) => expect(parseYouTubeId(url)).toBe(id));

  it.each([
    '',
    'bonjour',
    'https://www.youtube.com/playlist?list=PL123',
    'https://www.youtube.com/@chaine',
    `https://evil.example.com/watch?v=${id}`,
    `https://youtube.com.evil.example/watch?v=${id}`,
    'https://www.youtube.com/watch?v=trop-court',
    'https://open.spotify.com/track/abc',
  ])('refuse %s', (url) => expect(parseYouTubeId(url)).toBeNull());
});

describe('identifiants et liens', () => {
  it('fait l’aller-retour vidéo ↔ morceau', () => {
    expect(videoIdFromSongId(youtubeSongId('dQw4w9WgXcQ'))).toBe('dQw4w9WgXcQ');
    expect(videoIdFromSongId('sha256:abc')).toBeNull();
  });
  it('construit les liens sortants', () => {
    expect(watchUrl('dQw4w9WgXcQ', 61.7)).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=61s');
    expect(chordSearchLinks('Oasis Wonderwall')[0].url).toContain('Oasis%20Wonderwall');
  });
});

describe('validateAudioFile', () => {
  it('signale le M4P comme protégé (DRM)', () => {
    expect(validateAudioFile({ name: 'achat-itunes.m4p', size: 1000 })).toBe('drm');
    expect(validateAudioFile({ name: 'morceau.m4a', size: 1000 })).toBeNull();
  });
});
