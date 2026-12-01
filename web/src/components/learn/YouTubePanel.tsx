import { useEffect, useRef, useState } from 'react';
import { CircleExclamationPoint } from 'lucide-react';
import type { AudioEngine } from '@/audio/engine';
import { createPlayer, YT_STATE, type YTPlayer } from '@/lib/youtubePlayer';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

/** Écart toléré (s) entre la grille et la vidéo avant de recaler la vidéo. */
const DRIFT_SEC = 0.35;

interface Props {
  videoId: string;
  engine: AudioEngine;
  rate: number;
  /** YouTube n'a pas cette vitesse : on remonte celle qu'il a vraiment prise. */
  onRateSnapped: (rate: number) => void;
  /** Pistes séparées jouées par la leçon : la vidéo ne sert plus qu'à l'image. */
  muted?: boolean;
  className?: string;
}

/**
 * Source sonore d'une leçon issue d'une vidéo : le lecteur YouTube officiel suit l'horloge de la
 * leçon (lecture, pause, déplacement, boucles, vitesse). Aucun son n'est stocké par Guit Area.
 */
export function YouTubePanel({ videoId, engine, rate, onRateSnapped, muted = false, className }: Props) {
  const { t } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const [player, setPlayer] = useState<YTPlayer | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!host.current) return;
    const el = document.createElement('div');
    host.current.appendChild(el);
    let p: YTPlayer | null = null;
    let cancelled = false;
    createPlayer(el, videoId)
      .then((created) => {
        if (cancelled) return created.destroy();
        p = created;
        setPlayer(created);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      p?.destroy();
    };
  }, [videoId]);

  useEffect(() => {
    if (!player) return;
    if (muted) player.mute();
    else player.unMute();
  }, [player, muted]);

  // Vitesse : YouTube arrondit parfois (paliers de 0,25) ; on aligne alors la leçon sur lui.
  useEffect(() => {
    if (!player) return;
    player.setPlaybackRate(rate);
    const id = setTimeout(() => {
      const actual = player.getPlaybackRate();
      if (actual && Math.abs(actual - rate) > 0.01) onRateSnapped(actual);
    }, 300);
    return () => clearTimeout(id);
  }, [player, rate, onRateSnapped]);

  // Sauts (boucle, clic sur la grille) : on recale tout de suite.
  useEffect(() => {
    if (!player) return;
    let last = engine.clock.position;
    return engine.subscribe((tick) => {
      if (tick.wrapped || Math.abs(tick.position - last) > 0.5) player.seekTo(tick.position, true);
      last = tick.position;
    });
  }, [player, engine]);

  // Lecture, pause et dérive : vérifiés quatre fois par seconde.
  useEffect(() => {
    if (!player) return;
    let lastSeek = 0;
    const id = setInterval(() => {
      const clock = engine.clock;
      const pos = clock.position;
      const shouldPlay = clock.playing && clock.startsIn === 0;
      const state = player.getPlayerState();
      const now = Date.now();
      if (shouldPlay) {
        if (state !== YT_STATE.PLAYING && state !== YT_STATE.BUFFERING) {
          player.seekTo(pos, true);
          player.playVideo();
          lastSeek = now;
        } else if (Math.abs(player.getCurrentTime() - pos) > DRIFT_SEC && now - lastSeek > 1000) {
          player.seekTo(pos, true);
          lastSeek = now;
        }
      } else {
        if (state === YT_STATE.PLAYING || state === YT_STATE.BUFFERING) player.pauseVideo();
        if (Math.abs(player.getCurrentTime() - pos) > DRIFT_SEC && now - lastSeek > 300) {
          player.seekTo(pos, true);
          lastSeek = now;
        }
      }
    }, 250);
    return () => clearInterval(id);
  }, [player, engine]);

  return (
    <section className={cn('flex flex-col gap-2', className)} aria-labelledby="video-title" data-testid="youtube-panel">
      <h2 id="video-title" className="label-caps text-muted-foreground">
        {t('youtube.videoTitle')}
      </h2>
      <p className="text-xs text-muted-foreground">{t('youtube.videoHint')}</p>
      {failed && (
        <p className="flex items-center gap-2 text-sm text-destructive-text">
          <CircleExclamationPoint className="size-4 shrink-0" aria-hidden />
          {t('youtube.playerError')}
        </p>
      )}
      <div ref={host} className="aspect-video w-full overflow-hidden rounded-md bg-background [&>iframe]:size-full" />
    </section>
  );
}
