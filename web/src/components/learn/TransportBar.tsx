import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Maximize, Metronome, Minimize, Minus, Pause, Play, Plus, Repeat, SkipBack } from 'lucide-react';
import type { AudioEngine } from '@/audio/engine';
import { usePositionValue } from '@/hooks/useEngine';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Toggle } from '@/components/ui/toggle';
import { formatTime, type LoopState } from '@/lib/transport';
import { TRANSPOSE_MAX, TRANSPOSE_MIN } from '@/lib/music';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

export interface TransportProps {
  engine: AudioEngine;
  duration: number;
  playing: boolean;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (t: number) => void;
  rate: number;
  onRate: (r: number) => void;
  loop: LoopState;
  onLoop: () => void;
  metronome: boolean;
  onMetronome: (on: boolean) => void;
  countIn: boolean;
  onCountIn: (on: boolean) => void;
  beatSec: number;
}

/** Position + temps (rafraîchi au dixième de seconde pour limiter les rendus). */
function SeekBar({ engine, duration, onSeek, loop }: { engine: AudioEngine; duration: number; onSeek: (t: number) => void; loop: LoopState }) {
  const { t } = useI18n();
  const sel = useCallback((p: number) => Math.round(p * 10) / 10, []);
  const pos = usePositionValue(engine, sel);
  const pct = (x: number) => `${(x / duration) * 100}%`;
  return (
    <div className="flex items-center gap-3">
      <span className="w-10 text-right font-mono text-xs text-muted-foreground tabular">{formatTime(pos)}</span>
      <div className="relative flex-1">
        {loop.kind !== 'off' && (
          <div
            aria-hidden
            className="pointer-events-none absolute top-1/2 z-10 h-4 -translate-y-1/2 rounded-sm border-2 border-action"
            style={{ left: pct(loop.a), width: loop.kind === 'on' ? pct(loop.b - loop.a) : 0 }}
          />
        )}
        <Slider
          value={[pos]}
          max={duration}
          step={0.1}
          onValueChange={([v]) => onSeek(v)}
          thumbLabel={t('learn.position')}
          aria-label={t('learn.position')}
          rangeClassName="bg-foreground"
        />
      </div>
      <span className="w-10 font-mono text-xs text-muted-foreground tabular">{formatTime(duration)}</span>
    </div>
  );
}

function CountInBadge({ engine, beatSec }: { engine: AudioEngine; beatSec: number }) {
  const { t } = useI18n();
  const sel = useCallback(() => Math.ceil(engine.clock.startsIn / beatSec - 0.01), [engine, beatSec]);
  const n = usePositionValue(engine, sel);
  if (n <= 0) return null;
  return (
    <span role="status" className="rounded-sm bg-primary px-2 py-1 font-display text-base font-semibold uppercase tracking-label text-primary-foreground">
      {t('learn.countInRunning', { n })}
    </span>
  );
}

export function PlayButton({ playing, onToggle }: { playing: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  return (
    <Button
      data-testid="play-button"
      variant="action"
      onClick={onToggle}
      aria-label={playing ? t('learn.pause') : t('learn.play')}
      aria-keyshortcuts="Space"
      title={`${playing ? t('learn.pause') : t('learn.play')} (Espace)`}
      className="h-play w-play shrink-0 rounded-full p-0 shadow-glow [&_svg]:size-6"
    >
      {playing ? <Pause aria-hidden /> : <Play aria-hidden className="translate-x-px" />}
    </Button>
  );
}

export function SpeedControl({ rate, onRate, className }: { rate: number; onRate: (r: number) => void; className?: string }) {
  const { t } = useI18n();
  const pct = Math.round(rate * 100);
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <span className="label-caps text-muted-foreground">{t('learn.speed')}</span>
      <Slider
        data-testid="speed-control"
        value={[pct]}
        min={50}
        max={100}
        step={5}
        onValueChange={([v]) => onRate(v / 100)}
        thumbLabel={t('learn.speed')}
        aria-label={t('learn.speed')}
        className="min-w-16 flex-1 md:w-24 md:flex-none xl:w-32"
      />
      <span className="w-14 whitespace-nowrap font-mono text-base font-semibold tabular" aria-hidden>
        {t('learn.speedValue', { pct })}
      </span>
    </div>
  );
}

export function LoopButton({ loop, onLoop }: { loop: LoopState; onLoop: () => void }) {
  const { t } = useI18n();
  const title =
    loop.kind === 'off' ? t('learn.loopSetA') : loop.kind === 'armed' ? t('learn.loopSetB') : t('learn.loopClear');
  return (
    <Toggle
      data-testid="loop-button"
      pressed={loop.kind !== 'off'}
      onPressedChange={onLoop}
      aria-label={`${t('learn.loop')} — ${title}`}
      aria-keyshortcuts="L"
      title={`${title} (L)`}
      data-loop-state={loop.kind}
      className={cn('gap-1', loop.kind === 'armed' && 'data-[state=on]:bg-muted data-[state=on]:text-foreground')}
    >
      <Repeat aria-hidden />
      <span className="font-display text-sm font-semibold">A-B</span>
    </Toggle>
  );
}

