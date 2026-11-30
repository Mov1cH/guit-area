import { LEVEL_KEYS, type LevelKey } from '@/lib/analysis';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

const BAR_H = ['h-1', 'h-2', 'h-3', 'h-4'];

/** Sélecteur de niveau segmenté (4 positions, touches 1 à 4). */
export function LevelSelector({ value, onChange, className }: { value: LevelKey; onChange: (l: LevelKey) => void; className?: string }) {
  const { t } = useI18n();
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <span id="level-label" className="sr-only">
        {t('learn.level')}
      </span>
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(v) => v && onChange(v as LevelKey)}
        aria-labelledby="level-label"
        className="grid w-full grid-cols-4 gap-0.5 rounded-md bg-muted p-0.5"
      >
        {LEVEL_KEYS.map((k, i) => (
          <ToggleGroupItem
            key={k}
            value={k}
            data-testid={`level-${k}`}
            aria-keyshortcuts={String(i + 1)}
            title={`${t(`learn.levelHint.${k}`)} (${i + 1})`}
            className="min-w-0 gap-1.5 rounded-sm px-1 font-display text-sm uppercase tracking-label text-muted-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground md:px-3 md:text-base"
          >
            <span className="truncate md:hidden">{t(`learn.levelsShort.${k}`)}</span>
            <span className="hidden truncate md:inline">{t(`learn.levels.${k}`)}</span>
            <span className="hidden items-end gap-px xl:flex" aria-hidden>
              {LEVEL_KEYS.map((_, j) => (
                <span key={j} className={cn('w-0.5 rounded-full bg-current', BAR_H[j], j <= i ? 'opacity-100' : 'opacity-30')} />
              ))}
            </span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
