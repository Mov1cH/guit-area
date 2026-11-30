import { useRef, useState, type DragEvent } from 'react';
import { FileMusic, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ACCEPT_ATTRIBUTE } from '@/lib/api';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

function formatSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : `${Math.ceil(bytes / 1024)} Ko`;
}

interface Props {
  file: File | null;
  onFile: (f: File | null) => void;
  invalid?: boolean;
  describedBy?: string;
}

/** Zone de dépôt : glisser-déposer OU bouton « Choisir un fichier » (alternative sans glisser, WCAG 2.5.7). */
export function Dropzone({ file, onFile, invalid, describedBy }: Props) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const open = () => input.current?.click();

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onFile(f);
  };

  return (
    <div
      data-testid="dropzone"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={cn(
        'flex min-h-dropzone flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-6 text-center transition-colors duration-fast',
        over ? 'border-action bg-muted' : 'border-border-strong bg-raised',
        invalid && 'border-destructive',
      )}
    >
      <input
        ref={input}
        data-testid="file-input"
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          onFile(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />
      {file ? (
        <>
          <FileMusic className="size-10 text-action-text" aria-hidden />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('home.selected')}</p>
            <p className="break-all font-semibold">{file.name}</p>
            <p className="font-mono text-sm text-muted-foreground">{formatSize(file.size)}</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" variant="outline" onClick={open} aria-describedby={describedBy}>
              <Upload aria-hidden />
              {t('home.changeFile')}
            </Button>
            <Button type="button" variant="ghost" onClick={() => onFile(null)}>
              <X aria-hidden />
              {t('home.removeFile')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Upload className={cn('size-10 transition-colors duration-fast', over ? 'text-action-text' : 'text-primary-text')} aria-hidden />
          <p className="text-h3">{over ? t('home.dropActive') : t('home.dropTitle')}</p>
          <p className="text-sm text-muted-foreground">{t('home.dropOr')}</p>
          <Button type="button" variant="default" onClick={open} aria-describedby={describedBy}>
            {t('home.browse')}
          </Button>
          <p className="text-sm text-muted-foreground">{t('home.dropHint')}</p>
        </>
      )}
    </div>
  );
}
