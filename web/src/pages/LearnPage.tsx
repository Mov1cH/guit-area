import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CircleExclamationPoint, Info, LoaderCircle, Megaphone } from 'lucide-react';
import { AudioEngine, type MixerState, type VoiceFocus } from '@/audio/engine';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Toggle } from '@/components/ui/toggle';
import { ArpeggioPanel } from '@/components/learn/ArpeggioPanel';
import { ChordAnnouncer } from '@/components/learn/ChordAnnouncer';
import { ChordTimeline } from '@/components/learn/ChordTimeline';
import { LevelSelector } from '@/components/learn/LevelSelector';
import { NowNextPanel } from '@/components/learn/NowNextPanel';
import { RhythmPanel } from '@/components/learn/RhythmPanel';
import { ShortcutsHelp } from '@/components/learn/ShortcutsHelp';
import { TrackMixer } from '@/components/learn/TrackMixer';
import { YouTubePanel } from '@/components/learn/YouTubePanel';
import { videoIdFromSongId } from '@/lib/youtube';
import { needsReloadForEmbed } from '@/lib/youtubePlayer';
import { CountInSwitch, TransportBar, TransposeControl } from '@/components/learn/TransportBar';
import { useLocalState } from '@/hooks/useLocalState';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { minWidth } from '@/lib/breakpoints';
import { ANALYSIS_MODE, api, ApiError, USE_FIXTURE, type ErrorCode } from '@/lib/api';
import { STEM_NAMES, type AnalysisDocument, type LevelKey, type Section, type StemName } from '@/lib/analysis';
import { clampTranspose, diatonicChords } from '@/lib/music';
import { shortcutFor, isTypingTarget } from '@/lib/shortcuts';
import { nextLoopState, SPEED_MAX, SPEED_MIN, type LoopState } from '@/lib/transport';
import { buildLevelView } from '@/lib/view';
import { useI18n } from '@/i18n';

type AudioStatus = 'demo' | 'missing' | 'loading' | 'ready' | 'error';

const defaultMixer = (): Record<StemName, MixerState> =>
  Object.fromEntries(STEM_NAMES.map((n) => [n, { volume: n === 'guitar' ? 1 : 0.8, muted: false, solo: false }])) as Record<StemName, MixerState>;

const clampRate = (r: number) => Math.round(Math.max(SPEED_MIN, Math.min(SPEED_MAX, r)) * 100) / 100;

export function LearnPage() {
  const { songId = '' } = useParams();
  const { t } = useI18n();
  const [doc, setDoc] = useState<AnalysisDocument | null>(null);
  const [loadError, setLoadError] = useState<ErrorCode | null>(null);
  // Leçon d'une vidéo : le lecteur YouTube exige un document sans isolation (COEP) → rechargement complet.
  const reloadForEmbed = !!videoIdFromSongId(songId) && needsReloadForEmbed();
  useEffect(() => {
    if (reloadForEmbed) window.location.reload();
  }, [reloadForEmbed]);

  useEffect(() => {
    let alive = true;
    setDoc(null);
    setLoadError(null);
    if (songId === 'demo' && !USE_FIXTURE && ANALYSIS_MODE === 'server') {
      setLoadError('notFound');
      return;
    }
    api
      .getSong(songId)
      .then((d) => alive && setDoc(d))
      .catch((e) => alive && setLoadError(e instanceof ApiError ? e.code : 'generic'));
    return () => {
      alive = false;
    };
  }, [songId]);

  if (loadError) {
    return (
      <main id="main" data-testid="learn-screen" className="mx-auto w-full max-w-2xl flex-1 px-4 py-12">
        <Alert variant="destructive">
          <CircleExclamationPoint aria-hidden />
          <AlertDescription className="flex flex-col items-start gap-3">
            <p>{t(`errors.${loadError}`)}</p>
            <Button asChild variant="outline">
              <Link to="/">{t('app.backHome')}</Link>
            </Button>
          </AlertDescription>
        </Alert>
      </main>
    );
  }
  if (!doc || reloadForEmbed) {
    return (
      <main id="main" data-testid="learn-screen" className="flex flex-1 items-center justify-center gap-3 text-muted-foreground" aria-busy="true">
        <LoaderCircle className="size-6 animate-spin" aria-hidden />
        {t('learn.loading')}
      </main>
    );
  }
  return <LearnView key={doc.song.id} doc={doc} songId={songId} onDoc={setDoc} />;
}

