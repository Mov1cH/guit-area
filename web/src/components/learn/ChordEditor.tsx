import { useEffect, useId, useState, type ReactNode } from 'react';
import { Check, CircleExclamationPoint, LoaderCircle } from 'lucide-react';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isValidChordSymbol } from '@/lib/music';
import { useI18n } from '@/i18n';

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  symbol: string;
  suggestions: string[];
  onSave: (symbol: string) => Promise<void>;
  children: ReactNode; // ancre
}

/** Correction d'un accord (PATCH /api/songs/{hash}/chords). */
export function ChordEditor({ open, onOpenChange, symbol, suggestions, onSave, children }: Props) {
  const { t } = useI18n();
  const [value, setValue] = useState(symbol);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputId = useId();
  const errId = useId();

  useEffect(() => {
    if (open) {
      setValue(symbol);
      setError(null);
    }
  }, [open, symbol]);

  const submit = async (v: string) => {
    const s = v.trim();
    if (!isValidChordSymbol(s)) return setError(t('errors.chordInvalid'));
    setSaving(true);
    try {
      await onSave(s);
      onOpenChange(false);
    } catch {
      setError(t('errors.chordSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor asChild>{children}</PopoverAnchor>
      <PopoverContent className="flex w-80 flex-col gap-3" align="start">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit(value);
          }}
        >
          <Label htmlFor={inputId} className="text-base">
            {t('learn.editChordTitle', { chord: symbol })}
          </Label>
          <p className="text-sm text-muted-foreground">{t('learn.editChordHelp')}</p>
          <Input
            id={inputId}
            data-testid="chord-edit-input"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            aria-invalid={!!error}
            aria-describedby={error ? errId : undefined}
          />
          {error && (
            <p id={errId} role="alert" className="flex items-center gap-2 text-sm text-destructive-text">
              <CircleExclamationPoint className="size-4 shrink-0" aria-hidden />
              {error}
            </p>
          )}
          {suggestions.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-muted-foreground">{t('learn.suggestions')}</span>
              <div className="flex flex-wrap gap-1">
                {suggestions.map((s) => (
                  <Button key={s} type="button" variant="outline" size="sm" className="h-btn-md min-w-touch font-mono" onClick={() => setValue(s)}>
                    {s}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <Button type="submit" data-testid="chord-edit-save" disabled={saving}>
            {saving ? <LoaderCircle className="animate-spin" aria-hidden /> : <Check aria-hidden />}
            {t('learn.editChordSave')}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