export function MetronomeButton({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  const { t } = useI18n();
  return (
    <Toggle
      data-testid="metronome-button"
      pressed={on}
      onPressedChange={onChange}
      aria-label={t('learn.metronome')}
      aria-keyshortcuts="M"
      title={`${t('learn.metronome')} (M)`}
    >
      <Metronome aria-hidden />
    </Toggle>
  );
}

/** Plein écran (toute la page) : pratique pour jouer loin de l'écran. Masqué si le navigateur ne le permet pas. */
export function FullscreenButton() {
  const { t } = useI18n();
  const [on, setOn] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  if (typeof document === 'undefined' || !document.fullscreenEnabled) return null;
  const label = on ? t('learn.fullscreenExit') : t('learn.fullscreen');
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  };
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={label} title={label} data-testid="fullscreen-button">
      {on ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
    </Button>
  );
}

export function CountInSwitch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-touch items-center gap-2">
      <Switch id="count-in" checked={on} onCheckedChange={onChange} />
      <Label htmlFor="count-in" className="label-caps text-muted-foreground">
        {t('learn.countIn')}
      </Label>
    </div>
  );
}

export function TransposeControl({ value, onChange, capo }: { value: number; onChange: (v: number) => void; capo: number }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-2">
      <div data-testid="transpose-control" role="group" aria-label={t('learn.transpose')} className="flex items-center rounded-md border border-border-strong">
        <Button variant="ghost" size="icon" onClick={() => onChange(value - 1)} disabled={value <= TRANSPOSE_MIN} aria-label={t('learn.transposeDown')} title={`${t('learn.transposeDown')} (−)`}>
          <Minus aria-hidden />
        </Button>
        <output className="w-14 text-center font-mono text-sm tabular" aria-live="polite" aria-label={t('learn.transposeValue', { n: value > 0 ? `+${value}` : value })}>
          {value > 0 ? `+${value}` : value}
        </output>
        <Button variant="ghost" size="icon" onClick={() => onChange(value + 1)} disabled={value >= TRANSPOSE_MAX} aria-label={t('learn.transposeUp')} title={`${t('learn.transposeUp')} (+)`}>
          <Plus aria-hidden />
        </Button>
      </div>
      <CapoIndicator capo={capo} />
    </div>
  );
}

export function CapoIndicator({ capo }: { capo: number }) {
  const { t } = useI18n();
  return (
    <Badge
      data-testid="capo-indicator"
      variant={capo > 0 ? 'default' : 'secondary'}
      className="min-h-touch whitespace-nowrap px-3 text-sm"
      title={capo > 0 ? t('learn.capoHint', { n: capo }) : undefined}
    >
      {capo > 0 ? t('learn.capo', { n: capo }) : t('learn.capoNone')}
    </Badge>
  );
}

/** Barre de lecture (bas d'écran). `compact` = mobile : contrôles essentiels seulement. */
export function TransportBar(p: TransportProps & { compact?: boolean; extra?: ReactNode }) {
  const { t } = useI18n();
  return (
    <section aria-label={t('learn.controls')} className="relative flex flex-col gap-1 border-t border-border-strong bg-card px-4 py-2 lg:px-6">
      <SeekBar engine={p.engine} duration={p.duration} onSeek={p.onSeek} loop={p.loop} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {!p.compact && (
          <Button variant="ghost" size="icon" onClick={p.onRestart} aria-label={t('learn.restart')} title={`${t('learn.restart')} (0)`}>
            <SkipBack aria-hidden />
          </Button>
        )}
        <PlayButton playing={p.playing} onToggle={p.onTogglePlay} />
        <LoopButton loop={p.loop} onLoop={p.onLoop} />
        <MetronomeButton on={p.metronome} onChange={p.onMetronome} />
        <FullscreenButton />
        <span className={cn(p.compact && 'pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2')}>
          <CountInBadge engine={p.engine} beatSec={p.beatSec} />
        </span>
        {p.compact ? (
          <SpeedControl rate={p.rate} onRate={p.onRate} className="min-w-0 flex-1 [&>span:first-child]:sr-only" />
        ) : (
          <>
            {!p.compact && <CountInSwitch on={p.countIn} onChange={p.onCountIn} />}
            <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
              <SpeedControl rate={p.rate} onRate={p.onRate} />
              {p.extra}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
