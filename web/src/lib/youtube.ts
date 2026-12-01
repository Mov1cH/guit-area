/**
 * Liens YouTube : reconnaissance de l'identifiant de vidéo et liens sortants.
 * Aucune requête vers YouTube ici : seul le lecteur officiel (youtubePlayer.ts) parle à YouTube.
 * Voir docs/plan-import-youtube.md.
 */

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtube-nocookie.com', 'youtube-nocookie.com']);

/** Identifiant (11 caractères) d'une vidéo YouTube, ou null si le texte n'est pas un lien de vidéo. */
export function parseYouTubeId(input: string): string | null {
  const text = input.trim();
  if (ID_RE.test(text)) return text;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host === 'youtu.be') id = parts[0] ?? null;
  else if (parts[0] === 'watch') id = url.searchParams.get('v');
  else if (['shorts', 'embed', 'live', 'v', 'e'].includes(parts[0] ?? '')) id = parts[1] ?? null;
  return id && ID_RE.test(id) ? id : null;
}

/** Identifiant de morceau dans Guit Area pour une vidéo écoutée (clé de cache, route /learn/…). */
export function youtubeSongId(videoId: string): string {
  return `youtube-${videoId}`;
}

export function videoIdFromSongId(songId: string): string | null {
  const m = /^youtube-([A-Za-z0-9_-]{11})$/.exec(songId);
  return m ? m[1] : null;
}

export function watchUrl(videoId: string, atSec = 0): string {
  return `https://www.youtube.com/watch?v=${videoId}${atSec > 0 ? `&t=${Math.floor(atSec)}s` : ''}`;
}

export function thumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/** Recherches de grilles publiques : simples liens sortants, aucun contenu n'est récupéré. */
export function chordSearchLinks(query: string): { name: string; url: string }[] {
  const q = encodeURIComponent(query.trim());
  return [
    { name: 'Ultimate Guitar', url: `https://www.ultimate-guitar.com/search.php?search_type=title&value=${q}` },
    { name: 'Boite à chansons', url: `https://www.boiteachansons.net/recherche?q=${q}` },
    { name: 'Songsterr', url: `https://www.songsterr.com/?pattern=${q}` },
  ];
}

/** Fonction activable/désactivable sans redéployer le reste (garde-fou 5 du plan). */
export const YT_CAPTURE_ENABLED = import.meta.env.VITE_FEATURE_YT_CAPTURE !== '0';

/** Capture de l'audio d'un onglet : Chrome et Edge sur ordinateur. */
export function tabCaptureSupported(): boolean {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) return false;
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(ua);
  const chromium = /Chrome\/|Edg\//.test(ua) && !/Firefox\//.test(ua);
  return chromium && !mobile && typeof AudioWorkletNode !== 'undefined';
}
