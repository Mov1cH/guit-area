import { AudioLines, AudioWaveform, Drum, Guitar, Headphones, MicVocal, Piano, Volume2, VolumeX } from 'lucide-react';
import { STEM_NAMES, type StemName } from '@/lib/analysis';
import type { MixerState, VoiceFocus } from '@/audio/engine';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Slider } from '@/components/ui/slider';
import { Toggle } from '@/components/ui/toggle';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

/** Couleur de piste toujours doublée d'une icône et d'un libellé (jamais la couleur seule). */
export const TRACK_STYLE: Record<StemName, { icon: typeof Guitar; text: string; bg: string }> = {
  vocals: { icon: MicVocal, text: 'text-track-vocals', bg: 'bg-track-vocals' },
  drums: { icon: Drum, text: 'text-track-drums', bg: 'bg-track-drums' },
  bass: { icon: AudioWaveform, text: 'text-track-bass', bg: 'bg-track-bass' },
  guitar: { icon: Guitar, text: 'text-track-guitar', bg: 'bg-track-guitar' },
  piano: { icon: Piano, text: 'text-track-piano', bg: 'bg-track-piano' },
  other: { icon: AudioLines, text: 'text-track-other', bg: 'bg-track-other' },
};

interface Props {
  stems: StemName[];
  mixer: Record<StemName, MixerState>;
  onChange: (name: StemName, s: MixerState) => void;
  status?: string | null;
  /** Pas de séparation (meta.backends.separation = none) : `other` = morceau complet. */
  fullMix?: boolean;
  /** Secours « voix » sans séparation (morceau complet seulement). */
  voiceFocus?: VoiceFocus;
  onVoiceFocus?: (v: VoiceFocus) => void;
  className?: string;
}

export function TrackMixer({ stems, mixer, onChange, status, fullMix, voiceFocus = 'off', onVoiceFocus, className }: Props) {
  const { t } = useI18n();
  const ordered = STEM_NAMES.filter((n) => stems.includes(n));
  return (
    <section className={cn('flex min-h-0 flex-col gap-2', className)} aria-labelledby="tracks-title">
      <h2 id="tracks-title" className="label-caps text-muted-foreground">
        {t('learn.tracks')}
      </h2>
      {status && <p className="text-xs text-muted-foreground">{status}</p>}
      {fullMix && <p className="text-xs text-muted-foreground">{t('learn.noSeparation')}</p>}
      {fullMix && onVoiceFocus && stems.length > 0 && (
        <div className="flex flex-col gap-1" data-testid="voice-focus">
          <ToggleGroup
            type="single"
            value={voiceFocus}
            onValueChange={(v) => v && onVoiceFocus(v as VoiceFocus)}
            aria-label={t('learn.voiceFocus.label')}
            className="justify-start"
          >
            <ToggleGroupItem value="off">{t('learn.voiceFocus.off')}</ToggleGroupItem>
            <ToggleGroupItem value="vocals">
              <MicVocal aria-hidden />
              {t('learn.voiceFocus.vocals')}
            </ToggleGroupItem>
            <ToggleGroupItem value="novocals">{t('learn.voiceFocus.novocals')}</ToggleGroupItem>
          </ToggleGroup>
          <p className="text-xs text-muted-foreground">{t('learn.voiceFocus.hint')}</p>
        </div>
      )}
      <ul className="grid min-h-0 gap-x-6 overflow-y-auto xl:grid-cols-2">
        {ordered.map((name) => {
          const s = mixer[name];
          const style = TRACK_STYLE[name];
          const label = fullMix && name === 'other' ? t('learn.fullMix') : t(`learn.trackNames.${name}`);
          return (
            <li key={name} data-testid={`track-${name}`} className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] items-center gap-x-2 border-b py-1">
              <span className={cn('flex size-8 items-center justify-center', style.text)}>
                <style.icon className="size-5" aria-hidden />
              </span>
              <span className="w-24 truncate font-display text-base font-semibold uppercase tracking-label">{label}</span>
              <Slider
                  value={[Math.round(s.volume * 100)]}
                  max={100}
                  step={5}
                  onValueChange={([v]) => onChange(name, { ...s, volume: v / 100 })}
                  thumbLabel={t('learn.volume', { track: label })}
                  rangeClassName={style.bg}
                  disabled={s.muted}
                />
              <Toggle
                pressed={s.muted}
                onPressedChange={(muted) => onChange(name, { ...s, muted })}
                aria-label={s.muted ? t('learn.unmute', { track: label }) : t('learn.mute', { track: label })}
                title={s.muted ? t('learn.unmute', { track: label }) : t('learn.mute', { track: label })}
                className="data-[state=on]:bg-muted data-[state=on]:text-destructive-text"
              >
                {s.muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
              </Toggle>
              <Toggle
                pressed={s.solo}
                onPressedChange={(solo) => onChange(name, { ...s, solo })}
                aria-label={s.solo ? t('learn.unsolo', { track: label }) : t('learn.solo', { track: label })}
                title={s.solo ? t('learn.unsolo', { track: label }) : t('learn.solo', { track: label })}
              >
                <Headphones aria-hidden />
              </Toggle>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