function LearnView({ doc, songId, onDoc }: { doc: AnalysisDocument; songId: string; onDoc: (d: AnalysisDocument) => void }) {
  const { t } = useI18n();
  const isMd = useMediaQuery(minWidth('md'));

  /* ───── moteur ───── */
  const [engine] = useState(() => new AudioEngine(doc.song.durationSec, doc.tempo));
  useEffect(() => () => engine.dispose(), [engine]);

  /* ───── préférences et état de pratique ───── */
  const [levelKey, setLevelKey] = useLocalState<LevelKey>('guitarea.level', 'beginner');
  const [countIn, setCountIn] = useLocalState('guitarea.countIn', true);
  const [announce, setAnnounce] = useLocalState('guitarea.announce', true);
  const [showAdvanced, setShowAdvanced] = useLocalState('guitarea.advanced', false);
  const [transpose, setTranspose] = useState(0);
  const [rate, setRateState] = useState(() => (doc.levels[levelKey]?.defaultTempoPct ?? 100) / 100);
  const [loop, setLoopState] = useState<LoopState>({ kind: 'off' });
  const [metronome, setMetronomeState] = useState(false);
  const [voiceFocus, setVoiceFocus] = useState<VoiceFocus>('off');
  const [mixer, setMixer] = useState(defaultMixer);
  const [playing, setPlaying] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editIndex, setEditIndex] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [tab, setTab] = useState('chords');

  useEffect(() => engine.setRate(rate), [engine, rate]);
  useEffect(() => engine.setTranspose(transpose), [engine, transpose]);
  useEffect(() => engine.setMetronome(metronome), [engine, metronome]);
  useEffect(() => engine.setVoiceFocus(voiceFocus), [engine, voiceFocus]);
  useEffect(
    () =>
      engine.subscribe((tick) => {
        if (tick.ended) setPlaying(false);
      }),
    [engine],
  );

  /* ───── pistes audio ───── */
  const stemNames = useMemo(() => doc.stems.map((s) => s.name), [doc.stems]);
  const [audioStatus, setAudioStatus] = useState<AudioStatus>('demo');
  const mixerRef = useRef(mixer);
  mixerRef.current = mixer;
  useEffect(() => {
    const urls = Object.fromEntries(
      doc.stems.map((s) => [s.name, api.stemUrl(songId, s.name)]).filter(([, u]) => u),
    ) as Partial<Record<StemName, string>>;
    // Sans piste : démo (pas d'audio prévu) ou morceau local dont l'audio n'a pas pu être gardé (quota).
    // Vidéo sans pistes séparées : le son vient du lecteur YouTube.
    if (doc.source?.kind === 'youtube-tab' && !doc.stems.length) return setAudioStatus('ready');
    if (!Object.keys(urls).length) return setAudioStatus(songId === 'demo' || USE_FIXTURE || ANALYSIS_MODE === 'server' ? 'demo' : 'missing');
    setAudioStatus('loading');
    engine
      .loadStems(urls, mixerRef.current)
      .then(() => setAudioStatus('ready'))
      .catch(() => setAudioStatus('error'));
  }, [engine, doc.stems, doc.source, songId]);

  const onMixer = useCallback(
    (name: StemName, s: MixerState) => {
      setMixer((m) => ({ ...m, [name]: s }));
      engine.applyMixer(name, s);
    },
    [engine],
  );

  /* ───── vue du niveau ───── */
  const view = useMemo(() => buildLevelView(doc, levelKey, transpose), [doc, levelKey, transpose]);
  const rhythm = view.level?.rhythm ?? doc.rhythm;
  const arpeggios = view.level?.arpeggios ?? [];
  const advancedVisible = levelKey !== 'beginner' || showAdvanced;
  const suggestions = useMemo(() => {
    try {
      return diatonicChords(doc.key.tonic, doc.key.mode).slice(0, 6);
    } catch {
      return [];
    }
  }, [doc.key]);
  const beatSec = 60 / (doc.tempo.bpm * rate);

  /* ───── actions ───── */
  const togglePlay = useCallback(() => {
    if (engine.clock.playing) {
      engine.pause();
      setPlaying(false);
    } else {
      setPlaying(true);
      engine.play(countIn ? 1 : 0);
    }
  }, [engine, countIn]);
  const seek = useCallback((pos: number) => engine.seek(pos), [engine]);
  const changeRate = useCallback((r: number) => setRateState(clampRate(r)), []);
  const changeLevel = useCallback(
    (l: LevelKey) => {
      setLevelKey(l);
      const pct = doc.levels[l]?.defaultTempoPct;
      if (pct) setRateState(clampRate(pct / 100));
    },
    [doc.levels, setLevelKey],
  );
  const applyLoop = useCallback(
    (next: LoopState) => {
      setLoopState(next);
      engine.setLoop(next.kind === 'on' ? { a: next.a, b: next.b } : null);
    },
    [engine],
  );
  const cycleLoop = useCallback(() => applyLoop(nextLoopState(loop, engine.clock.position)), [applyLoop, loop, engine]);
  const loopSection = useCallback((s: Section) => applyLoop({ kind: 'on', a: s.start, b: s.end }), [applyLoop]);
  const changeTranspose = useCallback((v: number) => setTranspose(clampTranspose(v)), []);
  const openEditor = useCallback(
    (open: boolean, index: number) => {
      if (open) {
        if (engine.clock.playing) {
          engine.pause();
          setPlaying(false);
        }
        setEditIndex(Math.max(0, index));
      }
      setEditOpen(open);
    },
    [engine],
  );
  const editFromTimeline = useCallback(
    (index: number) => {
      engine.seek(view.chords[index].start);
      setTab('chords');
      openEditor(true, index);
    },
    [engine, view.chords, openEditor],
  );
  const saveChord = useCallback(
    async (index: number, symbol: string) => {
      const c = view.chords[index];
      if (!c || c.docIndex < 0) throw new Error('index');
      const updated = await api.patchChord(songId, { index: c.docIndex, symbol });
      onDoc(updated);
    },
    [view.chords, songId, onDoc],
  );

  /* ───── raccourcis clavier ───── */
  const handlers = useRef({ togglePlay, seek, changeRate, rate, cycleLoop, changeLevel, metronome, transpose, changeTranspose });
  handlers.current = { togglePlay, seek, changeRate, rate, cycleLoop, changeLevel, metronome, transpose, changeTranspose };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = shortcutFor(e);
      if (!a) return;
      const h = handlers.current;
      e.preventDefault();
      switch (a.type) {
        case 'togglePlay':
          if (!e.repeat) h.togglePlay();
          break;
        case 'seekBy':
          h.seek(engine.clock.position + a.seconds);
          break;
        case 'speedBy':
          h.changeRate(h.rate + a.delta);
          break;
        case 'loop':
          h.cycleLoop();
          break;
        case 'level':
          h.changeLevel(a.level);
          break;
        case 'metronome':
          setMetronomeState((m) => !m);
          break;
        case 'transposeBy':
          h.changeTranspose(h.transpose + a.delta);
          break;
        case 'restart':
          h.seek(0);
          break;
        case 'help':
          setHelpOpen((o) => !o);
          break;
      }
    };
    // Empêche l'espace d'activer en plus le bouton qui a le focus.
    const onKeyUp = (e: KeyboardEvent) => {
      if ((e.key === ' ' || e.code === 'Space') && !isTypingTarget(e.target)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [engine]);

  /* ───── rendu ───── */
  const audioText =
    audioStatus === 'demo' ? t('learn.demoBadge') : audioStatus === 'missing' ? t('learn.audioMissing') : audioStatus === 'loading' ? t('learn.audioLoading') : audioStatus === 'error' ? t('learn.audioError') : null;
  const warnings = (view.level?.warnings ?? []).map((w) => t(`learn.warnings.${w}`)).filter((w) => !w.startsWith('learn.'));

  const nowNext = (
    <NowNextPanel
      engine={engine}
      chords={view.chords}
      beats={doc.tempo.beats}
      editOpen={editOpen}
      editIndex={editIndex}
      onEditOpenChange={openEditor}
      suggestions={suggestions}
      onSaveChord={saveChord}
      className="h-full"
    />
  );
  const rhythmPanel = <RhythmPanel engine={engine} rhythm={rhythm} sections={doc.sections} tempo={doc.tempo} />;
  const arpPanel = advancedVisible ? (
    <ArpeggioPanel engine={engine} arpeggios={arpeggios} chords={view.chords} sections={doc.sections} tempo={doc.tempo} />
  ) : null;
  const videoId = doc.source?.kind === 'youtube-tab' ? doc.source.videoId : undefined;
  const trackMixer = (
    <TrackMixer stems={stemNames} mixer={mixer} onChange={onMixer} status={audioText} fullMix={doc.meta?.backends?.separation === 'none'} voiceFocus={voiceFocus} onVoiceFocus={setVoiceFocus} />
  );
  const youtubeSeparated = !!videoId && doc.stems.length > 0;
  const mixerPanel = videoId ? (
    youtubeSeparated ? (
      <div className="flex flex-col gap-4">
        <YouTubePanel videoId={videoId} engine={engine} rate={rate} onRateSnapped={changeRate} muted />
        {trackMixer}
      </div>
    ) : (
      <YouTubePanel videoId={videoId} engine={engine} rate={rate} onRateSnapped={changeRate} />
    )
  ) : (
    trackMixer
  );
  const timeline = (
    <ChordTimeline engine={engine} chords={view.chords} sections={doc.sections} onSeek={seek} onEditChord={editFromTimeline} onLoopSection={loopSection} />
  );
  const transport = {
    engine,
    duration: doc.song.durationSec,
    playing,
    onTogglePlay: togglePlay,
    onRestart: () => seek(0),
    onSeek: seek,
    rate,
    onRate: changeRate,
    loop,
    onLoop: cycleLoop,
    metronome,
    onMetronome: setMetronomeState,
    countIn,
    onCountIn: setCountIn,
    beatSec,
  };
  const transposeControl = <TransposeControl value={transpose} onChange={changeTranspose} capo={view.capo} />;

  return (
    <main id="main" data-testid="learn-screen" className="relative flex flex-1 flex-col pb-player-mobile md:pb-0 xl:h-learn xl:flex-none xl:overflow-hidden">
      <ChordAnnouncer engine={engine} chords={view.chords} enabled={announce} />

      {/* En-tête du morceau */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b px-4 pb-3 pt-4 lg:px-6">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="truncate font-display text-h2 font-semibold md:text-h1">{doc.song.title}</h1>
          <p className="font-mono text-sm text-primary-text">
            <span className="sr-only">{t('learn.key')} </span>
            {doc.key.tonic} {doc.key.mode === 'major' ? t('learn.keyMajor') : t('learn.keyMinor')} · {Math.round(doc.tempo.bpm)} {t('learn.bpm')} ·{' '}
            {doc.tempo.timeSignature}
          </p>
        </div>
        <LevelSelector value={levelKey} onChange={changeLevel} className="order-last w-full xl:order-none xl:w-auto xl:min-w-96" />
        <div className="flex items-center gap-1">
          <Toggle pressed={announce} onPressedChange={setAnnounce} aria-label={t('learn.announce')} title={t('learn.announce')}>
            <Megaphone aria-hidden />
          </Toggle>
          <ShortcutsHelp open={helpOpen} onOpenChange={setHelpOpen} />
        </div>
      </div>

      {(warnings.length > 0 || !view.level || levelKey === 'beginner') && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 pt-3 text-sm text-muted-foreground lg:px-6">
          {!view.level && (
            <span className="flex items-center gap-2">
              <Info className="size-4 shrink-0 text-primary-text" aria-hidden />
              {t('learn.levelMissing')}
            </span>
          )}
          {warnings.map((w) => (
            <span key={w} className="flex items-center gap-2">
              <Info className="size-4 shrink-0 text-primary-text" aria-hidden />
              {w}
            </span>
          ))}
          {levelKey === 'beginner' && (
            <span className="flex min-h-touch items-center gap-2">
              <Switch id="show-advanced" checked={showAdvanced} onCheckedChange={setShowAdvanced} />
              <Label htmlFor="show-advanced" className="font-normal">
                {t('learn.showAdvanced')}
              </Label>
            </span>
          )}
        </div>
      )}

      {isMd ? (
        <>
          <div className="grid min-h-0 flex-1 gap-x-8 gap-y-4 px-4 py-4 md:grid-cols-2 lg:px-6 xl:grid-cols-learn xl:grid-rows-fill">
            <div className="min-h-0">{nowNext}</div>
            <div className="flex min-h-0 flex-col divide-y xl:overflow-y-auto [&>*:first-child]:pt-0 [&>*]:py-3">
              {rhythmPanel}
              {arpPanel}
              {mixerPanel}
            </div>
          </div>
          <div className="px-4 pb-2 lg:px-6">{timeline}</div>
          <div className="sticky bottom-0 z-30">
            <TransportBar {...transport} extra={transposeControl} />
          </div>
        </>
      ) : (
        <>
          <Tabs value={tab} onValueChange={setTab} className="flex flex-col px-4 py-3">
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="chords">{t('learn.tabs.chords')}</TabsTrigger>
              <TabsTrigger value="rhythm">{t('learn.tabs.rhythm')}</TabsTrigger>
              <TabsTrigger value="arpeggio" disabled={!advancedVisible}>
                {t('learn.tabs.arpeggio')}
              </TabsTrigger>
              <TabsTrigger value="tracks">{videoId ? t('youtube.videoTitle') : t('learn.tabs.tracks')}</TabsTrigger>
            </TabsList>
            <TabsContent value="chords" className="flex flex-col gap-3">
              {nowNext}
              {timeline}
              <div className="flex flex-wrap items-center gap-3">
                {transposeControl}
                <CountInSwitch on={countIn} onChange={setCountIn} />
              </div>
            </TabsContent>
            <TabsContent value="rhythm">{rhythmPanel}</TabsContent>
            <TabsContent value="arpeggio">{arpPanel}</TabsContent>
            <TabsContent value="tracks">{mixerPanel}</TabsContent>
          </Tabs>
          <div className="fixed inset-x-0 bottom-0 z-30 shadow-lg">
            <TransportBar {...transport} compact />
          </div>
        </>
      )}
    </main>
  );
}
