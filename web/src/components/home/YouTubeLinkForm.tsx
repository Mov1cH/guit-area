import { useId, useState, type FormEvent } from 'react';
import { ArrowRight, CircleExclamationPoint } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { parseYouTubeId } from '@/lib/youtube';
import { useI18n } from '@/i18n';

/**
 * Champ « lien YouTube » de l'accueil. Ouvre la fiche de la vidéo par un chargement complet de page :
 * les pages YouTube sont servies sans isolation cross-origin, sinon le lecteur intégré est bloqué.
 */
export function YouTubeLinkForm({ navigate = (url: string) => window.location.assign(url) }: { navigate?: (url: string) => void }) {
  const { t } = useI18n();
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const inputId = useId();
  const errorId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const id = parseYouTubeId(value);
    if (!id) return setInvalid(true);
    navigate(`/youtube/${id}`);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 border-t pt-4" data-testid="youtube-form" noValidate>
      <Label htmlFor={inputId} className="label-caps text-muted-foreground">
        {t('youtube.homeTitle')}
      </Label>
      <div className="flex gap-2">
        <Input
          id={inputId}
          data-testid="youtube-input"
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder={t('youtube.linkPlaceholder')}
          aria-label={t('youtube.linkLabel')}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (invalid) setInvalid(false);
          }}
          className="min-w-0 flex-1"
        />
        <Button type="submit" variant="outline" size="icon" disabled={!value.trim()} data-testid="youtube-open" aria-label={t('youtube.open')} title={t('youtube.open')}>
          <ArrowRight aria-hidden />
        </Button>
      </div>
      {invalid && (
        <p id={errorId} role="alert" className="flex items-center gap-2 text-sm text-destructive-text">
          <CircleExclamationPoint className="size-4 shrink-0" aria-hidden />
          {t('youtube.invalid')}
        </p>
      )}
    </form>
  );
}
