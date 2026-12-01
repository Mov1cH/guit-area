/**
 * Lecteur YouTube officiel (API IFrame). C'est la seule voie par laquelle Guit Area lit une vidéo :
 * aucun flux n'est téléchargé, la vidéo reste visible et lue par YouTube.
 * Les pages qui l'utilisent sont servies sans isolation cross-origin (voir vercel.json).
 */

export const YT_STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

export interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(sec: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  setPlaybackRate(rate: number): void;
  getPlaybackRate(): number;
  getAvailablePlaybackRates(): number[];
  mute(): void;
  unMute(): void;
  getVideoData?(): { title?: string; author?: string; video_id?: string };
  destroy(): void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayer }) => void;
        onStateChange?: (e: { data: number; target: YTPlayer }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;

/** Charge le script officiel https://www.youtube.com/iframe_api une seule fois. */
export function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise<YTNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT) resolve(window.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      apiPromise = null;
      reject(new Error('youtube_api'));
    };
    document.head.appendChild(s);
  });
  return apiPromise;
}

export interface CreatePlayerOptions {
  onState?: (state: number) => void;
  onError?: (code: number) => void;
}

/** Crée le lecteur dans `el` (remplacé par l'iframe) et attend qu'il soit prêt. */
export async function createPlayer(el: HTMLElement, videoId: string, opts: CreatePlayerOptions = {}): Promise<YTPlayer> {
  const YT = await loadYouTubeApi();
  return new Promise<YTPlayer>((resolve, reject) => {
    new YT.Player(el, {
      videoId,
      width: '100%',
      height: '100%',
      playerVars: { playsinline: 1, rel: 0, modestbranding: 1, origin: window.location.origin },
      events: {
        onReady: (e) => resolve(e.target),
        onStateChange: (e) => opts.onState?.(e.data),
        onError: (e) => {
          opts.onError?.(e.data);
          reject(new Error(`youtube_${e.data}`));
        },
      },
    });
  });
}

/** Les pages YouTube ont besoin d'un document sans COEP : on recharge si on y arrive depuis une page isolée. */
export function needsReloadForEmbed(): boolean {
  return typeof window !== 'undefined' && window.crossOriginIsolated === true;
}
