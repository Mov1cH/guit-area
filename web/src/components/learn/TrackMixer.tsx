import { AudioLines, AudioWaveform, Drum, Guitar, Headphones, MicVocal, Piano, Volume2, VolumeX } from 'lucide-react';
import { STEM_NAMES, type StemName } from '@/lib/analysis';
import type { MixerState } from '@/audio/engine';
import { Card } from '@/components/ui/card';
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
  className?: string;
}

export function TrackMixer({ stems, mixer, onChange, status, fullMix, className }: Props) {
  const { t } = useI18n();
  const ordered = STEM_NAMES.filter((n) => stems.includes(n));
  return (
    <Card className={cn('flex min-h-0 flex-col gap-2 p-4', className)} aria-labelledby="tracks-title">
      <h2 id="tracks-title" className="text-base font-semibold">
        {t('learn.tracks')}
      </h2>
      {status && <p className="text-xs text-muted-foreground">{status}</p>}
      {fullMix && <p className="text-xs text-muted-foreground">{t('learn.noSeparation')}</p>}
      <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto">
        {ordered.map((name) => {
          const s = mixer[name];
          const style = TRACK_STYLE[name];
          const label = fullMix && name === 'other' ? t('learn.fullMix') : t(`learn.trackNames.${name}`);
          return (
            <li key={name} data-testid={`track-${name}`} className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] items-center gap-x-2 rounded-md py-1 pl-1">
              <span className={cn('flex size-9 items-center justify-center rounded-md bg-muted', style.text)}>
                <style.icon className="size-5" aria-hidden />
              </span>
              <span className="w-20 truncate text-sm font-semibold">{label}</span>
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
                className="data-[state=on]:bg-destructive data-[state=on]:text-destructive-foreground"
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
    </Card>
  );
}
