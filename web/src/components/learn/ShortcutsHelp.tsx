import { Keyboard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SHORTCUT_HELP } from '@/lib/shortcuts';
import { useI18n } from '@/i18n';

export function ShortcutsHelp({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('learn.shortcuts')} title={`${t('learn.shortcuts')} (?)`} aria-keyshortcuts="?">
          <Keyboard aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-full">
        <h2 className="mb-3 text-base font-semibold">{t('learn.shortcuts')}</h2>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
          {SHORTCUT_HELP.map((s) => (
            <div key={s.action} className="contents">
              <dt className="flex flex-wrap gap-1">
                {s.keys.map((k) => (
                  <kbd key={k} className="rounded-sm border bg-muted px-1.5 py-0.5 font-mono text-xs">
                    {k}
                  </kbd>
                ))}
              </dt>
              <dd className="text-muted-foreground">{t(`learn.shortcutList.${s.action}`)}</dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}
