import { LEVEL_KEYS, type LevelKey } from '@/lib/analysis';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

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
        className="grid w-full grid-cols-4 gap-1 rounded-lg border bg-card p-1"
      >
        {LEVEL_KEYS.map((k, i) => (
          <ToggleGroupItem
            key={k}
            value={k}
            data-testid={`level-${k}`}
            aria-keyshortcuts={String(i + 1)}
            aria-label={t(`learn.levels.${k}`)}
            title={`${t(`learn.levelHint.${k}`)} (${i + 1})`}
            className="min-w-0 gap-1 px-1 text-xs md:px-3 md:text-sm"
          >
            <span className="truncate md:hidden">{t(`learn.levelsShort.${k}`)}</span>
            <span className="hidden truncate md:inline">{t(`learn.levels.${k}`)}</span>
            <kbd className="hidden rounded-sm bg-muted px-1 font-mono text-xs text-muted-foreground xl:inline" aria-hidden>
              {i + 1}
            </kbd>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
