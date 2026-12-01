import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, CircleExclamationPoint, ExternalLink, FileAudio, LoaderCircle, Lock, MonitorX, Square } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { CaptureBuffer, CaptureError, MAX_CAPTURE_SEC, startTabCapture, type CaptureErrorCode } from '@/engine/capture';
import { createCaptureJob } from '@/lib/localApi';
import { isModelCached } from '@/engine/separation/cache';
import { separationConfig } from '@/engine/separation/config';
import * as store from '@/lib/localStore';
import { formatTime } from '@/lib/transport';
import { chordSearchLinks, parseYouTubeId, tabCaptureSupported, watchUrl, youtubeSongId, YT_CAPTURE_ENABLED } from '@/lib/youtube';
import { createPlayer, needsReloadForEmbed, YT_STATE, type YTPlayer } from '@/lib/youtubePlayer';
import { useI18n } from '@/i18n';

/** Écoute minimale avant de pouvoir relever les accords (s). */
const MIN_LISTEN_SEC = 30;

type Phase = 'idle' | 'starting' | 'listening' | 'stopped' | 'sending';
type PageError = CaptureErrorCode | 'player' | 'api' | 'tooLong' | 'consent' | 'generic';

export function YouTubePage() {
  const { videoId: raw = '' } = useParams();
  const videoId = parseYouTubeId(raw);
  const { t } = useI18n();
  const navigate = useNavigate();
  const consentId = useId();

  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const capture = useRef<{ buffer: CaptureBuffer; stop: () => void } | null>(null);
  const [ready, setReady] = useState(false);
  const [meta, setMeta] = useState<{ title: string; channel: string; duration: number }>({ title: '', channel: '', duration: 0 });
  const [playerState, setPlayerState] = useState<number>(YT_STATE.UNSTARTED);
  const [phase, setPhase] = useState<Phase>('idle');
  const [consent, setConsent] = useState(false);
  // Séparation des pistes si le modèle est déjà dans ce navigateur (téléchargé depuis l'accueil).
  const [separate, setSeparate] = useState(false);
  useEffect(() => {
    const url = separationConfig().modelUrl;
    if (url) void isModelCached(url).then(setSeparate, () => setSeparate(false));
  }, []);
  const [error, setError] = useState<PageError | null>(null);
  const [coveredSec, setCoveredSec] = useState(0);
  const [known, setKnown] = useState(false);
  const canCapture = YT_CAPTURE_ENABLED && tabCaptureSupported();

  // Le lecteur intégré est bloqué dans un document isolé (COEP) : rechargement complet, une fois.
  const reloading = needsReloadForEmbed();
  useEffect(() => {
    if (reloading) window.location.reload();
  }, [reloading]);

  useEffect(() => {
    if (!videoId) return;
    store
      .hasSong(youtubeSongId(videoId))
      .then(setKnown)
      .catch(() => setKnown(false));
  }, [videoId]);

  useEffect(() => {
    if (!videoId || reloading || !host.current) return;
    const el = document.createElement('div');
    host.current.appendChild(el);
    let cancelled = false;
    createPlayer(el, videoId, {
      onState: (s) => setPlayerState(s),
    })
      .then((p) => {
        if (cancelled) return p.destroy();
        player.current = p;
        const data = p.getVideoData?.() ?? {};
        setMeta({ title: data.title || videoId, channel: data.author || '', duration: p.getDuration() });
        setReady(true);
      })
      .catch((e: Error) => !cancelled && setError(e.message === 'youtube_api' ? 'api' : 'player'));
    return () => {
      cancelled = true;
      capture.current?.stop();
      player.current?.destroy();
      player.current = null;
    };
  }, [videoId, reloading]);

  const finish = useCallback(async () => {
    const c = capture.current;
    if (!c || !videoId) return;
    c.stop();
    capture.current = null;
    setPhase('sending');
    player.current?.pauseVideo();
    try {
      const { jobId } = await createCaptureJob(
        { videoId, title: meta.title || videoId, channel: meta.channel, pcm: { channels: [c.buffer.data], sampleRate: c.buffer.sampleRate } },
        consent,
        { separate },
      );
      navigate(`/analysis/${encodeURIComponent(jobId)}`);
    } catch {
      setError('generic');
      setPhase('idle');
    }
  }, [videoId, meta, consent, separate, navigate]);

  // Fin de la vidéo : on relève les accords si l'essentiel a été écouté.
  useEffect(() => {
    if (phase === 'listening' && playerState === YT_STATE.ENDED) {
      if ((capture.current?.buffer.coverage ?? 0) >= 0.5) void finish();
      else setPhase('stopped');
    }
  }, [phase, playerState, finish]);

  const start = async () => {
    const p = player.current;
    if (!p) return;
    if (!consent) return setError('consent');
    const duration = p.getDuration() || meta.duration;
    if (duration > MAX_CAPTURE_SEC) return setError('tooLong');
    setError(null);
    setPhase('starting');
    // Lancé dans le geste de l'utilisateur (lecture automatique), puis recalé au début une fois la capture prête.
    p.setPlaybackRate(1);
    p.seekTo(0, true);
    p.playVideo();
    try {
      capture.current = await startTabCapture((sr) => new CaptureBuffer(duration, sr), {
        read: () => {
          const pl = player.current;
          if (!pl) return { time: 0, playing: false };
          return { time: pl.getCurrentTime(), playing: pl.getPlayerState() === YT_STATE.PLAYING && pl.getPlaybackRate() === 1 };
        },
        onEnded: () => {
          setPhase((ph) => (ph === 'listening' ? 'stopped' : ph));
        },
        onChunk: () => setCoveredSec(Math.round(capture.current?.buffer.coveredSec ?? 0)),
      });
      p.seekTo(0, true);
      p.playVideo();
      setCoveredSec(0);
      setPhase('listening');
    } catch (e) {
      p.pauseVideo();
      setError(e instanceof CaptureError ? e.code : 'generic');
      setPhase('idle');
    }
  };

  const cancel = () => {
    capture.current?.stop();
    capture.current = null;
    player.current?.pauseVideo();
    setPhase('idle');
    setCoveredSec(0);
  };

  if (!videoId) {
    return (
      <main id="main" className="mx-auto w-full max-w-content flex-1 px-4 py-10 lg:px-6">
        <Alert variant="destructive">
          <CircleExclamationPoint aria-hidden />
          <AlertDescription>{t('youtube.invalid')}</AlertDescription>
        </Alert>
      </main>
    );
  }

  const duration = meta.duration || 0;
  const pct = duration ? Math.min(100, (coveredSec / duration) * 100) : 0;
  const busy = phase === 'starting' || phase === 'listening' || phase === 'sending';
  const query = [meta.channel, meta.title].filter(Boolean).join(' ').replace(/\(.*?\)|\[.*?\]/g, '').trim();
  const errorText = error ? (error === 'player' || error === 'api' ? t(`youtube.${error === 'player' ? 'playerError' : 'apiError'}`) : error === 'consent' ? t('errors.consent') : error === 'generic' ? t('errors.generic') : t(`youtube.${error}`)) : null;

  return (
    <main id="main" data-testid="youtube-screen" className="mx-auto w-full max-w-content flex-1 px-4 lg:px-6">
      <div className="grid gap-8 py-8 lg:grid-cols-12 lg:gap-12 lg:py-12">
        <section className="flex min-w-0 flex-col gap-4 lg:col-span-7" aria-labelledby="yt-title">
          <p className="label-caps text-primary-text">{t('youtube.eyebrow')}</p>
          <div className="flex flex-col gap-1">
            <h1 id="yt-title" className="font-display text-h2 font-semibold md:text-h1">
              {meta.title || (error ? videoId : t('youtube.loading'))}
            </h1>
            {meta.channel && <p className="text-muted-foreground">{meta.channel}</p>}
          </div>
          <div ref={host} data-testid="youtube-player" className="aspect-video w-full overflow-hidden rounded-md bg-card [&>iframe]:size-full" />

          <div className="flex flex-col gap-3 border-t pt-4">
            <h2 className="label-caps text-muted-foreground">{t('youtube.chordsElsewhere')}</h2>
            <ul className="flex flex-wrap gap-x-6 gap-y-1">
              {chordSearchLinks(query || videoId).map((l) => (
                <li key={l.name}>
                  <Button asChild variant="link" className="min-h-touch px-0">
                    <a href={l.url} target="_blank" rel="noopener noreferrer">
                      {l.name}
                      <ExternalLink aria-hidden />
                    </a>
                  </Button>
                </li>
              ))}
              <li>
                <Button asChild variant="link" className="min-h-touch px-0">
                  <a href={watchUrl(videoId)} target="_blank" rel="noopener noreferrer">
                    {t('youtube.openOnYouTube')}
                    <ExternalLink aria-hidden />
                  </a>
                </Button>
              </li>
            </ul>
          </div>
        </section>

        <section aria-labelledby="listen-title" className="flex min-w-0 flex-col gap-4 lg:col-span-5">
          <div className="flex flex-col gap-5 rounded-lg bg-card p-5 shadow-md md:p-6">
            <h2 id="listen-title" className="label-caps text-muted-foreground">
              {t('youtube.listenTitle')}
            </h2>

            {known && phase === 'idle' && (
              <div className="flex flex-col gap-2 border-b pb-4">
                <p className="text-sm">{t('youtube.analyzed')}</p>
                <Button variant="action" onClick={() => navigate(`/learn/${youtubeSongId(videoId)}`)} data-testid="youtube-open-lesson">
                  {t('youtube.openLesson')}
                  <ArrowRight aria-hidden />
                </Button>
              </div>
            )}

            {!canCapture ? (
              <Alert data-testid="youtube-unsupported">
                <MonitorX aria-hidden />
                <AlertDescription>{t(YT_CAPTURE_ENABLED ? 'youtube.unsupported' : 'youtube.disabled')}</AlertDescription>
              </Alert>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">{t(separate ? 'youtube.listenIntroSeparate' : 'youtube.listenIntro')}</p>

                {phase === 'listening' || phase === 'sending' || phase === 'stopped' ? (
                  <div className="flex flex-col gap-3" aria-live="polite">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-semibold">{phase === 'stopped' ? t('youtube.stopped') : t('youtube.listening')}</span>
                      <span className="font-mono text-sm text-muted-foreground">
                        {t('youtube.covered', { done: formatTime(coveredSec), total: formatTime(duration) })}
                      </span>
                    </div>
                    <Progress value={pct} aria-label={t('youtube.listening')} data-testid="youtube-progress" />
                    {phase === 'listening' && playerState !== YT_STATE.PLAYING && <p className="text-sm text-muted-foreground">{t('youtube.adHint')}</p>}
                    <Button variant="action" size="lg" className="w-full" disabled={coveredSec < MIN_LISTEN_SEC || phase === 'sending'} onClick={() => void finish()} data-testid="youtube-finish">
                      {phase === 'sending' && <LoaderCircle className="animate-spin" aria-hidden />}
                      {t('youtube.finish')}
                    </Button>
                    {coveredSec < MIN_LISTEN_SEC && <p className="text-center text-sm text-muted-foreground">{t('youtube.finishHint')}</p>}
                    {phase !== 'sending' && (
                      <Button variant="ghost" onClick={cancel} data-testid="youtube-cancel">
                        <Square aria-hidden />
                        {t('youtube.cancel')}
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">{t('youtube.listenHow')}</p>
                    <div className="flex items-start gap-3">
                      <Checkbox
                        id={consentId}
                        data-testid="youtube-consent"
                        checked={consent}
                        onCheckedChange={(v) => {
                          setConsent(v === true);
                          if (error === 'consent') setError(null);
                        }}
                        className="mt-0.5"
                      />
                      <Label htmlFor={consentId} className="text-sm font-normal leading-normal text-muted-foreground">
                        {t('youtube.consent')}
                      </Label>
                    </div>
                    <Button variant="action" size="lg" className="w-full" disabled={!ready || !consent || busy} onClick={() => void start()} data-testid="youtube-start">
                      {phase === 'starting' && <LoaderCircle className="animate-spin" aria-hidden />}
                      {phase === 'starting' ? t('youtube.starting') : t('youtube.start')}
                    </Button>
                  </>
                )}
              </>
            )}

            {errorText && (
              <Alert variant="destructive">
                <CircleExclamationPoint aria-hidden />
                <AlertDescription>{errorText}</AlertDescription>
              </Alert>
            )}

            <p className="flex items-center gap-2 border-t pt-4 text-sm text-muted-foreground">
              <Lock className="size-4 shrink-0 text-primary-text" aria-hidden />
              {t(separate ? 'youtube.privacySeparate' : 'youtube.privacy')}
            </p>
          </div>

          <div className="flex flex-col gap-1">
            <Button asChild variant="outline">
              <a href="/" data-testid="youtube-have-file">
                <FileAudio aria-hidden />
                {t('youtube.haveFile')}
              </a>
            </Button>
            <p className="text-sm text-muted-foreground">{t('youtube.haveFileHint')}</p>
          </div>
        </section>
      </div>
    </main>
  );
}
